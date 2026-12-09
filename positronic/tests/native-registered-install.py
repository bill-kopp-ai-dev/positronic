#!/usr/bin/env python3
"""Exercise reexecution and contention using an exact archive in a clean test account."""

import argparse
from contextlib import ExitStack, closing
import json
import os
from pathlib import Path
import runpy
import socket
import sqlite3
import subprocess
import sys
import tempfile
import time

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

from positronic_native_lock import lifecycle_lock
from positronic_native_package import digest, extract, verify


WAITING_INSTALLER = """
from contextlib import contextmanager
from pathlib import Path
import runpy
import sys

checkpoint = Path(sys.argv[1])
sys.argv = sys.argv[2:]
sys.path.insert(0, str(Path(sys.argv[0]).parent))
import positronic_native_lock

acquire = positronic_native_lock.lifecycle_lock

@contextmanager
def mark_attempt(path, **kwargs):
    checkpoint.touch()
    with acquire(path, **kwargs) as held:
        yield held

positronic_native_lock.lifecycle_lock = mark_attempt
runpy.run_path(sys.argv[0], run_name="__main__")
"""


def check(result, refusal=None):
    if refusal:
        if result.returncode == 0 or refusal not in result.stderr:
            raise ValueError(f"Expected {refusal!r}, got exit {result.returncode}: {result.stderr[-1600:]}")
    elif result.returncode:
        raise ValueError(f"Unexpected exit {result.returncode}: {result.stderr[-1600:]}")


