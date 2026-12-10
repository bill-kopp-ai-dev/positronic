"""Confirm that an identified authority has no live work before it is stopped."""
import base64
import hashlib
import http.client
import json
import os
from pathlib import Path
import sqlite3
import ssl
import stat
import tempfile

from positronic_native_diagnostics import DiagnosticError


OUTSTANDING = "Reconcile sessions, pending inputs and jobs before removal."
UNCONFIRMED = "Sessions, pending inputs and jobs could not be confirmed."
TERMINAL_JOBS = {"completed", "cancelled", "error"}


def require_quiescent(home, database, projects, port=None, password_file=None, tls_cert=None, *, http=True):
    """Raise when the identified installation still owns work or that fact cannot be read.

    Durable session rows that are already settled stay in the database. This
    check blocks removal while a drain, pending input, delegation, schedule
    run, or shell job is still open. ``http=False`` is the stopped-server
    path: the session database, the schedule database and receipt files are
    still read, and no loopback request is made.
    """
    home = Path(home)
    projects = Path(projects)
    inspect_jobs(home, projects)
    inspect_legacy(home)
    inspect_durable(None if database is None else Path(database), home)
    if not http:
        return
    password = read_password(Path(password_file))
    inspect_http(port, password, None if tls_cert is None else Path(tls_cert))


def inspect_jobs(home, projects):
    home = Path(home)
    projects = Path(projects)
    private = home / "runtime/tmp/opencode/shell-jobs"
    shared = Path(tempfile.gettempdir()) / "opencode/shell-jobs"
    # Fixed-shell schedules record receipts here, not under the session temp directory.
    scheduled = home / "shell-jobs"
    if (_jobs(private, home, projects, private=True) or
            _jobs(shared, home, projects, private=False) or
            _jobs(scheduled, home, projects, private=True)):
        raise DiagnosticError(OUTSTANDING)


def inspect_legacy(home):
    root = Path(home) / "dream/activity"
    if not os.path.lexists(root):
        return
    if root.is_symlink() or not root.is_dir():
        raise DiagnosticError(UNCONFIRMED)
    for path in root.glob("*.json"):
        if path.is_symlink() or not path.is_file():
            raise DiagnosticError(UNCONFIRMED)
        try:
            owner = json.loads(path.read_text())
            pid = owner["pid"]
        except (OSError, UnicodeError, json.JSONDecodeError, KeyError, TypeError):
            raise DiagnosticError(UNCONFIRMED) from None
        alive = pid_alive(pid)
        if alive is None:
            raise DiagnosticError(UNCONFIRMED)
        if alive:
            raise DiagnosticError(OUTSTANDING)


def inspect_durable(database, home=None):
    """Read session work and, when ``home`` is set, the schedule database.

    ``schedule_runs`` lives in ``<home>/schedules/schedules.sqlite``. The session
    database does not carry that table. A missing schedule file means there is
    no schedule history. A running or uncertain row still blocks removal.
    """
    pending = delegations = 0
    if database is not None and os.path.lexists(database):
        pending, delegations = _session_work(Path(database))
    runs = _schedule_work(Path(home)) if home is not None else 0
    if pending or delegations or runs:
        raise DiagnosticError(OUTSTANDING)


def _session_work(database):
    db = _open_database(database)
    try:
        names = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
        pending = _count(db, names, "session_input",
                         "SELECT count(*) FROM session_input WHERE promoted_seq IS NULL AND disposition IS NULL")
        delegations = _count(db, names, "session_delegation",
                             "SELECT count(*) FROM session_delegation WHERE state != 'terminal'")
    except sqlite3.Error:
        raise DiagnosticError(UNCONFIRMED) from None
    finally:
        db.close()
    return pending, delegations


def _schedule_work(home):
    database = Path(home) / "schedules" / "schedules.sqlite"
    if not os.path.lexists(database):
        return 0
    info = database.lstat()
    if stat.S_ISLNK(info.st_mode) or not stat.S_ISREG(info.st_mode):
        raise DiagnosticError(UNCONFIRMED)
    try:
        if not database.resolve().is_relative_to(Path(home).resolve()):
            raise DiagnosticError(UNCONFIRMED)
    except (OSError, ValueError):
        raise DiagnosticError(UNCONFIRMED) from None
    db = _open_database(database)
    try:
        names = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
        return _count(db, names, "schedule_runs",
                      "SELECT count(*) FROM schedule_runs WHERE status IN ('running', 'uncertain')")
    except sqlite3.Error:
        raise DiagnosticError(UNCONFIRMED) from None
    finally:
        db.close()


def _open_database(database):
    if database.is_symlink() or not database.is_file():
        raise DiagnosticError(UNCONFIRMED)
    try:
        return sqlite3.connect(database.as_uri() + "?mode=ro", uri=True, timeout=2)
    except sqlite3.Error:
        raise DiagnosticError(UNCONFIRMED) from None


def inspect_http(port, password, tls_cert):
    if type(port) is not int or not 0 < port < 65536 or any(character in password for character in "\r\n\0"):
        raise DiagnosticError(UNCONFIRMED)
    authorization = "Basic " + base64.b64encode(f"opencode:{password}".encode()).decode()
    tls = pin = None
    if tls_cert is not None:
        try:
            if tls_cert.is_symlink() or not tls_cert.is_file():
                raise OSError
            pem = tls_cert.read_text()
            pin = hashlib.sha256(ssl.PEM_cert_to_DER_cert(pem)).hexdigest()
            tls = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
            tls.load_verify_locations(cadata=pem)
        except (OSError, ssl.SSLError, ValueError):
            raise DiagnosticError(UNCONFIRMED) from None
    active = _get_json(port, authorization, "/api/session/active", tls, pin)
    status = _get_json(port, authorization, "/session/status", tls, pin)
    data = active.get("data") if isinstance(active, dict) else None
    if not isinstance(data, dict) or not isinstance(status, dict):
        raise DiagnosticError(UNCONFIRMED)
    if data:
        raise DiagnosticError(OUTSTANDING)
    for value in status.values():
        if not isinstance(value, dict) or value.get("type") != "idle":
            raise DiagnosticError(OUTSTANDING)


