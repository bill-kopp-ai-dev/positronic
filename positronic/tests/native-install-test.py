#!/usr/bin/env python3
"""Exercise installation transactions with the real release and a disposable supervisor."""
import argparse
import base64
import fcntl
import json
import os
from pathlib import Path
import pty
import re
import select
import shutil
import socket
import sqlite3
import ssl
import struct
import subprocess
import sys
import tempfile
import termios
import time
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT / "scripts"))
from positronic_native_package import inventory

UNIT = "positronic-broker-native.service"
SUPERVISOR = """#!/usr/bin/python3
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
        print((account / "pid").read_text() if (account / "pid").exists() else "0")
    else:
        print("disabled")
elif command == "daemon-reload":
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
else:
    raise RuntimeError("Unexpected boot-policy mutation")
"""


def loaded_library(pid, name, symbol):
    mappings = Path(f"/proc/{pid}/maps").read_text()
    paths = set()
    for line in mappings.splitlines():
        fields = line.split(maxsplit=5)
        if len(fields) != 6:
            continue
        path = fields[5]
        if ("/.bun-" in path and path.endswith(".so")) or path.endswith("/opencode"):
            paths.add(Path(path))
    needle = name.encode()
    return name in mappings or any(symbol in (data := path.read_bytes()) or needle in data for path in paths)


