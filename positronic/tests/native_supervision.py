#!/usr/bin/env python3
"""Qualify the installed native commands under the real user systemd manager."""
import base64
import errno
import fcntl
import importlib.util
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import pty
import select
import shlex
import signal
import socket
import sqlite3
import ssl
import struct
import subprocess
import termios
import time
import threading
import urllib.error
import urllib.parse
import urllib.request
import uuid

spec = importlib.util.spec_from_file_location("placement_tui", Path(__file__).with_name("docker-placement-tui.py"))
placement_tui = importlib.util.module_from_spec(spec)
spec.loader.exec_module(placement_tui)


def qualify(account, unit, deployment, launcher, isolated_path=None):
    settings = json.loads(deployment.read_text())
    home = Path(settings["home"])
    lock = home / "runtime/serve.lock"
    name = "positronic-native-fixture-" + uuid.uuid4().hex + ".service"
    path = isolated_path or "/usr/bin"
    docker_env = f" DOCKER_HOST=unix://{account}/absent-docker.sock" if isolated_path else ""
    properties = [f"Environment=HOME={account} PATH={path} OPENCODE_DISABLE_MODELS_FETCH=true{docker_env}",
                  "UnsetEnvironment=DISPLAY WAYLAND_DISPLAY XAUTHORITY SSH_AUTH_SOCK"]
    for line in unit.read_text().splitlines():
        if line.startswith(("ExecStartPost=", "Restart=", "RestartSec=", "RestartPreventExitStatus=",
                            "TimeoutStartSec=", "TimeoutStopSec=", "KillMode=", "MemoryMax=", "MemorySwapMax=",
                            "StartLimitIntervalSec=", "StartLimitBurst=", "UMask=", "Type=")):
            properties.append(line)
        if line.startswith("ExecStart="):
            start = shlex.split(line.split("=", 1)[1])
    options = [arg for prop in properties for arg in ("--property", prop)]
    ctl = ["systemctl", "--user"]

    def run(*command, **kwargs):
        return subprocess.run(command, capture_output=True, text=True, timeout=90, **kwargs)

    def systemd(*args, check=True):
        return run(*ctl, *args, name, check=check).stdout.strip()

    def start_unit(check=True):
        return run("systemd-run", "--user", "--unit", name, "--quiet", *options, *start, check=check)

    def health():
        return run(*start[:-1], "health")

    def wait_for(predicate, timeout=25):
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            if value := predicate():
                return value
            time.sleep(.2)
        raise AssertionError("timed out waiting for fixture state")

    def running(previous=None):
        result = health()
        if result.returncode:
            return
        pid = json.loads(result.stdout)["pid"]
        if pid == previous or systemd("show", "-p", "MainPID", "--value") != str(pid):
            return
        if systemd("is-active", check=False) != "active":
            return
        return pid

    secret = account / "provider-fixture-secret"
    secret.write_text("native-stage3-fixture-key")
    arrived = []
    release_provider = threading.Event()

    class Provider(BaseHTTPRequestHandler):
        def do_POST(self):
            arrived.append((self.path, self.headers.get("Authorization") == "Bearer native-stage3-fixture-key"))
            # Keep the operation uncertain until systemd kills the authority.
            release_provider.wait(45)

        def log_message(self, *_args):
            pass

    provider = ThreadingHTTPServer(("127.0.0.1", 0), Provider)
    fixture_config = account / "provider-config.json"
    fixture_config.write_text(json.dumps({
        "model": "native-fixture/fixture-mini",
        "enabled_providers": ["native-fixture"],
        "provider": {"native-fixture": {
            "npm": "@ai-sdk/openai-compatible",
            "name": "Native fixture",
            "api": f"http://127.0.0.1:{provider.server_port}/v1",
            "options": {"baseURL": f"http://127.0.0.1:{provider.server_port}/v1", "apiKey": "{file:" + str(secret) + "}"},
            "models": {"fixture-mini": {"id": "fixture-mini", "name": "Fixture Mini", "temperature": True,
                           "tool_call": True, "reasoning": False, "limit": {"context": 32000, "output": 4096}}},
        }},
    }))
    settings["opencodeConfig"] = str(fixture_config)
    deployment.write_text(json.dumps(settings))
    threading.Thread(target=provider.serve_forever, daemon=True).start()
    port = settings["port"]
    base = f"https://127.0.0.1:{port}"
    context = ssl.create_default_context(cafile=settings["placement"]["tls-server"])
    password = Path(settings["passwordFile"]).read_text().strip()
    query = "?directory=" + urllib.parse.quote(str(home), safe="")

    def api(path, body=None):
        headers = {"Authorization": "Basic " + base64.b64encode(f"opencode:{password}".encode()).decode(),
                   "Content-Type": "application/json"}
        request = urllib.request.Request(base + path, headers=headers,
                                         data=json.dumps(body).encode() if body is not None else None)
        with urllib.request.urlopen(request, context=context, timeout=10) as response:
            return None if response.status == 204 else json.load(response)

    def reject(action, diagnostic):
        result = run(*start[:-1], action)
        assert result.returncode == 78 and diagnostic in result.stderr, result

    def snapshot():
        with sqlite3.connect(Path(settings["database"]).as_uri() + "?mode=ro", uri=True) as db:
            return tuple(db.execute(f"SELECT * FROM {table} ORDER BY id").fetchall()
                         for table in ("session_input", "session_message", "message", "part"))

    try:
        reject("attach", "connection refused")
        with socket.socket() as occupied:
            occupied.bind(("127.0.0.1", port))
            occupied.listen()
            reject("health", "health timed out")
            start_unit(check=False)
            wait_for(lambda: systemd("show", "-p", "ExecMainStatus", "--value") == "78")
            assert systemd("show", "-p", "NRestarts", "--value") == "0"
        systemd("reset-failed")
        launch = start_unit(check=False)
        assert launch.returncode == 0, launch.stderr
        pid = wait_for(running)
        reject("serve", "HOME already owned")
        cgroup = systemd("show", "-p", "ControlGroup", "--value")
        assert f"0::{cgroup}" in Path(f"/proc/{pid}/cgroup").read_text().splitlines()
        root = Path("/sys/fs/cgroup" + cgroup)
        assert (root / "memory.max").read_text().strip() == str(5 * 1024**3)
        assert (root / "memory.swap.max").read_text().strip() == "0"
        environment = dict(item.split(b"=", 1) for item in Path(f"/proc/{pid}/environ").read_bytes().split(b"\0") if item)
        assert Path(f"/proc/{pid}").stat().st_uid == os.getuid()
        assert not {b"DISPLAY", b"WAYLAND_DISPLAY", b"SSH_AUTH_SOCK", b"POSITRONIC_PLACEMENT_PRIVATE_KEY_FILE"}.intersection(environment)

        # Give health the wrong password/version without editing the running config.
        probe = deployment.with_name("health-probe.json")
        wrong_password = deployment.with_name("health-probe-password")
        wrong_password.write_text("fixture-wrong-password")
        unrelated_cert = account / "unrelated.pem"
        run("openssl", "req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:P-256",
            "-noenc", "-days", "1", "-subj", "/CN=Unrelated fixture", "-keyout", account / "unrelated-key.pem",
            "-out", unrelated_cert, check=True)
        for changed, diagnostic in (({"placement": dict(settings["placement"], **{"tls-server": str(unrelated_cert)})},
                                     "TLS verification failed"),
                                    ({"passwordFile": str(wrong_password)}, "authentication rejected"),
                                    ({"version": "wrong-fixture-version"}, "version differs")):
            probe.write_text(json.dumps(dict(settings, **changed)))
            result = run(*start[:-2], probe, "health")
            assert result.returncode == 78 and diagnostic in result.stderr, result

        projects = Path(settings["projects"]) / "Projects"
        env = dict(os.environ, HOME=str(account), TERM="xterm-256color", OPENCODE_DISABLE_MODELS_FETCH="true")
        if isolated_path:
            env.update(PATH=isolated_path, DOCKER_HOST="unix://" + str(account / "absent-docker.sock"))
            observed = run(launcher, "mcp-readiness", env=env, check=True)
            assert json.loads(observed.stdout) == {"status": "not-configured"}
        for key in ("native-alpha", "native-beta"):
            run(launcher, "projects", "create", key, "--skip-bootstrap", "--git-commit", "--git-author-name", "Fixture", "--git-author-email", "fixture@example.invalid", env=env, check=True)
            assert (projects / key).is_dir()
        session = api("/session" + query, {"title": "Native placement fixture"})["id"]
        control = api("/session" + query, {"title": "Native control fixture"})["id"]
        project = f"/experimental/positronic/sessions/{session}/project"
        try:
            api(project + query, {"requestID": uuid.uuid4().hex, "expectedRevision": 0,
                                 "selection": {"kind": "project", "keyOrName": "native-beta"}})
        except urllib.error.HTTPError as error:
            assert error.code == 403, error.code
        else:
            raise AssertionError("Basic auth alone authorized project placement")

        master, slave = pty.openpty()
        rows, columns = 40, 140
        fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack("HHHH", rows, columns, 0, 0))
        tui = subprocess.Popen([launcher, "--session", session], stdin=slave, stdout=slave, stderr=slave, env=env)
        os.close(slave)
        screen = placement_tui.Screen(rows, columns)

        def pump(seconds):
            deadline = time.monotonic() + seconds
            while time.monotonic() < deadline:
                if select.select([master], [], [], .1)[0]:
                    try:
                        chunk = os.read(master, 65536)
                    except OSError as error:
                        if error.errno == errno.EIO:
                            break
                        raise
                    if not chunk:
                        break
                    screen.write(chunk)
            assert tui.poll() is None, screen.frame()

        def submit(command):
            os.write(master, command.encode())
            pump(1)
            os.write(master, b"\r")
            pump(3)

        def placed(key):
            return api("/session/" + session)["directory"] == str(projects / key)

        try:
            pump(5)
            submit("/projects-navigator")
            assert "Projects Navigator" in screen.frame(), screen.frame()
            os.write(master, b"/")
            pump(.5)
            os.write(master, b"native-alpha")
            pump(1)
            os.write(master, b"\r")
            pump(4)
            assert placed("native-alpha"), api(project + query)
            assert Path(f"/proc/{tui.pid}/cgroup").read_text() != Path(f"/proc/{pid}/cgroup").read_text()
            peak = next(line for line in Path(f"/proc/{tui.pid}/status").read_text().splitlines() if line.startswith("VmHWM:"))
            assert int(peak.split()[1]) < 1024**2, peak
            print("TUI", peak, flush=True)
            os.write(master, b"q")
            pump(2)
            submit("/project-open native-beta")
            if not placed("native-beta"):
                os.write(master, b"\r")
                pump(4)
            assert placed("native-beta"), api(project + query)
            assert api("/session/" + control)["directory"] == str(home)
        finally:
            tui.terminate()
            tui.wait(timeout=10)
            os.close(master)
        print("PASS signed Navigator Enter and /project-open, Basic-only denial, session isolation", flush=True)

        api(f"/api/session/{control}/prompt" + query,
            {"id": "msg_native_pending", "prompt": {"text": "Fixture pending input"}, "resume": False})
        uncertain_query = "?directory=" + urllib.parse.quote(str(projects / "native-alpha"), safe="")
        uncertain = api("/session" + uncertain_query, {"title": "Native provider crash fixture"})["id"]
        api(f"/session/{uncertain}/prompt_async" + uncertain_query, {
            "model": {"providerID": "native-fixture", "modelID": "fixture-mini"},
            "parts": [{"type": "text", "text": "Fixture in-flight input"}],
        })
        wait_for(lambda: arrived)
        assert arrived == [("/v1/chat/completions", True)], arrived
        before = snapshot()
        assert len(before[0]) == 1 and before[0][0][5] is None
        assert before[2] and before[3]
        os.kill(pid, signal.SIGKILL)
        wait_for(lambda: running(pid))
        assert systemd("show", "-p", "NRestarts", "--value") == "1"
        assert snapshot() == before and placed("native-beta")
        assert arrived == [("/v1/chat/completions", True)]
        systemd("stop")
        assert not lock.exists()
        assert systemd("is-active", check=False) == "inactive"
        reject("attach", "connection refused")
        assert snapshot() == before
        print("PASS systemd UID, cgroup limits, port/HOME conflicts, health diagnostics, crash restart and graceful stop", flush=True)
    finally:
        systemd("stop", check=False)
        systemd("reset-failed", check=False)
        release_provider.set()
        provider.shutdown()
        provider.server_close()
