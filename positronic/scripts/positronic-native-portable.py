"""Install and operate a verified standalone Positronic payload on macOS or Windows."""
import argparse
import base64
from contextlib import contextmanager
import csv
import ctypes
import html
import hashlib
import json
import os
from pathlib import Path
import platform
import plistlib
import re
import secrets
import shlex
import shutil
import socket
import sqlite3
import stat
import subprocess
import sys
import tempfile
import time
import urllib.request

sys.dont_write_bytecode = True

from positronic_native_package import BINARIES, digest, verify


WINDOWS = sys.platform == "win32"
LABEL = "com.positronicbean.positronic.native"
TARGET = "windows-x64" if WINDOWS else "macos-arm64"


def command(*args, check=True, **options):
    result = subprocess.run(args, capture_output=True, timeout=90, **options)
    if result.returncode and check:
        raise ValueError(f"{Path(args[0]).name} failed with status {result.returncode}")
    return result


def redirected(path):
    info = path.lstat()
    return (stat.S_ISLNK(info.st_mode) or
            bool(getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT))


def identity(path):
    info = path.lstat()
    if (redirected(path) or path.resolve(strict=True) != path or not stat.S_ISDIR(info.st_mode) or
            (not WINDOWS and (info.st_uid != os.getuid() or info.st_mode & 0o022))):
        raise ValueError(f"Unsafe managed directory: {path}")
    return [info.st_dev, info.st_ino]


def check_tree(path, expected):
    if identity(path) != expected:
        raise ValueError(f"Managed directory was replaced: {path}")
    for entry in path.rglob("*"):
        info = entry.lstat()
        if (redirected(entry) or info.st_dev != expected[0] or os.path.ismount(entry) or
                (not WINDOWS and info.st_uid != os.getuid()) or
                not (stat.S_ISDIR(info.st_mode) or stat.S_ISREG(info.st_mode) and info.st_nlink == 1)):
            raise ValueError(f"Unsafe entry in managed directory: {entry}")


def read(path):
    if redirected(path) or not path.is_file():
        raise ValueError(f"Expected a regular file: {path}")
    return json.loads(path.read_bytes())


def file_operation(operation, *args):
    # Windows can retain a sharing lock while it scans a newly copied executable.
    deadline = time.monotonic() + 15
    while True:
        try:
            return operation(*args)
        except OSError as error:
            if not WINDOWS or error.winerror not in (5, 32, 33) or time.monotonic() >= deadline:
                raise
            time.sleep(0.25)


def atomic(path, data, mode=0o600):
    if os.path.lexists(path) and (redirected(path) or not path.is_file()):
        raise ValueError(f"Expected a regular file: {path}")
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as stream:
        temporary = Path(stream.name)
        try:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
            stream.close()
            temporary.chmod(mode)
            file_operation(temporary.replace, path)
        finally:
            temporary.unlink(missing_ok=True)


def record(path, value):
    atomic(path, (json.dumps(value, indent=2) + "\n").encode())


def windows_sid():
    value = command("whoami.exe", "/user", "/fo", "csv", "/nh").stdout.decode(errors="replace")
    sid = next(csv.reader(value.splitlines()))[-1]
    if not re.fullmatch(r"S-1-[0-9-]+", sid):
        raise ValueError("Cannot identify the current Windows account")
    return sid


def powershell(script):
    prefix = "$ErrorActionPreference = 'Stop'; "
    encoded = base64.b64encode((prefix + script).encode("utf-16-le")).decode()
    system = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0"
    env = dict(os.environ, PSModulePath=str(system / "Modules"))
    result = command(str(system / "powershell.exe"), "-NoLogo", "-NoProfile", "-NonInteractive",
                     "-EncodedCommand", encoded, env=env, check=False)
    if result.returncode:
        diagnostic = result.stderr.decode(errors="replace")
        messages = re.findall(r'<S S="Error">(.*?)</S>', diagnostic)
        detail = html.unescape(" ".join(messages) if messages else diagnostic)
        detail = " ".join(re.sub(r"_x000[AD]_", " ", detail).split())
        raise ValueError(f"Windows account or Task Scheduler operation failed: {detail[:500]}")
    return result.stdout.strip()


