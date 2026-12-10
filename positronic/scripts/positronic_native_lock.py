"""Native installer serialization and conservative Linux HOME lock inspection."""
from contextlib import ExitStack, contextmanager
import errno
import json
import os
from pathlib import Path
import socket
import stat
import time

from positronic_native_diagnostics import DiagnosticError


class LifecycleBusy(DiagnosticError):
    pass


@contextmanager
def lifecycle_lock(path, *, wait=True):
    """Keep the lock inode for the life of the account, including across purge."""
    if os.path.lexists(path):
        info = path.lstat()
        if not stat.S_ISREG(info.st_mode) or getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
            raise DiagnosticError("Unsafe installation lock")
    flags = os.O_CREAT | os.O_RDWR | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0)
    with os.fdopen(os.open(path, flags, 0o600), "r+b") as handle:
        info = os.fstat(handle.fileno())
        if (not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or not _same_lock_file(info, path) or
                (os.name != "nt" and (info.st_uid != os.getuid() or info.st_mode & 0o077))):
            raise DiagnosticError("Unsafe installation lock")
        if os.name == "nt":
            import msvcrt

            while True:
                try:
                    msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
                    break
                except OSError as error:
                    if error.errno not in (errno.EACCES, errno.EAGAIN, errno.EDEADLK):
                        raise
                    if not wait:
                        raise LifecycleBusy("Another lifecycle operation is in progress") from None
                    time.sleep(0.2)
        else:
            import fcntl

            try:
                fcntl.flock(handle, fcntl.LOCK_EX | (0 if wait else fcntl.LOCK_NB))
            except BlockingIOError:
                raise LifecycleBusy("Another lifecycle operation is in progress") from None
        if not _same_lock_file(os.fstat(handle.fileno()), path):
            raise DiagnosticError("Unsafe installation lock")
        yield


def _same_lock_file(held, path):
    """Return whether ``path`` still names the inode in ``held``.

    Windows has no O_NOFOLLOW. Opening a lock that was replaced by a reparse
    point follows it, so the held inode has to match a fresh lstat.
    """
    try:
        current = path.lstat()
    except OSError:
        return False
    reparse = bool(getattr(current, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT)
    return (not reparse and stat.S_ISREG(current.st_mode) and current.st_nlink == 1 and
            (current.st_dev, current.st_ino) == (held.st_dev, held.st_ino))


def activation_permit(lock):
    # A synchronous start delegates admission to a supervisor child. The
    # kernel revokes this permit if the coordinating process exits.
    return lifecycle_lock(lock.with_name(".activation.lock"))


@contextmanager
def supervisor_admission(lock, install_pending, removal_pending):
    with ExitStack() as held:
        delegated = False
        try:
            held.enter_context(lifecycle_lock(lock, wait=False))
        except LifecycleBusy:
            try:
                with lifecycle_lock(lock.with_name(".activation.lock"), wait=False):
                    pass
            except LifecycleBusy:
                delegated = True
            else:
                raise
        if os.path.lexists(removal_pending):
            raise DiagnosticError(f"Resume the interrupted removal before starting the server: {removal_pending}")
        if not delegated and os.path.lexists(install_pending):
            raise DiagnosticError(f"Reconcile the interrupted installation before starting the server: {install_pending}")
        yield delegated


def owner_is_dead(path):
    """ADR 0051: identical conservative evidence rules to runtime FileLock."""
    # os.kill(pid, 0) is CTRL_C_EVENT on Windows. This evidence is the Linux
    # /proc start time. Without it, the owner stays live and the lock stays put.
    if os.name == "nt":
        return False
    try:
        owner = json.loads(path.read_text())
        if not isinstance(owner, dict) or owner.get("host") != socket.gethostname():
            return False
        pid = owner.get("pid")
        if type(pid) is not int or pid <= 0:
            return False
        try:
            os.kill(pid, 0)
        except ProcessLookupError:
            return True
        except PermissionError:
            pass
        boot = Path("/proc/sys/kernel/random/boot_id").read_text().strip()
        if not boot or not isinstance(owner.get("boot"), str) or not owner["boot"]:
            return False
        if not isinstance(owner.get("start"), str) or not owner["start"].isascii() or not owner["start"].isdigit():
            return False
        if owner["boot"] != boot:
            return True
        stat = Path(f"/proc/{pid}/stat").read_text()
        start = stat[stat.rfind(")") + 2:].split()[19]
        return start.isascii() and start.isdigit() and owner["start"] != start
    except (OSError, ValueError, IndexError, OverflowError):
        return False
