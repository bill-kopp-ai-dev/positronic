#!/usr/bin/env python3
"""Install the explicit ADR 0046 native bridge, preserving the existing HOME."""
import argparse
import datetime
import hashlib
import json
import os
import socket
from pathlib import Path
import pwd
import secrets
import shlex
import shutil
import sqlite3
import subprocess


def render_launcher(invocation):
    return f'''#!/bin/sh
set -eu
if [ "$#" -eq 0 ]; then exec {invocation} attach; fi
if [ -d "$1" ]; then exec {invocation} attach --dir "$@"; fi
exec {invocation} cli "$@"
'''


def snapshot(source, target):
    if not source.exists():
        return
    if source.is_symlink():
        target.symlink_to(os.readlink(source))
        return
    if source.is_dir():
        target.mkdir(mode=0o700)
        for entry in source.iterdir():
            if entry.name.endswith(("-wal", "-shm", "-journal")):
                continue
            snapshot(entry, target / entry.name)
        return
    if source.suffix in [".db", ".sqlite", ".sqlite3"]:
        with sqlite3.connect(source.as_uri() + "?mode=ro", uri=True, timeout=30) as original, sqlite3.connect(target) as backup:
            original.backup(backup)
            if backup.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise ValueError("SQLite backup integrity check failed")
        target.chmod(0o600)
        return
    shutil.copy2(source, target)


def owner_is_dead(path):
    """ADR 0051: identical conservative evidence rules to runtime FileLock."""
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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--release", type=Path, required=True)
    parser.add_argument("--home", type=Path, required=True)
    parser.add_argument("--projects", type=Path, required=True)
    parser.add_argument("--opencode-config", type=Path, required=True)
    parser.add_argument("--journal-okf", action="store_true", help="preserve an already-authorized Journal opt-in")
    parser.add_argument("--enable", action="store_true")
    parser.add_argument("--linger", action="store_true", help="explicitly enable boot without login")
    args = parser.parse_args()
    os.umask(0o077)
    account = Path.home()
    home = args.home.resolve(strict=True)
    if home.stat().st_uid != os.getuid() or home.stat().st_mode & 0o077:
        raise ValueError("Existing HOME must be private and owned by the current UID")
    lock = home / "runtime/serve.lock"
    if lock.exists() and not owner_is_dead(lock / "owner.json"):
        raise ValueError("Stop the existing HOME authority before install; owner is live or unverifiable")
    release = args.release.resolve(strict=True)
    record = json.loads((release / "build.json").read_text())
    if hashlib.sha256((release / "opencode").read_bytes()).hexdigest() != record["sha256"]:
        raise ValueError("Runtime hash differs from build record")
    subprocess.run([release / "opencode", "--version"], check=True, capture_output=True)
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    backup = account / ".local/state/positronic/backups" / f"issue-0015-{stamp}-{secrets.token_hex(3)}"
    backup.mkdir(parents=True, mode=0o700)
    # Snapshot the domains read/written by this rollout, not transient browser,
    # build or download caches. SQLite uses its backup protocol, including WAL.
    for name in ["mcp", "identity", "journals", "journal-state", "memory", "policy.json", "state.json"]:
        snapshot(home / name, backup / name)
    snapshot(home / "runtime/data/opencode", backup / "opencode-data")
    snapshot(home / "runtime/config/opencode", backup / "opencode-config")
    snapshot(args.opencode_config.resolve(strict=True), backup / "effective-config.jsonc")
    launcher = account / ".local/bin/positronic"
    unit = account / ".config/systemd/user/positronic-broker-native.service"
    snapshot(launcher, backup / "launcher")
    snapshot(unit, backup / "unit")
    destination = account / ".local/share/positronic/native" / record["sha256"][:16]
    if destination.exists():
        raise ValueError("Release destination already exists; inspect it before replacing")
    shutil.copytree(release, destination)
    for path in destination.rglob("*"):
        if path.is_file():
            path.chmod(0o555 if path.name == "opencode" else 0o444)
    config_dir = account / ".config/positronic"
    config_dir.mkdir(parents=True, exist_ok=True, mode=0o700)
    config_path = config_dir / "native.json"
    snapshot(config_path, backup / "native.json")
    password = config_dir / "server-password"
    if not password.exists():
        with password.open("x") as stream:
            stream.write(secrets.token_urlsafe(48) + "\n")
        password.chmod(0o600)
    docker = shutil.which("docker")
    if not docker:
        raise ValueError("Docker CLI required")
    context = subprocess.check_output([docker, "context", "show"], text=True).strip()
    engine = subprocess.check_output([docker, "--context", context, "info", "--format", "{{.ID}}"], text=True).strip()
    cli = account / ".local/bin/positronic-server-cli"
    snapshot(cli, backup / "server-cli")
    settings = dict(home=str(home), projects=str(args.projects.resolve(strict=True)), binary=str(destination / "opencode"),
                    release=str(destination), sha256=record["sha256"], passwordFile=str(password),
                    opencodeConfig=str(args.opencode_config.resolve(strict=True)), docker=docker,
                    dockerContext=context, engine=engine, port=4096, cli=str(cli),
                    environment={"POSITRONIC_JOURNAL_OKF": "1"} if args.journal_okf else {})
    config_path.write_text(json.dumps(settings, indent=2) + "\n")
    config_path.chmod(0o600)
    invocation = f"/usr/bin/python3 {shlex.quote(str(destination / 'positronic-serve-native.py'))} {shlex.quote(str(config_path))}"
    cli.parent.mkdir(parents=True, exist_ok=True)
    cli.write_text(f'#!/bin/sh\nexec {invocation} cli "$@"\n')
    cli.chmod(0o755)
    launcher.write_text(render_launcher(invocation))
    launcher.chmod(0o755)
    unit.parent.mkdir(parents=True, exist_ok=True)
    unit.write_text((destination / "positronic-broker-native.service").read_text().replace("@RELEASE@", str(destination)).replace("@CONFIG@", str(config_path)))
    before_linger = subprocess.check_output(["loginctl", "show-user", pwd.getpwuid(os.getuid()).pw_name, "-p", "Linger", "--value"], text=True).strip()
    (backup / "deployment.json").write_text(json.dumps({"release": str(destination), "previousLinger": before_linger, "unit": str(unit), "config": str(config_path)}, indent=2) + "\n")
    subprocess.run(["systemctl", "--user", "daemon-reload"], check=True)
    if args.linger:
        subprocess.run(["loginctl", "enable-linger", pwd.getpwuid(os.getuid()).pw_name], check=True)
    if args.enable:
        subprocess.run(["systemctl", "--user", "enable", "--now", unit.name], check=True)
    print(json.dumps({"release": str(destination), "sha256": record["sha256"], "backup": str(backup), "unit": str(unit), "enabled": args.enable, "lingerRequested": args.linger}, indent=2))


if __name__ == "__main__":
    main()