def ps_literal(value):
    return "'" + str(value).replace("'", "''") + "'"


class Supervisor:
    def __init__(self, root, account, login):
        self.root = root
        self.login = login
        if WINDOWS:
            self.sid = windows_sid()
            self.name = LABEL + "." + self.sid
            self.query = ("$task = Get-ScheduledTask | Where-Object { $_.TaskPath -eq '\\' -and $_.TaskName -eq "
                          + ps_literal(self.name) + " }; ")
        else:
            self.domain = f"gui/{os.getuid()}"
            self.name = f"{self.domain}/{LABEL}"
            self.plist = (account / "Library/LaunchAgents" if login else root) / (LABEL + ".plist")

    def registered(self):
        if WINDOWS:
            xml = powershell(self.query + "if ($task) { Export-ScheduledTask -InputObject $task }")
            return hashlib.sha256(xml).hexdigest() if xml else None
        if not os.path.lexists(self.plist):
            return None
        if redirected(self.plist) or self.plist.resolve() != self.plist or not self.plist.is_file():
            raise ValueError("Unsafe LaunchAgent path")
        return digest(self.plist)

    def running(self):
        if WINDOWS:
            return powershell(self.query + "if ($task) { $task.State.ToString() }") in (b"Running", b"Queued")
        result = command("/bin/launchctl", "print", self.name, check=False)
        if result.returncode:
            return False
        self.check_loaded(result.stdout)
        return bool(re.search(rb"(?m)^\s*pid = [1-9][0-9]*\s*$", result.stdout))

    def check_loaded(self, output):
        matches = re.findall(rb"(?m)^\s*path = (.*)$", output)
        if not matches or os.fsdecode(matches[0].strip()) != str(self.plist):
            raise ValueError("A different LaunchAgent is loaded under the Positronic label")

    def register(self, settings):
        if self.registered() or self.running():
            raise ValueError("A supervisor entry already exists under the Positronic name")
        entry = Path(settings["release"]) / Path(__file__).name
        args = [str(Path(sys.executable).resolve()), str(entry), "serve"]
        if WINDOWS:
            exe, arguments = ps_literal(args[0]), ps_literal(subprocess.list2cmdline(args[1:]))
            trigger = (" -Trigger (New-ScheduledTaskTrigger -AtLogOn -User " + ps_literal(self.sid) + ")"
                       if self.login else "")
            powershell(
                f"$action = New-ScheduledTaskAction -Execute {exe} -Argument {arguments}; "
                f"$principal = New-ScheduledTaskPrincipal -UserId {ps_literal(self.sid)} "
                "-LogonType Interactive -RunLevel Limited; "
                "$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([timespan]::Zero) "
                "-MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries; "
                f"Register-ScheduledTask -TaskName {ps_literal(self.name)} -Action $action "
                f"-Principal $principal -Settings $settings{trigger} | Out-Null"
            )
        else:
            self.plist.parent.mkdir(exist_ok=True)
            identity(self.plist.parent)
            atomic(self.plist, plistlib.dumps(dict(
                Label=LABEL, ProgramArguments=args, RunAtLoad=self.login,
                WorkingDirectory=settings["account"], StandardOutPath=str(self.root / "server.log"),
                StandardErrorPath=str(self.root / "server.log"),
            )))
        return self.registered()

    def start(self):
        if WINDOWS:
            powershell(self.query + "if (!$task) { throw 'Missing Positronic task' }; Start-ScheduledTask -InputObject $task")
        else:
            loaded = command("/bin/launchctl", "print", self.name, check=False)
            if loaded.returncode:
                command("/bin/launchctl", "bootstrap", self.domain, self.plist)
                if self.login:  # RunAtLoad starts it during bootstrap.
                    return
            else:
                self.check_loaded(loaded.stdout)
            command("/bin/launchctl", "kickstart", self.name)

    def stop(self):
        if WINDOWS:
            if not self.running():
                return
            instance = self.root / "server-instance.json"
            wait_for(lambda: instance.exists() or not self.running(),
                     "The task has no registered server instance")
            if instance.exists():
                request = self.root / "stop-request.json"
                record(request, read(instance))
                wait_for(lambda: not self.running(), "The task did not finish stopping its server")
                request.unlink(missing_ok=True)
        else:
            loaded = command("/bin/launchctl", "print", self.name, check=False)
            if not loaded.returncode:
                self.check_loaded(loaded.stdout)
                command("/bin/launchctl", "bootout", self.name)

    def unregister(self, expected, missing_ok=False):
        actual = self.registered()
        if actual is None and missing_ok:
            if self.running():
                raise ValueError("Supervisor is still running without its registered entry")
            return
        if not expected or actual != expected:
            raise ValueError("Supervisor entry changed. Reconcile it before continuing.")
        self.stop()
        if WINDOWS:
            powershell(self.query + "Unregister-ScheduledTask -InputObject $task -Confirm:$false")
        else:
            self.plist.unlink()
        if self.registered() or self.running():
            raise ValueError("Supervisor entry is still present after removal")