def read_password(path):
    try:
        info = path.lstat()
        if (path.is_symlink() or not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or
                info.st_size > 16384 or (os.name != "nt" and (info.st_uid != os.getuid() or info.st_mode & 0o077))):
            raise OSError
        value = path.read_text().removesuffix("\n")
    except (OSError, UnicodeError):
        raise DiagnosticError(UNCONFIRMED) from None
    if not value or any(character in value for character in "\r\n\0"):
        raise DiagnosticError(UNCONFIRMED)
    return value


def pid_alive(pid):
    if type(pid) is not int or pid <= 0:
        return None
    # os.kill(pid, 0) is CTRL_C_EVENT on Windows and can signal a live process,
    # or report it dead when the console event is refused.
    if os.name == "nt":
        return _windows_pid_alive(pid)
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    except OSError:
        return False
    return True


def _windows_pid_alive(pid):
    import ctypes

    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.OpenProcess.argtypes = [ctypes.c_uint32, ctypes.c_int, ctypes.c_uint32]
    kernel.OpenProcess.restype = ctypes.c_void_p
    kernel.WaitForSingleObject.argtypes = [ctypes.c_void_p, ctypes.c_uint32]
    kernel.WaitForSingleObject.restype = ctypes.c_uint32
    kernel.CloseHandle.argtypes = [ctypes.c_void_p]
    kernel.CloseHandle.restype = ctypes.c_int
    handle = kernel.OpenProcess(0x100000, False, pid)  # SYNCHRONIZE
    if not handle:
        error = ctypes.get_last_error()
        if error == 87:  # ERROR_INVALID_PARAMETER: the pid is not running.
            return False
        if error == 5:  # ERROR_ACCESS_DENIED: the process exists.
            return True
        return None
    try:
        state = kernel.WaitForSingleObject(ctypes.c_void_p(handle), 0)
    finally:
        kernel.CloseHandle(ctypes.c_void_p(handle))
    if state == 0:  # WAIT_OBJECT_0: the process handle is signaled.
        return False
    if state == 258:  # WAIT_TIMEOUT: the process is still running.
        return True
    return None


def _jobs(directory, home, projects, *, private):
    if not os.path.lexists(directory):
        return False
    if directory.is_symlink() or not directory.is_dir():
        raise DiagnosticError(UNCONFIRMED)
    for path in directory.glob("*.json"):
        try:
            info = path.lstat()
        except OSError:
            raise DiagnosticError(UNCONFIRMED) from None
        # Another account's jobs in the shared temp directory are not this installation's work.
        # An unreadable file we own, and anything unreadable under the private directory, still refuses.
        if not private and os.name != "nt" and info.st_uid != os.getuid():
            continue
        if (stat.S_ISLNK(info.st_mode) or not stat.S_ISREG(info.st_mode) or
                path.with_suffix(".command").is_symlink()):
            raise DiagnosticError(UNCONFIRMED)
        if not path.with_suffix(".command").is_file():
            continue
        try:
            receipt = json.loads(path.read_text())
        except (OSError, UnicodeError, json.JSONDecodeError):
            raise DiagnosticError(UNCONFIRMED) from None
        if not isinstance(receipt, dict):
            raise DiagnosticError(UNCONFIRMED)
        if not private and not _in_installation(receipt.get("location"), home, projects):
            continue
        if receipt.get("state") in TERMINAL_JOBS:
            continue
        alive = pid_alive(receipt.get("pid"))
        if receipt.get("state") in ("reserved", "running") and alive is False:
            continue
        return True
    return False


def _in_installation(location, home, projects):
    if not isinstance(location, str):
        return False
    path = Path(location)
    if not path.is_absolute():
        return False
    return path == home or path.is_relative_to(home) or path == projects or path.is_relative_to(projects)


def _count(db, names, table, query):
    if table not in names:
        return 0
    row = db.execute(query).fetchone()
    if row is None or type(row[0]) is not int:
        raise DiagnosticError(UNCONFIRMED)
    return row[0]


def _get_json(port, authorization, path, tls, pin):
    connection = (http.client.HTTPSConnection("127.0.0.1", port, timeout=3, context=tls) if tls else
                  http.client.HTTPConnection("127.0.0.1", port, timeout=3))
    try:
        connection.connect()
        if tls and hashlib.sha256(connection.sock.getpeercert(binary_form=True)).hexdigest() != pin:
            raise DiagnosticError(UNCONFIRMED)
        connection.request("GET", path, headers={"Authorization": authorization})
        response = connection.getresponse()
        body = response.read(1_000_001)
        if response.status != 200 or len(body) > 1_000_000:
            raise DiagnosticError(UNCONFIRMED)
        return json.loads(body)
    except DiagnosticError:
        raise
    except (OSError, http.client.HTTPException, json.JSONDecodeError, ssl.SSLError, ValueError, AttributeError):
        raise DiagnosticError(UNCONFIRMED) from None
    finally:
        connection.close()
