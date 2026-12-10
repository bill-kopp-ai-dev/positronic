#!/usr/bin/env python3
"""Rehearse Linux removal: deferred start, preserved history, purge, and Docker.

The active-service removal remains in native-install-test.py, which starts the
real authority. This script uses the same disposable supervisor and does not
call the host's systemd or the host Docker CLI during removal.
"""

import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import socket
import sqlite3
import stat
import subprocess
import sys
import tarfile
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT / "tests"))

from native_smoke_terminal import terminal
from positronic_native_package import inventory, verify

UNIT = "positronic-broker-native.service"
OVERLAY = (
    "positronic_native_diagnostics.py",
    "positronic_native_choices.py",
    "positronic_native_activation.py",
    "positronic_native_inventory.py",
    "positronic_native_quiesce.py",
    "positronic_native_purge.py",
    "positronic_native_lock.py",
    "positronic_native_docker.py",
    "positronic_native_package.py",
    "positronic-serve-native.py",
    "positronic-policy-authority-launch.py",
    "positronic-native-uninstall.py",
    "positronic-native-install.py",
    "uninstall",
)
SUPERVISOR = r"""#!/usr/bin/python3
import os, shlex, signal, sqlite3, subprocess, sys, time
from pathlib import Path
account = Path.home()
command = sys.argv[2]
failure = account / "fail"
if command == "show":
    unit = account / ".config/systemd/user/positronic-broker-native.service"
    if "ActiveState" in sys.argv:
        print("active" if (account / "pid").exists() else "inactive")
    elif "FragmentPath" in sys.argv:
        print(unit if unit.exists() else "")
    elif "DropInPaths" in sys.argv:
        print(" ".join(str(path) for path in unit.with_suffix(".service.d").glob("*.conf")))
    elif "MainPID" in sys.argv:
        if failure.exists() and failure.read_text() == "commit":
            failure.unlink()
            os.kill(os.getppid(), signal.SIGKILL)
        print((account / "pid").read_text() if (account / "pid").exists() else "0")
    else:
        print("enabled" if (account / "enabled").exists() else "disabled")
elif command == "daemon-reload":
    if failure.exists() and failure.read_text() == "interrupt":
        failure.unlink()
        os.kill(os.getppid(), signal.SIGKILL)
    if failure.exists() and failure.read_text() == "reload":
        failure.unlink()
        print("fixture-private-subprocess-output", file=sys.stderr)
        sys.exit(1)
elif command == "start":
    unit = (account / ".config/systemd/user/positronic-broker-native.service").read_text()
    args = [shlex.split(line.split("=", 1)[1]) for line in unit.splitlines()
            if line.startswith(("ExecStart=", "ExecStartPost="))]
    with (account / "server.log").open("ab") as logs:
        server = subprocess.Popen(args[0], stdout=logs, stderr=logs, start_new_session=True)
    (account / "pid").write_text(str(server.pid))
    if subprocess.run(args[1]).returncode:
        sys.exit(1)
    if failure.exists() and failure.read_text() == "start":
        failure.unlink()
        with sqlite3.connect(os.environ["TEST_DB"]) as db:
            db.execute("CREATE TABLE failed_candidate_change (id INTEGER)")
        sys.exit(1)
elif command == "stop":
    pidfile = account / "pid"
    if pidfile.exists():
        pid = int(pidfile.read_text())
        try:
            os.kill(pid, signal.SIGTERM)
        except ProcessLookupError:
            pass
        for _ in range(100):
            state = Path(f"/proc/{pid}/stat")
            if not state.exists() or state.read_text().rsplit(")", 1)[1].split()[0] == "Z":
                break
            time.sleep(.05)
        else:
            sys.exit(1)
        pidfile.unlink()
elif command == "enable":
    (account / "enabled").touch()
elif command == "disable":
    (account / "enabled").unlink(missing_ok=True)
else:
    raise RuntimeError("Unexpected boot-policy mutation")
"""
LOGINCTL = "#!/bin/sh\necho \"$*\" >> \"$HOME/linger-calls\"\necho yes\n"
DOCKER = """#!/usr/bin/env python3
import sys
from pathlib import Path
Path(sys.argv[0]).with_name("docker-calls.log").open("a").write(" ".join(sys.argv[1:]) + "\\n")
if sys.argv[1:3] == ["info", "--format"] and "{{.ID}}" in sys.argv[-1]:
    print("engine-rehearsal-id")
elif sys.argv[1:3] == ["info", "--format"] and "OSType" in sys.argv[-1]:
    print("linux")
"""
HOLDER = """
import fcntl, os, sys, time
from pathlib import Path
lock, ready, release = map(Path, sys.argv[1:])
fd = os.open(lock, os.O_RDWR)
fcntl.flock(fd, fcntl.LOCK_EX)
ready.write_text("held")
while not release.exists():
    time.sleep(0.05)
"""