@contextmanager
def locked(root):
    path = root / "installation.lock"
    if os.path.lexists(path) and (redirected(path) or not path.is_file()):
        raise ValueError("Unsafe installation lock")
    with path.open("a+b") as handle:
        if WINDOWS:
            import msvcrt
            handle.seek(0)
            msvcrt.locking(handle.fileno(), msvcrt.LK_LOCK, 1)
        else:
            import fcntl
            fcntl.flock(handle, fcntl.LOCK_EX)
        yield


def authority_released(home):
    lock = home / "runtime/serve.lock"
    if not os.path.lexists(lock):
        return True
    try:
        if redirected(lock):
            return False
        info = read(lock / "owner.json")
        pid = info["pid"]
        host = info["host"]
        if (not isinstance(host, str) or host.casefold() != socket.gethostname().casefold() or
                type(pid) is not int or not 0 < pid < 2**32):
            return False
        if WINDOWS:
            kernel = ctypes.WinDLL("kernel32", use_last_error=True)
            kernel.OpenProcess.restype = ctypes.c_void_p
            handle = kernel.OpenProcess(0x100000, False, pid)  # SYNCHRONIZE
            if handle:
                try:
                    return kernel.WaitForSingleObject(ctypes.c_void_p(handle), 0) == 0
                finally:
                    kernel.CloseHandle(ctypes.c_void_p(handle))
            return ctypes.get_last_error() == 87  # ERROR_INVALID_PARAMETER for a dead PID.
        os.kill(pid, 0)
        return False
    except ProcessLookupError:
        return True
    except (OSError, KeyError, ValueError):
        return False


def environment(settings):
    path = Path(settings["home"])
    release = Path(settings["release"])
    env = {key: value for key, value in os.environ.items()
           if not key.upper().startswith(("XDG_", "OPENCODE_", "POSITRONIC_"))}
    env.update(HOME=settings["account"], POSITRONIC_HOME=str(path), POSITRONIC_PROJECTS=settings["projects"],
               EXPERIMENTAL_POSITRONIC="true", OPENCODE_CONFIG=str(path / "opencode.jsonc"),
               OPENCODE_SERVER_USERNAME="opencode", OPENCODE_SERVER_PASSWORD=settings["password"],
               OPENCODE_DB=str(path / "opencode.db"), OPENCODE_DISABLE_AUTOUPDATE="true",
               POSITRONIC_IMMUTABLE_RUNTIME="true",
               POSITRONIC_PROJECT_TEMPLATES_DIR=str(release / "share/templates/project"),
               POSITRONIC_SKILL_ASSETS_DIR=str(release / "share/templates/global-skills"))
    env.update({f"XDG_{kind.upper()}_HOME": str(path / "runtime" / kind)
                for kind in ("data", "config", "state", "cache")})
    return env


