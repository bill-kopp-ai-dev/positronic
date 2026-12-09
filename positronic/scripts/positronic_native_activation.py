"""Identity and durable publication of a healthy native activation."""
import json
import os
import re
import stat
import tempfile
from pathlib import Path

from positronic_native_diagnostics import DiagnosticError

ACTIVATION_INCONSISTENT = "The last healthy activation record is inconsistent."
ACTIVATION_CHANGED = "The last healthy activation record changed during removal."
ACTIVATION_MISMATCH = "The active activation record does not match the removed installation. It was preserved."
ACTIVATION_REMAINS = (
    "The active activation record remains. Rerun removal without deleting data "
    "so the removed installation can record it."
)
ACTIVATION_NEXT = "Reconcile the last healthy activation record, then rerun the verified uninstaller."


def sync_directory(path):
    if os.name == "nt":
        return
    descriptor = os.open(path, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)


def atomic_file(path, content, mode):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as stream:
        staged = Path(stream.name)
        try:
            stream.write(content)
            stream.flush()
            if os.name != "nt":
                os.fchmod(stream.fileno(), mode)
            os.fsync(stream.fileno())
            stream.close()
            staged.replace(path)
            sync_directory(path.parent)
        finally:
            staged.unlink(missing_ok=True)


def activation(settings):
    checksum = settings.get("archiveSha256")
    if checksum is None:
        return None
    target = settings["target"]
    system, architecture = target.split("-", 1)
    if (target not in ("linux-x86_64", "macos-arm64", "windows-x64") or
            not re.fullmatch(r"[a-f0-9]{64}", checksum) or
            not re.fullmatch(r"[a-f0-9]{40}", settings["commit"])):
        raise DiagnosticError("Invalid verified archive identity")
    return dict(version=settings["version"], commit=settings["commit"], target=target,
                os=system, architecture=architecture, archiveSha256=checksum)


def write_activation(root, settings):
    receipt = activation(settings)
    if receipt is not None:
        atomic_file(root / "deployment.lock", (json.dumps(receipt, indent=2) + "\n").encode(), 0o600)


def read_activation(path):
    """Return deployment.lock, or None when this installation has no healthy activation.

    A present record that is unsafe or does not match the activation identity is
    refused. The file is left in place.
    """
    if not os.path.lexists(path):
        return None
    try:
        info = path.lstat()
        reparse = bool(getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT)
        if (stat.S_ISLNK(info.st_mode) or reparse or not stat.S_ISREG(info.st_mode) or
                (os.name != "nt" and (info.st_uid != os.getuid() or info.st_mode & 0o077 or info.st_nlink != 1))):
            raise DiagnosticError(ACTIVATION_INCONSISTENT)
        receipt = json.loads(path.read_bytes())
        if not isinstance(receipt, dict) or activation(receipt) != receipt:
            raise DiagnosticError(ACTIVATION_INCONSISTENT)
    except DiagnosticError as error:
        if str(error) != ACTIVATION_INCONSISTENT:
            raise DiagnosticError(ACTIVATION_INCONSISTENT) from None
        raise
    except (OSError, json.JSONDecodeError, KeyError, TypeError, ValueError, AttributeError):
        raise DiagnosticError(ACTIVATION_INCONSISTENT) from None
    return receipt


def observe_activation(path, saved=None, *, saved_known=False):
    """Return the activation captured for this removal.

    The first observation uses the file. A later observation keeps the captured
    value when the file is unchanged or already gone, and refuses when it differs.
    """
    current = read_activation(path)
    if saved_known and current is not None and current != saved:
        raise DiagnosticError(ACTIVATION_CHANGED)
    return saved if saved_known else current


def release_active_activation(path, recorded):
    """Delete deployment.lock when it is the active reference already recorded."""
    current = read_activation(path)
    if current is None:
        return
    if current != recorded:
        raise DiagnosticError(ACTIVATION_MISMATCH)
    path.unlink()
    sync_directory(path.parent)


def removed_installation(settings, receipt, omitted):
    """Keep a removed installation, including the last healthy activation.

    Paths and hashes that name the release just removed are omitted. The
    remaining record is enough to reinstall with the preserved state or to
    delete that state later. `removed` stays true when `activation` is present.
    """
    retained = {key: value for key, value in settings.items() if key not in omitted and key not in ("removed", "activation")}
    retained["removed"] = True
    if receipt is not None:
        retained["activation"] = receipt
    return retained