def check(condition, detail):
    if not condition:
        raise SystemExit(detail)


def run(command, env, *, fails=None, timeout=180):
    result = subprocess.run(command, env=env, cwd=env["HOME"], capture_output=True, text=True, timeout=timeout)
    detail = (result.stdout + result.stderr)[-2000:]
    if fails:
        check(result.returncode != 0 and fails in result.stderr, f"Expected {fails!r}\n{detail}")
    else:
        check(result.returncode == 0, f"Command failed\n{detail}")
    check("fixture-private-subprocess-output" not in detail, "Private subprocess output leaked")
    return result


def history(database):
    connection = sqlite3.connect(database.as_uri() + "?mode=ro", uri=True)
    try:
        return connection.execute("SELECT note FROM rehearsal_history").fetchall()
    finally:
        connection.close()


def plant_history(database):
    connection = sqlite3.connect(database)
    try:
        connection.execute("CREATE TABLE rehearsal_history (note TEXT NOT NULL)")
        connection.execute("INSERT INTO rehearsal_history (note) VALUES ('preserved-turn')")
        connection.commit()
    finally:
        connection.close()
    check(history(database) == [("preserved-turn",)], "History marker was not stored")


def user_records():
    home = Path.home()
    paths = (
        home / ".config/positronic/native.json",
        home / ".config/positronic/native-removed.json",
        home / ".local/share/positronic/native/.uninstall-pending",
        home / ".positronic-native/native.json",
        home / ".positronic-native/native-removed.json",
        home / ".positronic-native/uninstall-pending.json",
    )
    return tuple((str(path), path.read_bytes() if path.is_file() else None) for path in paths)


def engine_snapshot():
    docker = shutil.which("docker")
    if not docker:
        return ("absent",)
    queries = (
        ("info", "--format", "{{.ID}}"),
        ("images", "--no-trunc", "--format", "{{.ID}}"),
        ("volume", "ls", "--format", "{{.Name}}"),
        ("ps", "-a", "--no-trunc", "--format", "{{.ID}}"),
        ("network", "ls", "--format", "{{.ID}}"),
    )
    recorded = []
    for args in queries:
        result = subprocess.run([docker, *args], capture_output=True, text=True, timeout=30)
        check(result.returncode == 0, f"Host engine query failed: {' '.join(args)}\n{result.stderr}")
        recorded.append(result.stdout)
    return tuple(recorded)


def prepare(archive, output, *, as_packed=False):
    if output.exists():
        shutil.rmtree(output)
    output.mkdir(parents=True, mode=0o700)
    with tarfile.open(archive, "r:gz") as source:
        source.extractall(output, filter="data")
    release = output / "release"
    if as_packed:
        for name in OVERLAY:
            packed = release / name
            source_bytes = (ROOT / "scripts" / name).read_bytes()
            check(packed.is_file() and packed.read_bytes() == source_bytes,
                  f"Packed {name} differs from this checkout")
        record = json.loads((release / "build.json").read_text())
        check(record.get("dirty") is False, "Packed release is dirty")
        check(record.get("files") == inventory(release), "Packed inventory differs from build.json")
        _record, package = verify(release, architecture="linux-x86_64")
        with archive.open("rb") as stream:
            archive_hash = hashlib.file_digest(stream, "sha256").hexdigest()
        return release, package, archive_hash, len(record["files"])
    for name in OVERLAY:
        shutil.copy2(ROOT / "scripts" / name, release / name)
    record = json.loads((release / "build.json").read_text())
    record["files"] = inventory(release)
    check(record.get("dirty") is False, "Overlaid release is dirty")
    (release / "build.json").write_text(json.dumps(record, indent=2) + "\n")
    _record, package = verify(release, architecture="linux-x86_64")
    packed = output / "release.tar.gz"
    with tarfile.open(packed, "w:gz", compresslevel=1) as destination:
        destination.add(release, arcname="release")
    with packed.open("rb") as stream:
        archive_hash = hashlib.file_digest(stream, "sha256").hexdigest()
    return release, package, archive_hash, len(record["files"])


