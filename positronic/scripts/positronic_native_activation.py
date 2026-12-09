"""Identity and durable publication of a healthy native activation."""
import json
import os
import re
import tempfile
from pathlib import Path

from positronic_native_diagnostics import DiagnosticError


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
