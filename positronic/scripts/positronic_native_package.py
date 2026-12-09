"""File inventory for native release identity and installation preflight."""
import hashlib
import json
import stat
import subprocess
import tarfile
import zipfile

from positronic_native_diagnostics import DiagnosticError


BINARIES = {"linux-x86_64": "opencode", "macos-arm64": "positronic", "windows-x64": "positronic.exe"}
INSTALLERS = {"linux-x86_64": "positronic-native-install.py", "macos-arm64": "positronic-native-install",
              "windows-x64": "positronic-native-install.ps1"}
UNINSTALLERS = {"linux-x86_64": "uninstall", "macos-arm64": "uninstall", "windows-x64": "uninstall.ps1"}


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def inventory(root, architecture="linux-x86_64"):
    result = {}
    if not stat.S_ISDIR(root.lstat().st_mode):
        raise DiagnosticError("release must be a directory")
    for path in sorted(root.rglob("*")):
        info = path.lstat()
        mode = info.st_mode
        if getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
            raise DiagnosticError("release contains a reparse point")
        if stat.S_ISDIR(mode):
            continue
        if not stat.S_ISREG(mode):
            raise DiagnosticError("release contains a symlink or special file")
        name = path.relative_to(root).as_posix()
        if name != "build.json":
            # ZIP extraction on Windows has no POSIX execute bits.
            executable = path.suffix.lower() == ".exe" if architecture == "windows-x64" else bool(mode & 0o111)
            result[name] = {"sha256": digest(path), "executable": executable}
    return result


def verify(root, *, architecture=None):
    if not stat.S_ISREG((root / "build.json").lstat().st_mode):
        raise DiagnosticError("release record must be a regular file")
    record = json.loads((root / "build.json").read_text())
    target = record.get("architecture", "linux-x86_64")
    if not isinstance(target, str) or target not in BINARIES or (architecture is not None and target != architecture):
        raise DiagnosticError("Unexpected native release architecture")
    binary = BINARIES[target]
    files = inventory(root, target)
    required = {binary, "opencode.jsonc"}
    if target == "linux-x86_64":
        required.update({"positronic-seed", "positronic-serve-native.py", "positronic-broker-native.service"})
    if (record["schema"] != 1 or record["dirty"] is not False or
            not required <= files.keys() or record["files"] != files or
            not files[binary]["executable"] or record["sha256"] != files[binary]["sha256"]):
        raise DiagnosticError("release inventory or build record differs")
    package = hashlib.sha256(json.dumps(record, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    return record, package


def extract(archive, destination, target):
    if target == "macos-arm64":
        subprocess.run(["pkgutil", "--expand-full", archive, destination], capture_output=True, check=True, timeout=180)
        return destination / "Payload/release"
    if target == "windows-x64":
        with zipfile.ZipFile(archive) as source:
            source.extractall(destination)
    if target == "linux-x86_64":
        with tarfile.open(archive, "r:gz") as source:
            _extract_tar(source, destination)
    return destination / "release"


def _extract_tar(source, destination):
    """Extract with tarfile's data filter. Python 3.11.0–3.11.3 lack that argument."""
    extractall = source.extractall
    if "filter" not in getattr(extractall, "__code__", type("", (), {"co_varnames": ()})()).co_varnames:
        raise DiagnosticError("Python 3.11.4 or newer is required to extract the release archive")
    extractall(destination, filter="data")