def write_tool(directory, name, content):
    path = directory / name
    path.write_text(content)
    path.chmod(0o700)
    return path


def account_env(account, tools, database, *, docker_host=None):
    env = dict(os.environ, PATH=str(tools) + os.pathsep + os.environ["PATH"], HOME=str(account),
               TEST_DB=str(database), OPENCODE_DISABLE_MODELS_FETCH="true",
               PYTHONDONTWRITEBYTECODE="1", TERM="xterm-256color")
    for name in ("DOCKER_CONTEXT", "DOCKER_TLS", "DOCKER_TLS_VERIFY", "DOCKER_CERT_PATH"):
        env.pop(name, None)
    if docker_host:
        env["DOCKER_HOST"] = docker_host
        env["POSITRONIC_MCP_DOCKER_BACKEND"] = "direct"
    else:
        env.pop("DOCKER_HOST", None)
        env.pop("POSITRONIC_MCP_DOCKER_BACKEND", None)
    return env


def install(release, account, home, projects, env, port, package, archive_hash, *, profile, docker_host=None):
    command = [sys.executable, str(ROOT / "scripts/positronic-native-install.py"),
               "--release", str(release), "--home", str(home), "--projects", str(projects),
               "--profile", profile, "--port", str(port),
               "--archive-sha256", archive_hash, "--inventory-sha256", package]
    if docker_host:
        command.extend(["--docker-host", docker_host, "--docker-engine", "engine-rehearsal-id"])
    run(command, env)
    settings = json.loads((account / ".config/positronic/native.json").read_text())
    check(settings.get("profile") == profile, f"Installed profile is {settings.get('profile')}")
    check("removed" not in settings and "activation" not in settings, "Fresh install stored removal metadata")
    check(not (account / ".local/share/positronic/native/deployment.lock").exists(),
          "Deferred install recorded an activation")
    return settings


def removed_record(account):
    return json.loads((account / ".config/positronic/native-removed.json").read_text())


def assert_removed_components(account, settings):
    root = account / ".local/share/positronic/native"
    check(not (account / ".local/bin/positronic").exists(), "Launcher remains")
    check(not (account / ".config/systemd/user" / UNIT).exists(), "Unit remains")
    check(not (account / ".config/positronic/native.json").exists(), "Active record remains")
    check(not (root / "deployment.lock").exists(), "Activation receipt remains")
    check(not (root / ".uninstall-pending").exists(), "Pending removal remains")
    check(not Path(settings["release"]).exists(), "Release directory remains")
    check(removed_record(account)["removed"] is True, "Removed record is missing")


def assert_linger(account):
    log = account / "linger-calls"
    if log.is_file():
        text = log.read_text()
        check("enable-linger" not in text and "disable-linger" not in text, text)