def health(settings):
    if authority_released(Path(settings["home"])):
        return False
    url = f"http://127.0.0.1:{settings['port']}/global/health"
    authorization = base64.b64encode(f"opencode:{settings['password']}".encode()).decode()
    try:
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with opener.open(urllib.request.Request(url, headers={"Authorization": "Basic " + authorization}), timeout=2) as response:
            result = json.load(response)
            return (isinstance(result, dict) and result.get("healthy") is True and
                    result.get("version") == settings["version"])
    except (OSError, ValueError):
        return False


def wait_for(predicate, diagnostic, seconds=30):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if predicate():
            return
        time.sleep(0.2)
    raise ValueError(diagnostic)


def run_windows_server(root, invocation, settings, account):
    instance = root / "server-instance.json"
    request = root / "stop-request.json"
    with (root / "server.log").open("ab") as log:
        process = subprocess.Popen(invocation, env=environment(settings), cwd=account, stdout=log, stderr=log)
        try:
            receipt = {"pid": process.pid, "token": secrets.token_hex(24)}
            record(instance, receipt)
            while process.poll() is None:
                if request.exists() and read(request) == receipt:
                    process.terminate()
                    process.wait(timeout=15)
                    return 0
                time.sleep(0.2)
            return process.returncode
        finally:
            if process.poll() is None:
                process.kill()
                process.wait(timeout=15)
            instance.unlink(missing_ok=True)


def start(root, supervisor, settings):
    if supervisor.registered() != settings["supervisor"]:
        raise ValueError("Supervisor entry differs from the installed record")
    if not health(settings):
        if not authority_released(Path(settings["home"])) and not supervisor.running():
            raise ValueError("A different or unverifiable process owns the state directory")
        if not supervisor.running():
            supervisor.start()
        wait_for(lambda: supervisor.running() and health(settings), "Server did not become ready. Inspect server.log.")
    record(root / "deployment.lock", {key: settings[key] for key in ("version", "commit", "target", "archiveSha256")})


def installed_release(root, settings):
    key = settings["package"]
    if not re.fullmatch(r"[a-f0-9]{64}", key) or Path(settings["release"]) != root / "releases" / key:
        raise ValueError("Invalid installed release location")
    return Path(settings["release"])


def launcher(root):
    return root / ("positronic.cmd" if WINDOWS else "positronic")


def launcher_bytes(settings):
    script = str(Path(settings["release"]) / Path(__file__).name)
    python = str(Path(sys.executable).resolve())
    if WINDOWS:
        if any(c in python + script for c in "%!\r\n"):
            raise ValueError("Unsupported character in the Windows launcher path")
        return f'@echo off\r\n"{python}" "{script}" launch %*\r\n'.encode()
    return ("#!/bin/sh\nexec " + shlex.join([python, script, "launch"]) + ' "$@"\n').encode()


def check_launcher(root, settings, missing_ok=False):
    path = launcher(root)
    if not os.path.lexists(path) and missing_ok:
        return
    if not path.is_file() or redirected(path) or digest(path) != settings["launcher"]:
        raise ValueError("Installed launcher differs from the recorded component")


