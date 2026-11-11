#!/usr/bin/env python3
"""Plan or install a user controller unit; never enable or start it."""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import stat
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[2]
UNIT = "positronic-update-controller.service"


def digest(data):
    return hashlib.sha256(data).hexdigest()


def directory(path, private=False):
    if not path.is_absolute() or path.resolve(strict=True) != path:
        raise ValueError("directory must be an absolute canonical path")
    info = path.stat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & (0o077 if private else 0o022):
        raise ValueError("directory must be owner-controlled" + (" and private" if private else ""))


def quote(value, command=False):
    if any(ord(c) < 32 or ord(c) == 127 for c in value):
        raise ValueError("control characters are not allowed in systemd paths")
    if any(token in value for token in ("@CONFIG@", "@LOCK@", "@BUN@", "@HELPER@")):
        raise ValueError("systemd path contains a template token")
    result = value.replace("\\", "\\\\").replace('"', '\\"').replace("%", "%%")
    return result.replace("$", "$$") if command else result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--home", required=True, type=Path)
    parser.add_argument("--bun", required=True, type=Path)
    parser.add_argument("--release", required=True, type=Path)
    parser.add_argument("--config", required=True, type=Path)
    parser.add_argument("--helper-directory", required=True, type=Path)
    parser.add_argument("--unit-directory", required=True, type=Path)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--dry-run", action="store_true")
    mode.add_argument("--apply-plan", type=Path)
    args = parser.parse_args()
    os.umask(0o077)
    for path in (args.home, args.release, args.helper_directory, args.unit_directory):
        directory(path, private=path == args.home)
    lock = args.home / "runtime/serve.lock"
    sys.dont_write_bytecode = True
    spec = importlib.util.spec_from_file_location("native_install", ROOT / "positronic/scripts/positronic-native-install.py")
    native = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(native)
    if (lock.exists() or lock.is_symlink()) and not native.owner_is_dead(lock / "owner.json"):
        raise ValueError("Stop the existing HOME authority before installation; owner is live or unverifiable")
    bun = args.bun.resolve(strict=True)
    if subprocess.check_output([bun, "--version"], text=True).strip() != "1.3.14":
        raise ValueError("Bun 1.3.14 required")
    helper = args.release / "controller.js"
    record = json.loads((args.release / "build.json").read_text())
    helper_bytes = helper.read_bytes()
    if (record.get("schemaVersion") != 1 or record.get("bunVersion") != "1.3.14" or
        record.get("bunSha256") != digest(bun.read_bytes()) or record.get("helperSha256") != digest(helper_bytes)):
        raise ValueError("helper or Bun differs from build record")
    if not args.config.is_absolute() or args.config.resolve(strict=True) != args.config:
        raise ValueError("config must be an absolute canonical path")
    config_bytes = args.config.read_bytes()
    env = dict(os.environ, POSITRONIC_UPDATE_CONTROLLER_CONFIG=str(args.config))
    subprocess.run([bun, helper, "--check-config"], env=env, check=True, stdout=subprocess.DEVNULL)
    if args.config.read_bytes() != config_bytes or helper.read_bytes() != helper_bytes:
        raise ValueError("controller config or helper changed during validation")
    config = json.loads(config_bytes)
    if config["controllerUnit"] != UNIT:
        raise ValueError("config controllerUnit does not match the versioned unit")
    lock_directory = Path(config["lockDirectory"])
    directory(lock_directory, private=True)
    lock_path = lock_directory / "controller-service.lock"
    if lock_path.is_symlink():
        raise ValueError("controller service lock cannot be a symlink")
    if lock_path.exists():
        info = lock_path.stat()
        if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077 or info.st_nlink != 1:
            raise ValueError("controller service lock must be a private owner-controlled file")
    helper_target = args.helper_directory / "positronic-update-controller.js"
    unit_target = args.unit_directory / UNIT
    if helper_target.exists() or helper_target.is_symlink() or unit_target.exists() or unit_target.is_symlink():
        raise ValueError("destination exists; replacement requires a separate upgrade procedure")
    template = (ROOT / "positronic/systemd" / UNIT).read_text()
    for key, value in {"@CONFIG@": args.config, "@LOCK@": lock_path, "@BUN@": bun, "@HELPER@": helper_target}.items():
        template = template.replace(key, quote(str(value), command=key != "@CONFIG@"))
    if "@CONFIG@" in template or "@LOCK@" in template or "@BUN@" in template or "@HELPER@" in template:
        raise ValueError("invalid unit template")
    with tempfile.TemporaryDirectory(prefix="positronic-unit-verify-") as tmp:
        unit = Path(tmp) / UNIT
        unit.write_text(template)
        subprocess.run(["systemd-analyze", "--user", "verify", unit], check=True)
    plan = {"schemaVersion": 1, "home": str(args.home), "config": str(args.config),
            "configSha256": digest(config_bytes), "bun": str(bun), "bunSha256": digest(bun.read_bytes()),
            "helperSourceSha256": digest(helper_bytes), "helperDestination": str(helper_target),
            "unitDestination": str(unit_target), "unitSha256": digest(template.encode()), "unit": template}
    if args.dry_run:
        print(json.dumps(plan, indent=2))
        return
    if json.loads(args.apply_plan.read_text()) != plan:
        raise ValueError("dry-run plan no longer matches current inputs")
    created = []
    try:
        for path, data, mode in ((helper_target, helper_bytes, 0o600), (unit_target, template.encode(), 0o600)):
            fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, mode)
            created.append(path)
            with os.fdopen(fd, "wb") as output:
                output.write(data)
                output.flush()
                os.fsync(output.fileno())
    except BaseException:
        for path in reversed(created):
            path.unlink()
        raise
    print(json.dumps({"unit": str(unit_target), "helper": str(helper_target), "started": False}))


if __name__ == "__main__":
    main()
