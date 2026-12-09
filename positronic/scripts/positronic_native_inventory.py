"""Separate record of installed components and managed data.

Each entry has an absolute path and an owner. Files also carry a SHA-256.
Directories carry a device and inode. The record names the installed version
and the user service or scheduled task. Removal uses it to identify the
account installation and to decide what may be deleted.
"""
import csv
import ctypes
import hashlib
import os
from pathlib import Path
import re
import stat
import subprocess

from positronic_native_diagnostics import DiagnosticError


SCHEMA = 1
COMPONENT_ROLES = {"launcher", "cli", "unit", "release", "launch-agent"}
DATA_ROLES = {"state", "backup", "credential"}
PRESERVE = (
    "It was preserved. Upgrade with a verified installer so it records the inventory, "
    "or follow the manual removal procedure in the installation guide. "
    "Keep any path whose ownership you cannot confirm."
)


def account_owner():
    if os.name != "nt":
        return os.getuid()
    result = subprocess.run(["whoami.exe", "/user", "/fo", "csv", "/nh"],
                            capture_output=True, timeout=30, check=False)
    if result.returncode:
        raise DiagnosticError("Cannot identify the current Windows account")
    sid = next(csv.reader(result.stdout.decode(errors="replace").splitlines()))[-1]
    if not re.fullmatch(r"S-1-[0-9-]+", sid):
        raise DiagnosticError("Cannot identify the current Windows account")
    return sid


def file_entry(role, owner, sha256):
    return {"role": role, "owner": owner, "sha256": sha256}


def directory_entry(role, owner, identity):
    if not (isinstance(identity, list) and len(identity) == 2 and all(type(item) is int and item >= 0 for item in identity)):
        raise DiagnosticError("Installation inventory is inconsistent.")
    return {"role": role, "owner": owner, "identity": identity}


def make_inventory(version, service, components, data):
    record = {"schema": SCHEMA, "version": version, "service": service,
              "components": components, "data": data}
    require_inventory(record, service)
    return record


def require_inventory(value, service):
    if value is None:
        raise DiagnosticError("No installation inventory.")
    if (not isinstance(value, dict) or set(value) != {"schema", "version", "service", "components", "data"} or
            value.get("schema") != SCHEMA or not isinstance(value.get("version"), str) or not value["version"] or
            value.get("service") != service or
            not _entries(value.get("components"), COMPONENT_ROLES) or
            not _entries(value.get("data"), DATA_ROLES) or
            set(value["components"]) & set(value["data"])):
        raise DiagnosticError("Installation inventory is inconsistent.")
    return value


def scope_lines(inventory, *, remove_components, purge):
    service = inventory["service"]
    lines = [f"Installed version: {inventory['version']}. Service: {service['kind']} {service['id']}."]
    if remove_components:
        lines.append("Removal scope:")
        for path, entry in sorted(inventory["components"].items()):
            lines.append(f"component {entry['role']}: {path}")
    lines.append("Managed data scope:")
    if not inventory["data"]:
        lines.append("managed data: none recorded")
    for path, entry in sorted(inventory["data"].items()):
        action = "preserve" if entry["role"] == "credential" or not purge else "delete"
        lines.append(f"managed data {entry['role']} ({action}): {path}")
    return lines


def confirm_entry(path, entry, *, missing_ok=False, kind="component"):
    """Return whether the path still matches the recorded owner and content.

    A missing path is ignored only while resuming a removal that already
    deleted it. Any other mismatch leaves the path in place.
    """
    label = "Installed component" if kind == "component" else "Managed data"
    candidate = Path(path)
    if not candidate.is_absolute() or (os.path.lexists(candidate) and _redirected(candidate)):
        _reject(f"{label} ownership cannot be confirmed: {candidate}")
    if not os.path.lexists(candidate):
        if missing_ok:
            return False
        _reject(f"{label} is missing: {candidate}")
    info = candidate.lstat()
    try:
        observed = _owner(candidate)
    except DiagnosticError:
        _reject(f"{label} ownership cannot be confirmed: {candidate}")
    if observed != entry["owner"] or entry["owner"] != account_owner():
        _reject(f"{label} ownership cannot be confirmed: {candidate}")
    if os.name != "nt" and info.st_mode & 0o022:
        _reject(f"{label} ownership cannot be confirmed: {candidate}")
    if "sha256" in entry:
        if not stat.S_ISREG(info.st_mode) or (os.name != "nt" and info.st_nlink != 1):
            _reject(f"{label} ownership cannot be confirmed: {candidate}")
        if hashlib.sha256(candidate.read_bytes()).hexdigest() != entry["sha256"]:
            _reject(f"{label} was modified: {candidate}")
    elif [info.st_dev, info.st_ino] != entry["identity"] or not stat.S_ISDIR(info.st_mode):
        _reject(f"{label} ownership cannot be confirmed: {candidate}")
    return True


def _entries(section, roles):
    if not isinstance(section, dict):
        return False
    for path, entry in section.items():
        if not isinstance(path, str) or not Path(path).is_absolute() or "\x00" in path or not isinstance(entry, dict):
            return False
        if entry.get("role") not in roles or not _owner_value(entry.get("owner")):
            return False
        digest = entry.get("sha256")
        identity = entry.get("identity")
        hashed = isinstance(digest, str) and re.fullmatch(r"[a-f0-9]{64}", digest) is not None
        identified = (isinstance(identity, list) and len(identity) == 2 and
                      all(type(item) is int and item >= 0 for item in identity))
        if hashed == identified or set(entry) != ({"role", "owner", "sha256"} if hashed else {"role", "owner", "identity"}):
            return False
    return True


def _owner_value(value):
    if os.name == "nt":
        return isinstance(value, str) and re.fullmatch(r"S-1-[0-9-]+", value) is not None
    return type(value) is int and value >= 0


def _redirected(path):
    info = path.lstat()
    return (stat.S_ISLNK(info.st_mode) or
            bool(getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT))


def _owner(path):
    if os.name != "nt":
        return path.lstat().st_uid
    advapi32 = ctypes.WinDLL("advapi32", use_last_error=True)
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    advapi32.GetNamedSecurityInfoW.argtypes = [
        ctypes.c_wchar_p, ctypes.c_int, ctypes.c_uint32,
        ctypes.POINTER(ctypes.c_void_p), ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p,
        ctypes.POINTER(ctypes.c_void_p)]
    advapi32.GetNamedSecurityInfoW.restype = ctypes.c_uint32
    advapi32.ConvertSidToStringSidW.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p)]
    advapi32.ConvertSidToStringSidW.restype = ctypes.c_int
    kernel32.LocalFree.argtypes = [ctypes.c_void_p]
    kernel32.LocalFree.restype = ctypes.c_void_p
    owner = ctypes.c_void_p()
    descriptor = ctypes.c_void_p()
    # SE_FILE_OBJECT and OWNER_SECURITY_INFORMATION. The SID points into the descriptor.
    status = advapi32.GetNamedSecurityInfoW(
        str(path), 1, 1, ctypes.byref(owner), None, None, None, ctypes.byref(descriptor))
    if status:
        raise DiagnosticError(f"Path ownership cannot be confirmed: {path}")
    try:
        text = ctypes.c_void_p()
        if not advapi32.ConvertSidToStringSidW(owner, ctypes.byref(text)):
            raise DiagnosticError(f"Path ownership cannot be confirmed: {path}")
        try:
            return ctypes.wstring_at(text)
        finally:
            kernel32.LocalFree(text)
    finally:
        kernel32.LocalFree(descriptor)


def _reject(message):
    raise DiagnosticError(message)