def backup_database(home, root, expected):
    source = home / "opencode.db"
    if not source.exists():
        return expected, None
    if redirected(source) or not source.is_file():
        raise ValueError("Unsafe installed database")
    backup = root / "backups"
    if expected:
        if identity(backup) != expected:
            raise ValueError("Managed backup directory was replaced")
    else:
        backup.mkdir()
    identified = identity(backup)
    target = backup / (secrets.token_hex(12) + ".sqlite")
    original = sqlite3.connect(source.as_uri() + "?mode=ro", uri=True)
    try:
        connection = sqlite3.connect(target)
        try:
            original.backup(connection)
            connection.execute("PRAGMA journal_mode=DELETE")
            if connection.execute("PRAGMA integrity_check").fetchone() != ("ok",):
                raise ValueError("SQLite backup integrity check failed")
        finally:
            connection.close()
    finally:
        original.close()
    return identified, target


def restore_database(home, backup):
    database = home / "opencode.db"
    paths = [database, *(Path(str(database) + suffix) for suffix in ("-wal", "-shm", "-journal"))]
    for path in paths:
        if os.path.lexists(path) and (redirected(path) or not path.is_file()):
            raise ValueError(f"Cannot restore a database over an unsafe path: {path}")
    with tempfile.TemporaryDirectory(dir=home) as temporary:
        staged = Path(temporary) / "opencode.db"
        if backup is not None:
            shutil.copyfile(backup, staged)
        for path in paths[1:]:
            path.unlink(missing_ok=True)
        if backup is None:
            database.unlink(missing_ok=True)
        else:
            staged.replace(database)


def verify_source(args):
    source = args.release.absolute()
    identity(source)
    build, package = verify(source, architecture=TARGET)
    if (not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", args.version) or
            not re.fullmatch(r"[a-f0-9]{40}", args.commit) or
            (build["version"], build["commit"], package) != (args.version, args.commit, args.inventory_sha256)):
        raise ValueError("Expected version, commit or inventory differs from the payload")
    for tool in ("git", "rg"):
        if not shutil.which(tool):
            raise ValueError(f"Missing host tool: {tool}")
    if not 1024 <= args.port <= 65535 or not re.fullmatch(r"[a-f0-9]{64}", args.archive_sha256):
        raise ValueError("Use an unprivileged port and the verified archive SHA-256")
    return source, build, package


