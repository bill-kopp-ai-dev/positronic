"""Shared path constraints for native installation."""

import hashlib
import os
from pathlib import Path
import stat

from positronic_native_diagnostics import DiagnosticError


RESERVED_STATE_NAMES = frozenset(
    name.casefold() for name in ("Projects", ".config", ".local", ".positronic-native"))


def state_path(account, value, portable_root=None):
    try:
        home = Path(value).expanduser().absolute()
        if home.resolve() != home or home.is_symlink():
            raise DiagnosticError("The state path is a link or redirects to another location. Choose a private directory")
    except (OSError, RuntimeError):
        raise DiagnosticError("Cannot resolve the state path. Choose a private directory") from None
    portable_state = portable_root / "state" if portable_root else None
    if ((home.parent != account and home != portable_state) or
            home.name.casefold() in RESERVED_STATE_NAMES or
            home.name.casefold().startswith(".positronic-diagnostics-")):
        raise DiagnosticError("Choose a canonical state directory directly under your account HOME")
    return home


def projects_path(value, home, deployment_root=None, *, destination=False):
    try:
        path = Path(value).expanduser()
        if destination and path.name != "Projects":
            raise DiagnosticError("The projects directory must be named Projects, for example /data/Projects")
        projects = (path.parent if destination else path).resolve(strict=True)
    except (OSError, RuntimeError):
        raise DiagnosticError("Choose a Projects directory under an existing, accessible parent") from None
    if (not projects.is_dir() or not os.access(projects, os.R_OK | os.X_OK) or
            projects.is_relative_to(home) or home.is_relative_to(projects / "Projects") or
            (deployment_root and projects.is_relative_to(deployment_root))):
        raise DiagnosticError("Choose an accessible parent for Projects outside the state and deployment directories")
    return projects


def empty_state(home):
    if not os.path.lexists(home):
        return
    info = home.lstat()
    if (not stat.S_ISDIR(info.st_mode) or
            getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT):
        raise DiagnosticError("The state path is occupied by a file or link. Choose an unused directory")
    if os.name != "nt" and (info.st_uid != os.getuid() or stat.S_IMODE(info.st_mode) != 0o700):
        raise DiagnosticError("The state directory needs to be owned by your account with mode 0700. "
                              "Choose an unused path or an empty private directory")
    if any(home.iterdir()):
        raise DiagnosticError("The state directory already contains data. Choose an unused path or an empty private directory")


def new_state_path(account, value, portable_root=None):
    home = state_path(account, value, portable_root)
    if os.name == "nt" and os.path.lexists(home):
        raise DiagnosticError("Choose a new state path so the installer can apply a private Windows ACL")
    empty_state(home)
    return home


def recorded_deployment(config):
    active = config / "native.json"
    removed = config / "native-removed.json"
    return next((path for path in (active, removed) if os.path.lexists(path)), None)


def record_token(record, content):
    return f"{record.name}:{hashlib.sha256(content).hexdigest()}"


def record_bytes(path):
    info = path.lstat()
    if (path.resolve() != path or not stat.S_ISREG(info.st_mode) or
            getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT or
            (os.name != "nt" and (info.st_uid != os.getuid() or info.st_mode & 0o077))):
        raise DiagnosticError("Installation record is unsafe. Reconcile it using the installation guide")
    return path.read_bytes()


def check_record(config, expected):
    record = recorded_deployment(config)
    actual = record_token(record, record_bytes(record)) if record else "new"
    if actual != expected:
        raise DiagnosticError("The installation record changed during preparation. Rerun the installer")