def installed_test(package, work):
    account = Path.home().resolve()
    linux = sys.platform == "linux"
    windows = os.name == "nt"
    target = "linux-x86_64" if linux else "windows-x64" if windows else "macos-arm64"
    root = account / (".local/share/positronic/native" if linux else ".positronic-native")
    config = (account / ".config/positronic" if linux else root) / "native.json"
    if config.exists() or config.with_name("native-removed.json").exists():
        raise ValueError("Use a disposable account without a Positronic installation record")

    candidate = json.loads((package / "package-record.json").read_bytes())
    archive = package / candidate["asset"]
    if archive.parent != package or candidate["architecture"] != target or digest(archive) != candidate["sha256"]:
        raise ValueError("Archive does not match the target and package record")
    release = extract(archive, work / "payload", target)
    build, inventory = verify(release, architecture=target)
    identity = build["version"], build["commit"], inventory
    if identity != (candidate["version"], candidate["commit"], candidate["inventorySha256"]):
        raise ValueError("Extracted release does not match its package record")
    print(json.dumps(dict(target=target, version=build["version"], commit=build["commit"],
                          archiveSha256=candidate["sha256"], inventorySha256=inventory)), flush=True)

    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = str(probe.getsockname()[1])
    home = account / ".positronic-registered-test"
    divergent = work / "divergent-home"
    divergent.mkdir(mode=0o700)
    lock = root / (".install.lock" if linux else "installation.lock")
    receipt = root / "deployment.lock"
    launcher = account / ".local/bin/positronic" if linux else root / ("positronic.cmd" if windows else "positronic")
    if linux:
        home.mkdir(mode=0o700)
        entry = release / "positronic-native-install.py"
        install = ["--release", release, "--profile", "standalone", "--port", port]
        home_refusal = "HOME change requires an explicit migration"
    else:
        entry = release / "positronic-native-portable.py"
        install = ["install", "--release", release, "--version", build["version"], "--commit", build["commit"],
                   "--port", port, "--defer-start", "--login"]
        home_refusal = "Reuse the registered state and projects paths"
    install += ["--archive-sha256", candidate["sha256"], "--inventory-sha256", inventory]
    command = [sys.executable, "-B", entry, *install, "--home", home]
    environment = dict(os.environ, OPENCODE_DISABLE_MODELS_FETCH="true", TERM="xterm-256color")

    def run(*args, refusal=None):
        check(subprocess.run(args, capture_output=True, text=True, env=environment, timeout=90), refusal)

    run(*command, *(["--enable"] if linux else []))

    def before_reopen(settings):
        installed = Path(settings["release"])
        if linux:
            unit = account / ".config/systemd/user/positronic-broker-native.service"
            serve = [sys.executable, "-B", installed / "positronic-serve-native.py", config, "serve"]
            database = Path(settings["database"])
        else:
            unit = None if windows else account / "Library/LaunchAgents/com.positronicbean.positronic.native.plist"
            serve = [sys.executable, "-B", installed / entry.name, "serve"]
            database = home / "opencode.db"
        protected = [config, receipt, launcher, Path(settings["passwordFile"]), database,
                     Path(settings["opencodeConfig"]) if linux else home / "opencode.jsonc"]
        if unit is not None:
            protected.append(unit)
        original = {path: digest(path) for path in protected}
        lock_identity = lock.stat()

        def unchanged(paths):
            if any(digest(path) != original[path] for path in paths) or not os.path.samestat(lock_identity, lock.stat()):
                raise ValueError("The registered installation or its account lock changed unexpectedly")
            if any(divergent.iterdir()):
                raise ValueError("A refused install wrote into the divergent HOME")

        packaged_config = release / "opencode.jsonc"
        contents = packaged_config.read_bytes()
        try:
            packaged_config.write_bytes(contents + b"\n// Installed integrity fixture\n")
            run(*command, refusal="release inventory")
        finally:
            packaged_config.write_bytes(contents)
        run(*command[:-1], divergent, refusal=home_refusal)
        unchanged(original)
        print("Modified payload and divergent HOME refused with the installed state preserved.", flush=True)

        with ExitStack() as jobs:
            with lifecycle_lock(lock):
                installers = []
                for name, state in (("retry", home), ("divergent", divergent)):
                    marker = work / name
                    args = [sys.executable, "-B", "-c", WAITING_INSTALLER, marker, entry, *install, "--home", state]
                    child = jobs.enter_context(subprocess.Popen(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                                               text=True, env=environment))
                    jobs.callback(lambda process: process.kill() if process.poll() is None else None, child)
                    installers.append((child, marker))
                deadline = time.monotonic() + 30
                while not all(marker.is_file() for _, marker in installers):
                    if time.monotonic() >= deadline or any(child.poll() is not None for child, _ in installers):
                        raise ValueError("Concurrent installers did not reach the account lock")
                    time.sleep(0.05)
                run(*serve, refusal="Another lifecycle operation is in progress")
                if any(child.poll() is not None for child, _ in installers):
                    raise ValueError("An installer proceeded while the account lock was held")
                unchanged(original)
            for (child, _), refusal in zip(installers, (None, home_refusal)):
                stdout, stderr = child.communicate(timeout=90)
                check(subprocess.CompletedProcess(child.args, child.returncode, stdout, stderr), refusal)
        unchanged(path for path in original if path != config)
        current = json.loads(config.read_bytes())
        choices = ["home", "projects", "port", "release", "passwordFile", "archiveSha256", "package"]
        choices += ["profile", "opencodeConfig", "database"] if linux else ["login", "supervisor"]
        if any(current[key] != settings[key] for key in choices):
            raise ValueError("Reexecution changed a registered installation choice")
        if linux:
            enabled = subprocess.check_output(["systemctl", "--user", "is-enabled", unit.name], text=True).strip()
            if enabled != "enabled":
                raise ValueError("Reexecution changed the enabled user unit")
        with closing(sqlite3.connect(database.as_uri() + "?mode=ro", uri=True)) as db:
            if db.execute("PRAGMA integrity_check").fetchone() != ("ok",):
                raise ValueError("Reexecuting the installer damaged the session database")
        print("Both installers waited, the supervisor refused admission, and the valid retry preserved SQLite and the activation receipt.", flush=True)

    exercise = runpy.run_path(str(Path(__file__).with_name("native-installed-session.py")))["exercise"]
    exercise(build["version"], build["commit"], already_running=linux, before_reopen=before_reopen)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--package", type=Path, required=True)
    options = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="native-registered-install-") as temporary:
        installed_test(options.package.resolve(strict=True), Path(temporary).resolve())