def install(root, account, active, removed, args, verified):
    source, build, package = verified
    previous = read(active) if active.exists() else read(removed) if removed.exists() else None
    home = root / "state"
    login = previous["login"] if previous else args.login
    supervisor = Supervisor(root, account, login)
    was_active = active.exists()
    if previous:
        if Path(previous["home"]) != home or identity(home) != previous["homeIdentity"]:
            raise ValueError("The registered state directory was replaced")
        version = lambda value: tuple(map(int, value.split(".")))
        if version(args.version) < version(previous["version"]):
            raise ValueError("Select the installed or a higher release version")
    if was_active:
        check_launcher(root, previous)
        if supervisor.registered() != previous["supervisor"]:
            raise ValueError("Installed supervisor differs from its record")
        if supervisor.running() or not authority_released(home):
            raise ValueError("Reconcile sessions and jobs, then run the installed launcher with stop")
    elif launcher(root).exists() or supervisor.registered() or supervisor.running():
        raise ValueError("Unregistered launcher or supervisor entry already exists")
    if not previous and os.path.lexists(home):
        raise ValueError("An unregistered state directory already exists")
    releases = root / "releases"
    releases.mkdir(exist_ok=True)
    identity(releases)
    destination = releases / package
    if destination.exists():
        if verify(destination, architecture=TARGET)[1] != package:
            raise ValueError("Existing release inventory differs")
    else:
        with tempfile.TemporaryDirectory(dir=releases) as temporary:
            staged = Path(temporary) / "release"
            shutil.copytree(source, staged, symlinks=True)
            if verify(staged, architecture=TARGET)[1] != package:
                raise ValueError("Payload changed during copying")
            file_operation(staged.rename, destination)
            validation = Path(temporary) / "validation"
            validation.mkdir()
            probe = dict(account=str(validation), home=str(validation), projects=str(validation),
                         release=str(destination), password=secrets.token_urlsafe(24))
            if command(destination / BINARIES[TARGET], "--version", env=environment(probe)).stdout.decode().strip() != args.version:
                raise ValueError("Executable version differs from the verified inventory")
    if was_active and previous["package"] == package:
        if not args.defer_start:
            start(root, supervisor, previous)
        print(f"Already installed. Launcher: {launcher(root)}")
        return

    backup_identity = None
    backup = None
    if previous:
        backup_identity, backup = backup_database(home, root, previous.get("backupIdentity"))
    else:
        home.mkdir(mode=0o700)
        atomic(home / "opencode.jsonc", (destination / "opencode.jsonc").read_bytes())
    settings = dict(account=str(account), home=str(home), homeIdentity=identity(home),
                    projects=previous["projects"] if previous else str(account), login=login,
                    port=previous["port"] if previous else args.port,
                    password=previous["password"] if previous else secrets.token_urlsafe(36),
                    release=str(destination), package=package, version=args.version, commit=args.commit,
                    backupIdentity=backup_identity,
                    target=TARGET, archiveSha256=args.archive_sha256, binarySha256=build["sha256"])
    content = launcher_bytes(settings)
    settings["launcher"] = hashlib.sha256(content).hexdigest()
    pending = root / "install-pending.json"
    journal = dict(previous=previous, candidate=settings, previousActive=was_active,
                   databaseBackup=str(backup) if backup else None)
    record(pending, journal)
    previous_unregistered = False
    try:
        if was_active:
            supervisor.unregister(previous["supervisor"])
            previous_unregistered = True
        settings["supervisor"] = supervisor.register(settings)
        record(pending, journal)
        record(active, settings)
        atomic(launcher(root), content, 0o700)
        if not args.defer_start:
            start(root, supervisor, settings)
    except (OSError, ValueError, KeyboardInterrupt):
        if settings.get("supervisor"):
            supervisor.unregister(settings["supervisor"])
            wait_for(lambda: authority_released(home), "Candidate server is still using the HOME")
            restore_database(home, backup)
        if previous_unregistered:
            previous["supervisor"] = supervisor.register(previous)
            previous["backupIdentity"] = backup_identity
            record(active, previous)
            atomic(launcher(root), launcher_bytes(previous), 0o700)
        elif not was_active:
            active.unlink(missing_ok=True)
            launcher(root).unlink(missing_ok=True)
            if not previous and not (home / "opencode.db").exists():
                check_tree(home, settings["homeIdentity"])
                shutil.rmtree(home)
            if previous:
                previous["backupIdentity"] = backup_identity
                record(removed, previous)
        pending.unlink()
        raise
    removed.unlink(missing_ok=True)
    pending.unlink()
    print(f"Installed {settings['version']}. Launcher: {launcher(root)}")


