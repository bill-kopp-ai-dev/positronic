"""File inventory for native release identity and installation preflight."""
import hashlib
import json
import stat


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def inventory(root):
    result = {}
    if not stat.S_ISDIR(root.lstat().st_mode):
        raise ValueError("release must be a directory")
    for path in sorted(root.rglob("*")):
        mode = path.lstat().st_mode
        if stat.S_ISDIR(mode):
            continue
        if not stat.S_ISREG(mode):
            raise ValueError("release contains a symlink or special file")
        name = path.relative_to(root).as_posix()
        if name != "build.json":
            result[name] = {"sha256": digest(path), "executable": bool(mode & 0o111)}
    return result


def verify(root):
    if not stat.S_ISREG((root / "build.json").lstat().st_mode):
        raise ValueError("release record must be a regular file")
    record = json.loads((root / "build.json").read_text())
    files = inventory(root)
    required = {"opencode", "opencode.jsonc", "positronic-seed", "positronic-serve-native.py",
                "positronic-broker-native.service"}
    if (record["schema"] != 1 or record["dirty"] is not False or
            not required <= files.keys() or record["files"] != files or
            record["sha256"] != files["opencode"]["sha256"]):
        raise ValueError("release inventory or build record differs")
    package = hashlib.sha256(json.dumps(record, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    return record, package