def test(release, fixture, supervision=False, without_docker=False):
    os.umask(0o077)
    account = fixture / "account"
    account.mkdir()
    home = account / ".positronic"
    home.mkdir()
    tools = fixture / "tools"
    tools.mkdir()
    for name, content in (("systemctl", SUPERVISOR), ("loginctl", "#!/bin/sh\necho yes\n")):
        (tools / name).write_text(content)
        (tools / name).chmod(0o700)
    database = home / "runtime/data/opencode/opencode-positronic-oci.db"
    env = dict(PATH=str(tools) + ":" + os.environ["PATH"], HOME=str(account), TEST_DB=str(database),
               OPENCODE_DISABLE_MODELS_FETCH="true", PYTHONDONTWRITEBYTECODE="1", TERM="xterm-256color")
    if without_docker:
        for name in ("python3", "git", "rg", "openssl", "sh", "bash", "uname", "dirname"):
            (tools / name).symlink_to(shutil.which(name))
        env.update(PATH=str(tools), DOCKER_HOST="unix://" + str(fixture / "absent-docker.sock"))
        assert shutil.which("docker", path=env["PATH"]) is None
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    launcher = account / ".local/bin/positronic"
    deployment = account / ".config/positronic/native.json"
    unit = account / ".config/systemd/user" / UNIT
    config = home / "runtime/config/opencode/opencode.jsonc"

    def diagnostics(result):
        paths = re.findall(r"Private diagnostic log: (.+)\. It remains", result.stderr)
        assert len(paths) == 1, result.stderr
        path = Path(paths[0])
        assert path.parent.parent == account
        assert path.parent.stat().st_mode & 0o777 == 0o700
        assert path.stat().st_mode & 0o777 == 0o600
        logged = path.read_text()
        assert "fixture-private-subprocess-output" not in result.stderr + logged
        return logged

    def invoke(source, *options, fails=None, stage=None):
        result = subprocess.run([sys.executable, ROOT / "scripts/positronic-native-install.py",
                                 "--release", source, "--home", home, "--profile", "standalone", "--port", str(port),
                                 *options], env=env, cwd=account, capture_output=True, text=True, timeout=120)
        logged = diagnostics(result)
        if stage:
            assert stage in logged, logged
        if fails:
            assert result.returncode == 1 and fails in result.stderr, (result.returncode, result.stderr)
            return None
        assert result.returncode == 0, result.stderr
        assert "[Summary] OK Version " in logged
        return json.loads(result.stdout)

    def stop():
        subprocess.run([tools / "systemctl", "--user", "stop"], env=env, check=True)

    # The clean seed refuses a redirected skill directory.
    victim = fixture / "victim"
    victim.mkdir()
    skills = home / "global-skills"
    skills.symlink_to(victim, target_is_directory=True)
    invoke(release, fails="positronic-seed")
    assert not list(victim.iterdir()) and not deployment.exists()
    skills.unlink()

    project = fixture / "project"
    project.mkdir()
    subprocess.run(["git", "init", "-q", project], env=env, check=True)
    (project / "proof.txt").write_text("native-search-fixture\n")
    try:
        first = invoke(release, "--start", "--journal-okf")
        assert config.exists() and (home / "identity/SOUL.md").is_file()
        assert (skills / "mcp-docker-workflow/SKILL.md").is_file()
        assert subprocess.check_output([launcher, "db", "path"], env=env, text=True).strip() == str(database)
        settings = json.loads(deployment.read_text())
        password = Path(settings["passwordFile"]).read_text().strip()
        cert = settings.get("placement", {}).get("tls-server")
        tls = ssl.create_default_context(cafile=cert) if cert else None
        url = f"{'https' if cert else 'http'}://127.0.0.1:{port}"
        # Native content search and OpenTUI, with no provider traffic.
        headers = {"Authorization": "Basic " + base64.b64encode(("opencode:" + password).encode()).decode(),
                   "x-opencode-directory": str(project)}
        request = urllib.request.Request(f"{url}/find?pattern=native-search-fixture", headers=headers)
        with urllib.request.urlopen(request, timeout=15, context=tls) as response:
            assert any(item["path"]["text"] == "proof.txt" for item in json.load(response))
        request = urllib.request.Request(f"{url}/find/file?query=proof&type=file", headers=headers)
        deadline = time.monotonic() + 10
        while True:
            with urllib.request.urlopen(request, timeout=15, context=tls) as response:
                paths = json.load(response)
                if any(Path(path).name == "proof.txt" for path in paths):
                    break
            assert time.monotonic() < deadline, paths
            time.sleep(.2)
        server_pid = (account / "pid").read_text()
        assert loaded_library(server_pid, "libfff_c.so", b"fff_create_instance")
        master, slave = pty.openpty()
        fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack("HHHH", 30, 120, 0, 0))
        tui = subprocess.Popen([launcher], stdin=slave, stdout=slave, stderr=slave, env=env, cwd=account)
        os.close(slave)
        try:
            transcript = bytearray()
            deadline = time.monotonic() + 30
            while b"Ask anything" not in transcript and time.monotonic() < deadline and tui.poll() is None:
                if select.select([master], [], [], .25)[0]:
                    transcript.extend(os.read(master, 65536))
            assert b"Ask anything" in transcript, transcript[-1000:]
            assert loaded_library(tui.pid, "libopentui.so", b"createOptimizedBuffer")
        finally:
            tui.terminate()
            tui.wait(timeout=10)
            os.close(master)
    finally:
        stop()

    if supervision:
        from native_supervision import qualify
        qualify(account, unit, deployment, launcher, env["PATH"] if without_docker else None)
        return

    skill = skills / "mcp-docker-workflow/SKILL.md"
    skill.write_text("operator customization\n")
    dropin = unit.with_name(UNIT + ".d") / "local.conf"
    dropin.parent.mkdir()
    dropin.write_text("[Service]\nNice=5\n")
    previous = {file: file.read_bytes() for file in (launcher, deployment, unit, dropin, config, skill)}
    changed = fixture / "changed"
    shutil.copytree(release, changed)
    with (changed / "opencode.jsonc").open("a") as target:
        target.write("\n// Different packaged config, same executable.\n")
    invoke(changed, fails="release inventory")
    record = json.loads((changed / "build.json").read_text())
    record["files"] = inventory(changed)
    (changed / "build.json").write_text(json.dumps(record))

    try:
        for fault in ("reload", "start"):
            (account / "fail").write_text(fault)
            invoke(changed, "--start", fails="daemon-reload" if fault == "reload" else "start failed",
                   stage="[Recovery] OK Recovery completed")
            assert all(path.read_bytes() == content for path, content in previous.items())
            with sqlite3.connect(database) as db:
                assert not db.execute("SELECT 1 FROM sqlite_schema WHERE name='failed_candidate_change'").fetchone()
        second = invoke(changed, "--start")
    finally:
        stop()
    retry = invoke(changed)
    assert second["package"] != first["package"] and second["sha256"] == first["sha256"]
    assert retry["package"] == second["package"] and retry["backup"] != second["backup"]
    assert Path(second["backup"], "database.sqlite").is_file()
    assert dropin.read_bytes() == previous[dropin] and skill.read_bytes() == previous[skill]
    assert Path(settings["passwordFile"]).read_text().strip() == password
    assert json.loads(deployment.read_text())["environment"]["POSITRONIC_JOURNAL_OKF"] == "1"
    assert not (account / "pid").exists()

    def uninstall(fails=None, *, pending=False):
        result = subprocess.run([ROOT / "scripts/uninstall"], env=env, cwd=account,
                                capture_output=True, text=True, timeout=30)
        logged = diagnostics(result)
        if pending:
            assert "Removal may be partial" in logged and ".uninstall-pending" in logged
        if fails:
            assert result.returncode != 0 and fails in result.stderr, result.stderr
        else:
            assert result.returncode == 0, result.stderr

    uninstall(fails="drop-ins")
    dropin.unlink()
    current_launcher = launcher.read_bytes()
    launcher.write_bytes(current_launcher + b"# modified\n")
    uninstall(fails="was modified")
    launcher.write_bytes(current_launcher)
    preserved = {path: path.read_bytes() for path in (database, config, skill, Path(settings["passwordFile"]))}
    (account / "fail").write_text("reload")
    uninstall(fails="daemon-reload", pending=True)
    invoke(changed, fails="Previous uninstall interrupted")
    uninstall()
    uninstall()
    assert all(not path.exists() for path in (launcher, deployment, unit))
    assert not Path(second["release"]).exists() and Path(first["release"]).exists()
    assert all(path.read_bytes() == content for path, content in preserved.items())
    invoke(changed)
    assert all(path.exists() for path in (launcher, deployment, unit))
    database.rename(database.with_suffix(".saved"))
    invoke(changed, fails="existing database is missing")
    assert not database.exists()
    print("PASS clean seed, native TUI/search, upgrade, rollback, uninstall, resume, reinstall, missing DB refusal")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--release", type=Path, required=True)
    parser.add_argument("--supervision", action="store_true", help="exercise the fixture under real user systemd")
    parser.add_argument("--without-docker", action="store_true", help="use a PATH without Docker and an absent Engine endpoint")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="positronic-native-install-test-") as temporary:
        test(args.release.resolve(strict=True), Path(temporary), args.supervision, args.without_docker)