def uninstall(root, account, active, removed, purge):
    pending = root / "uninstall-pending.json"
    resuming = pending.exists()
    if resuming:
        pending_record = read(pending)
        settings = pending_record["settings"]
        if active.exists() and read(active) != settings:
            raise ValueError("Installed record changed during removal")
        if pending_record["purge"] != purge:
            raise ValueError("Resume with the same purge option")
    elif active.exists():
        settings = read(active)
    elif removed.exists() and purge:
        settings = read(removed)
    else:
        print("No active Positronic installation is registered.")
        return
    home = root / "state"
    if Path(settings["home"]) != home or Path(settings["projects"]) != account:
        raise ValueError("Registered paths differ from the standalone layout")
    supervisor = Supervisor(root, account, settings["login"])
    if supervisor.running() or not authority_released(home):
        raise ValueError("Reconcile sessions and jobs, then run the installed launcher with stop")
    if not settings.get("removed"):
        check_launcher(root, settings, missing_ok=resuming)
        release = installed_release(root, settings)
        retired = release.with_name(".retiring-" + release.name)
        if release.exists():
            if retired.exists() or verify(release, architecture=TARGET)[1] != settings["package"]:
                raise ValueError("Installed release inventory differs")
            release_identity = identity(release)
            if resuming and release_identity != pending_record["releaseIdentity"]:
                raise ValueError("Installed release directory was replaced")
        elif resuming:
            release_identity = pending_record["releaseIdentity"]
        else:
            raise ValueError("Installed release is missing")
    else:
        release_identity = None
    data = {home: settings["homeIdentity"]}
    backups = root / "backups"
    if settings.get("backupIdentity"):
        data[backups] = settings["backupIdentity"]
    if purge:
        mcp = home / "mcp"
        if os.path.lexists(mcp) and (redirected(mcp) or not mcp.is_dir() or any(mcp.iterdir())):
            raise ValueError("Reconcile the managed MCP state before purge")
        for path, expected in data.items():
            if not resuming or os.path.lexists(path):
                check_tree(path, expected)
        if not sys.stdin.isatty() or not sys.stdout.isatty():
            raise ValueError("Purge requires an interactive terminal")
        print("This permanently deletes managed configuration, database, history and backups.")
        for path in data:
            print(f"  {path}")
        if input("Type PURGE to confirm: ") != "PURGE":
            print("Purge cancelled.")
            return
    if not resuming:
        record(pending, dict(settings=settings, purge=purge, releaseIdentity=release_identity))
    if not settings.get("removed"):
        supervisor.unregister(settings["supervisor"], missing_ok=resuming)
        if not authority_released(home):
            raise ValueError("State directory is still in use")
        launcher(root).unlink(missing_ok=True)
        if release.exists():
            check_tree(release, release_identity)
            file_operation(release.rename, retired)
        if retired.exists():
            check_tree(retired, release_identity)
            file_operation(shutil.rmtree, retired)
        retained = {key: value for key, value in settings.items()
                    if key not in ("release", "package", "binarySha256", "launcher", "supervisor")}
        if not purge:
            record(removed, dict(retained, removed=True))
        active.unlink(missing_ok=True)
        (root / "deployment.lock").unlink(missing_ok=True)
    if purge:
        for path, expected in data.items():
            if os.path.lexists(path):
                check_tree(path, expected)
                file_operation(shutil.rmtree, path)
        removed.unlink(missing_ok=True)
    pending.unlink()
    print("Removed the registered deployment." if purge else f"Removed components. Preserved data at {home}.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_subparsers(dest="action", required=True)
    setup = actions.add_parser("install")
    setup.add_argument("--release", type=Path, required=True)
    setup.add_argument("--version", required=True)
    setup.add_argument("--commit", required=True)
    setup.add_argument("--archive-sha256", required=True)
    setup.add_argument("--inventory-sha256", required=True)
    setup.add_argument("--port", type=int, default=4096)
    setup.add_argument("--login", action="store_true")
    setup.add_argument("--defer-start", action="store_true")
    actions.add_parser("uninstall").add_argument("--purge", action="store_true")
    actions.add_parser("launch")
    actions.add_parser("serve")
    args = (argparse.Namespace(action="launch", arguments=sys.argv[2:])
            if sys.argv[1:2] == ["launch"] else parser.parse_args())
    if sys.version_info < (3, 11):
        raise ValueError("Python 3.11 or newer is required")
    if not ((WINDOWS and platform.machine().lower() == "amd64") or
            (sys.platform == "darwin" and platform.machine() == "arm64")):
        raise ValueError("Use this installer on macOS Apple Silicon or Windows x64")
    os.umask(0o077)
    account = Path.home().resolve(strict=True)
    if not WINDOWS and os.geteuid() == 0:
        raise ValueError("Run with your own account, without sudo")
    root = account / ".positronic-native"
    verified = verify_source(args) if args.action == "install" else None
    if args.action == "install" and not os.path.lexists(root):
        root.mkdir(mode=0o700)
        if WINDOWS:
            path = ps_literal(root)
            descriptor = ps_literal(f"D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;{windows_sid()})")
            powershell(
                f"$acl = Get-Acl -LiteralPath {path}; "
                f"$acl.SetSecurityDescriptorSddlForm({descriptor}, "
                "[System.Security.AccessControl.AccessControlSections]::Access); "
                f"Set-Acl -LiteralPath {path} -AclObject $acl"
            )
    if not os.path.lexists(root) and args.action == "uninstall":
        print("No Positronic installation is registered.")
        return
    identity(root)
    if WINDOWS:
        sid = windows_sid()
        powershell(
            f"$acl = Get-Acl -LiteralPath {ps_literal(root)}; "
            f"$allowed = @({ps_literal(sid)}, 'S-1-5-18'); "
            "if (!$acl.AreAccessRulesProtected) { throw 'The Positronic root ACL inherits permissions' }; "
            "$unexpected = @($acl.GetAccessRules($true, $true, [System.Security.Principal.SecurityIdentifier]) | "
            "Where-Object { $_.AccessControlType -eq 'Allow' -and $_.IdentityReference.Value -notin $allowed }); "
            "if ($unexpected.Count -gt 0) { throw 'The Positronic root ACL grants access to another identity' }"
        )
    active = root / "native.json"
    removed = root / "native-removed.json"
    if args.action == "serve":
        settings = read(active)
        release = installed_release(root, settings)
        if Path(__file__).resolve().parent != release:
            raise ValueError("Supervisor is pointing to an obsolete release")
        home = Path(settings["home"])
        if identity(home) != settings["homeIdentity"]:
            raise ValueError("The registered state directory was replaced")
        if os.path.lexists(root / "uninstall-pending.json"):
            raise ValueError("Resume the interrupted removal before starting the server")
        mcp = home / "mcp"
        if os.path.lexists(mcp) and (redirected(mcp) or not mcp.is_dir() or any(mcp.iterdir())):
            raise ValueError("Standalone requires a HOME without managed Docker MCP state")
        binary = release / BINARIES[TARGET]
        if digest(binary) != settings["binarySha256"]:
            raise ValueError("Installed executable differs from the verified release")
        invocation = [str(binary), "serve", "--hostname", "127.0.0.1", "--port", str(settings["port"])]
        if WINDOWS:
            sys.exit(run_windows_server(root, invocation, settings, account))
        os.chdir(account)
        os.execve(binary, invocation, environment(settings))

    with locked(root):
        if (root / "install-pending.json").exists():
            raise ValueError("An installation was interrupted. Reconcile install-pending.json and the supervisor.")
        if args.action == "uninstall":
            return uninstall(root, account, active, removed, args.purge)
        if (root / "uninstall-pending.json").exists():
            raise ValueError("Resume the interrupted removal first")
        if args.action == "install":
            return install(root, account, active, removed, args, verified)
        settings = read(active)
        binary = installed_release(root, settings) / BINARIES[TARGET]
        if digest(binary) != settings["binarySha256"]:
            raise ValueError("Installed executable differs from the verified release")
        supervisor = Supervisor(root, account, settings["login"])
        if supervisor.registered() != settings["supervisor"]:
            raise ValueError("The supervisor differs from the registered installation")
        arguments = args.arguments
        action = arguments[0] if arguments else ""
        if action == "stop":
            supervisor.stop()
            wait_for(lambda: authority_released(Path(settings["home"])), "Server still owns the HOME")
            return
        if action == "start" or not action or action.startswith(("--dir", "--continue", "--session")):
            start(root, supervisor, settings)
            if action == "start":
                return
            arguments = ["attach", f"http://127.0.0.1:{settings['port']}", *arguments]
    sys.exit(subprocess.call([binary, *arguments], env=environment(settings)))


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(130)
    except (OSError, ValueError, KeyError, subprocess.SubprocessError) as error:
        sys.exit(f"Positronic native: {error}")