def rehearse_standalone(release, fixture, package, archive_hash):
    account = fixture / "standalone"
    account.mkdir(mode=0o700)
    home = account / ".positronic"
    home.mkdir(mode=0o700)
    projects = account / "Projects"
    (projects / "demo").mkdir(parents=True, mode=0o700)
    proof = projects / "demo" / "proof.txt"
    proof.write_text("project\n")
    proof.chmod(0o600)
    percival = account / ".percival" / "marker.txt"
    percival.parent.mkdir(mode=0o700)
    percival.write_text("shared\n")
    percival.chmod(0o600)
    database = home / "runtime/data/opencode/opencode-positronic-oci.db"
    tools = fixture / "tools"
    tools.mkdir(mode=0o700)
    write_tool(tools, "systemctl", SUPERVISOR)
    write_tool(tools, "loginctl", LOGINCTL)
    env = account_env(account, tools, database)
    check(Path(shutil.which("systemctl", path=env["PATH"])).resolve() == tools / "systemctl",
          "Rehearsal would call the host systemctl")
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]

    settings = install(release, account, home, projects, env, port, package, archive_hash, profile="standalone")
    check(not (account / "pid").exists(), "Deferred install started a service")
    plant_history(Path(settings["database"]))
    config_bytes = Path(settings["opencodeConfig"]).read_bytes()
    password = Path(settings["passwordFile"])
    password_bytes = password.read_bytes()
    print("Rehearsal: deferred installation recorded", flush=True)

    run([str(ROOT / "scripts/uninstall")], env)
    assert_removed_components(account, settings)
    assert_linger(account)
    check(history(Path(settings["database"])) == [("preserved-turn",)], "Deferred removal changed history")
    check(Path(settings["opencodeConfig"]).read_bytes() == config_bytes, "Deferred removal changed configuration")
    check(password.read_bytes() == password_bytes, "Deferred removal changed the credential")
    check(proof.read_text() == "project\n" and percival.read_text() == "shared\n",
          "Deferred removal changed a preserved resource")
    print("Rehearsal: deferred removal preserved history", flush=True)

    settings = install(release, account, home, projects, env, port, package, archive_hash, profile="standalone")
    check(history(Path(settings["database"])) == [("preserved-turn",)], "Reinstall lost history")
    check(Path(settings["opencodeConfig"]).read_bytes() == config_bytes, "Reinstall changed configuration")
    check(not (account / ".config/positronic/native-removed.json").exists(), "Reinstall left the removed record")
    print("Rehearsal: reinstall preserved history", flush=True)

    launcher = account / ".local/bin/positronic"
    original = launcher.read_bytes()
    launcher.write_bytes(original + b"# modified\n")
    run([str(ROOT / "scripts/uninstall")], env, fails="was modified")
    check(launcher.read_bytes() == original + b"# modified\n", "Modified launcher was removed")
    check((account / ".config/positronic/native.json").is_file(), "Modified-file refusal removed the record")
    check(not (account / ".local/share/positronic/native/.uninstall-pending").exists(),
          "Modified-file refusal wrote a pending removal")
    launcher.write_bytes(original)
    print("Rehearsal: modified file refused", flush=True)

    (account / "fail").write_text("reload")
    interrupted = run([str(ROOT / "scripts/uninstall")], env, fails="daemon-reload")
    pending = account / ".local/share/positronic/native/.uninstall-pending"
    check(pending.is_file() and "Removal may be partial" in interrupted.stderr, interrupted.stderr[-800:])
    check(history(Path(settings["database"])) == [("preserved-turn",)], "Interrupted removal changed history")
    print("Rehearsal: interruption left the pending record", flush=True)

    lock = account / ".local/share/positronic/native/.install.lock"
    ready = fixture / "lock-ready"
    release_flag = fixture / "lock-release"
    holder = subprocess.Popen([sys.executable, "-B", "-c", HOLDER, str(lock), str(ready), str(release_flag)])
    resume = None
    try:
        deadline = time.monotonic() + 5
        while not ready.exists():
            check(holder.poll() is None, "Lock holder exited before the uninstall")
            check(time.monotonic() < deadline, "Lock holder did not acquire the account lock")
            time.sleep(0.05)
        resume = subprocess.Popen([str(ROOT / "scripts/uninstall")], env=env, cwd=account,
                                  stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        time.sleep(1)
        check(resume.poll() is None, "Uninstall proceeded while another lifecycle operation held the lock")
        check(history(Path(settings["database"])) == [("preserved-turn",)], "Concurrent wait changed history")
        release_flag.write_text("go")
        _stdout, stderr = resume.communicate(timeout=180)
        check(resume.returncode == 0, stderr[-800:])
    finally:
        release_flag.write_text("go")
        if resume is not None and resume.poll() is None:
            resume.kill()
            resume.wait(timeout=10)
        holder.wait(timeout=10)
    check(not pending.exists(), "Resume left the pending record")
    assert_removed_components(account, settings)
    check(history(Path(settings["database"])) == [("preserved-turn",)], "Resume changed history")
    print("Rehearsal: concurrent resume finished the interrupted removal", flush=True)

    refused = subprocess.run([str(ROOT / "scripts/uninstall"), "--purge"], env=env, cwd=account,
                             stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=60)
    check(refused.returncode != 0 and "requires an interactive terminal" in refused.stderr, refused.stderr[-800:])
    check(history(Path(settings["database"])) == [("preserved-turn",)], "Missing terminal changed history")
    check(not pending.exists(), "Missing terminal wrote a pending removal")
    print("Rehearsal: missing terminal refused purge", flush=True)

    with terminal([str(ROOT / "scripts/uninstall"), "--purge"], env=env) as client:
        client.expect(b"Type PURGE to confirm: ")
        client.write("cancel\n")
        client.wait(seconds=60)
    check(history(Path(settings["database"])) == [("preserved-turn",)], "Cancellation changed history")
    check(password.read_bytes() == password_bytes and proof.read_text() == "project\n",
          "Cancellation changed a preserved file")
    check(not pending.exists(), "Cancellation wrote a pending removal")
    print("Rehearsal: cancellation left the installation", flush=True)

    outside = account / "outside.txt"
    outside.write_text("outside\n")
    outside.chmod(0o600)
    link = home / "escape"
    link.symlink_to(outside)
    with terminal([str(ROOT / "scripts/uninstall"), "--purge"], env=env) as client:
        client.expect(b"Type PURGE to confirm: ")
        client.write("PURGE\n")
        client.wait(seconds=60)
        transcript = bytes(client.output).decode()
    check("Unsafe link or redirect:" in transcript and str(link) in transcript, transcript[-1200:])
    check("Docker, Percival and shared MCP resources are preserved." in transcript, transcript[-1200:])
    check(not Path(settings["database"]).exists(), "Confirmed purge left the database")
    check(link.is_symlink() and outside.read_text() == "outside\n", "Unsafe path was removed")
    check(password.read_bytes() == password_bytes, "Confirmed purge changed the credential")
    check(proof.read_text() == "project\n" and percival.read_text() == "shared\n",
          "Confirmed purge changed a shared resource")
    check((account / ".config/positronic/native-removed.json").is_file(),
          "Partial purge deleted the removed record")
    print("Rehearsal: confirmed purge kept the unsafe path and shared resources", flush=True)


def rehearse_docker(release, fixture, package, archive_hash):
    account = fixture / "docker"
    account.mkdir(mode=0o700)
    home = account / ".positronic"
    home.mkdir(mode=0o700)
    projects = account / "Projects"
    (projects / "demo").mkdir(parents=True, mode=0o700)
    proof = projects / "demo" / "proof.txt"
    proof.write_text("project\n")
    proof.chmod(0o600)
    percival = account / ".percival" / "marker.txt"
    percival.parent.mkdir(mode=0o700)
    percival.write_text("shared\n")
    percival.chmod(0o600)
    shared = account / "shared-mcp" / "resource.txt"
    shared.parent.mkdir(mode=0o700)
    shared.write_text("mcp-shared\n")
    shared.chmod(0o600)
    database = home / "runtime/data/opencode/opencode-positronic-oci.db"
    tools = fixture / "docker-tools"
    tools.mkdir(mode=0o700)
    write_tool(tools, "systemctl", SUPERVISOR)
    write_tool(tools, "loginctl", LOGINCTL)
    write_tool(tools, "docker", DOCKER)
    socket_path = fixture / "engine.sock"
    listener = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    listener.bind(str(socket_path))
    listener.listen(1)
    endpoint = "unix://" + str(socket_path)
    env = account_env(account, tools, database, docker_host=endpoint)
    check(Path(shutil.which("docker", path=env["PATH"])).resolve() == tools / "docker",
          "Docker profile would call the host Docker CLI")
    try:
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            port = probe.getsockname()[1]
        settings = install(release, account, home, projects, env, port, package, archive_hash,
                           profile="docker", docker_host=endpoint)
        check(settings.get("engine") == "engine-rehearsal-id", "Docker profile did not pin the engine")
        check(settings.get("dockerHost") == endpoint, "Docker profile did not pin the socket")
        plant_history(Path(settings["database"]))
        calls = (tools / "docker-calls.log").read_text()
        check("info --format {{.ID}}" in calls and "info --format {{.OSType}}" in calls, calls)
        print("Rehearsal: docker profile pinned the engine", flush=True)

        run([str(ROOT / "scripts/uninstall")], env)
        check((tools / "docker-calls.log").read_text() == calls, "Default removal invoked Docker")
        check(history(Path(settings["database"])) == [("preserved-turn",)], "Docker removal changed history")
        check(stat.S_ISSOCK(socket_path.stat().st_mode), "Default removal changed the engine socket")
        check(percival.read_text() == "shared\n" and shared.read_text() == "mcp-shared\n",
              "Default removal changed a shared resource")
        check(proof.read_text() == "project\n", "Default removal changed the project")
        print("Rehearsal: docker removal preserved the engine", flush=True)

        settings = install(release, account, home, projects, env, port, package, archive_hash,
                           profile="docker", docker_host=endpoint)
        check(history(Path(settings["database"])) == [("preserved-turn",)], "Docker reinstall lost history")
        check(settings.get("engine") == "engine-rehearsal-id", "Docker reinstall changed the engine")
        calls = (tools / "docker-calls.log").read_text()
        print("Rehearsal: docker reinstall preserved history", flush=True)

        run([str(ROOT / "scripts/uninstall")], env)
        with terminal([str(ROOT / "scripts/uninstall"), "--purge"], env=env) as client:
            client.expect(b"Type PURGE to confirm: ")
            client.write("PURGE\n")
            client.wait(seconds=60)
            transcript = bytes(client.output).decode()
        check("Docker, Percival and shared MCP resources are preserved." in transcript, transcript[-1200:])
        check((tools / "docker-calls.log").read_text() == calls, "Purge invoked Docker")
        check(not Path(settings["database"]).exists(), "Docker purge left the database")
        check(stat.S_ISSOCK(socket_path.stat().st_mode), "Purge changed the engine socket")
        check(percival.read_text() == "shared\n" and shared.read_text() == "mcp-shared\n",
              "Purge changed a shared resource")
        check(proof.read_text() == "project\n", "Purge changed the project")
        check(Path(settings["passwordFile"]).is_file(), "Purge removed the credential")
        print("Rehearsal: docker purge preserved the engine and shared resources", flush=True)
    finally:
        listener.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--as-packed", action="store_true",
                        help="use a pack --require-complete archive without overlaying checkout scripts")
    args = parser.parse_args()
    os.umask(0o077)
    before_user = user_records()
    before_engine = engine_snapshot()
    release, package, archive_hash, count = prepare(
        args.archive.resolve(strict=True), args.output.resolve(), as_packed=args.as_packed)
    with tempfile.TemporaryDirectory(prefix="positronic-removal-rehearsal-") as temporary:
        fixture = Path(temporary)
        rehearse_standalone(release, fixture, package, archive_hash)
        rehearse_docker(release, fixture, package, archive_hash)
    check(user_records() == before_user, "The account's own installation record changed")
    after_engine = engine_snapshot()
    check(after_engine == before_engine, "Host Docker Engine resources changed during the rehearsal")
    print(json.dumps({
        "release": str(release),
        "files": count,
        "inventory": package,
        "archive": archive_hash,
        "hostEngine": "unchanged",
        "hostEngineQueries": len(before_engine),
    }, indent=2))


if __name__ == "__main__":
    try:
        main()
    except subprocess.TimeoutExpired as error:
        sys.exit(f"Removal rehearsal timed out: {error}")
