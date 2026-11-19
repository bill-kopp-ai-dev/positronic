#!/usr/bin/env python3
"""Exercise native TUI chat and a provider switch against a disposable fake LLM.

The fixture deliberately uses the installed release only as an artifact under
test.  Its authority, HOME, project and provider endpoint are all temporary.
"""
import argparse
import fcntl
import hashlib
import http.server
import importlib.util
import json
import os
from pathlib import Path
import pty
import select
import shutil
import signal
import socket
import sqlite3
import struct
import subprocess
import sys
import tempfile
import termios
import threading
import time

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "positronic/scripts"))
sys.dont_write_bytecode = True
PROMPT = "fixture prompt: create an isolated native TUI session"
SWITCH_PROMPT = "fixture prompt: verify the provider after reopening the session"
RESPONSE = "fixture-response-9b6c8d65: visible only from the controlled endpoint"


class Llm(http.server.BaseHTTPRequestHandler):
    calls = []

    def log_message(self, *_):
        pass

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length", "0")))
        Llm.calls.append({"path": self.path, "body": json.loads(body), "headers": dict(self.headers)})
        if self.path not in ["/alpha/v1/chat/completions", "/beta/v1/chat/completions"]:
            self.send_error(404)
            return
        events = [
            {"id": "chatcmpl-fixture", "object": "chat.completion.chunk", "choices": [{"delta": {"role": "assistant"}}]},
            {"id": "chatcmpl-fixture", "object": "chat.completion.chunk", "choices": [{"delta": {"content": RESPONSE[:29]}}]},
            {"id": "chatcmpl-fixture", "object": "chat.completion.chunk", "choices": [{"delta": {"content": RESPONSE[29:]}, "finish_reason": "stop"}]},
        ]
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        for event in events:
            self.wfile.write(f"data: {json.dumps(event)}\n\n".encode())
            self.wfile.flush()
        self.wfile.write(b"data: [DONE]\n\n")
        self.wfile.flush()


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def read_pty(master, transcript, deadline, marker=None):
    while time.monotonic() < deadline:
        if marker and marker.encode() in transcript:
            return True
        if select.select([master], [], [], .1)[0]:
            try:
                transcript.extend(os.read(master, 65536))
            except OSError:
                return False
    return bool(marker and marker.encode() in transcript)


def stop_tui(child, master):
    if child.poll() is None:
        child.terminate()
        child.wait(timeout=10)
    os.close(master)


def model_config(name, model_id, base_url):
    return {"name": name, "id": name.lower(), "env": [f"FIXTURE_{name.upper()}_KEY"], "npm": "@ai-sdk/openai-compatible",
      "models": {model_id: {"id": model_id, "name": f"{name} Model", "attachment": False,
        "reasoning": False, "temperature": False, "tool_call": True, "release_date": "2025-01-01",
        "limit": {"context": 100000, "output": 10000}, "cost": {"input": 0, "output": 0}, "options": {}}},
      "options": {"baseURL": base_url}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--release", type=Path, required=True)
    args = parser.parse_args()
    release = args.release.resolve(strict=True)
    root = Path(tempfile.mkdtemp(prefix="positronic-native-tui-chat-"))
    print(f"Fixture evidence: {root}", file=sys.stderr, flush=True)
    home, project = root / "home", root / "project"
    home.mkdir(mode=0o700)
    project.mkdir()
    port, proxy_port, llm_port = free_port(), free_port(), free_port()
    password = os.urandom(24).hex()
    (root / "password").write_text(password)
    (root / "password").chmod(0o600)
    config_file = root / "opencode.json"
    config_file.write_text(json.dumps({
        "formatter": False, "lsp": False, "model": "alpha/alpha-model",
        "provider": {
          "alpha": model_config("Alpha", "alpha-model", f"http://127.0.0.1:{llm_port}/alpha/v1"),
          "beta": model_config("Beta", "beta-model", f"http://127.0.0.1:{llm_port}/beta/v1"),
        }
    }))
    # The authority uses its isolated XDG config for the Location catalog.
    config_directory = home / "runtime/config/opencode"
    config_directory.mkdir(parents=True)
    (config_directory / "opencode.json").write_text(config_file.read_text())
    binary = release / "opencode"
    config = root / "native.json"
    config.write_text(json.dumps({"profile": "standalone", "home": str(home), "projects": str(root),
      "binary": str(binary), "release": str(release), "sha256": hashlib.sha256(binary.read_bytes()).hexdigest(),
      "passwordFile": str(root / "password"), "opencodeConfig": str(config_file), "cli": str(binary),
      "port": port, "version": json.loads((release / "build.json").read_text()).get("version", "0.1.0")
    }))
    config.chmod(0o600)
    tui_config = root / "tui-native.json"
    tui_config.write_text(json.dumps({**json.loads(config.read_text()), "port": proxy_port}))
    tui_config.chmod(0o600)
    build = json.loads((release / "build.json").read_text())
    if "version" not in build:
        installed = json.loads(Path("/home/bill/.config/positronic/native.json").read_text())
        config_data = json.loads(config.read_text())
        config_data["version"] = installed["version"]
        config.write_text(json.dumps(config_data))
        config.chmod(0o600)
    spec = importlib.util.spec_from_file_location("installer", ROOT / "positronic/scripts/positronic-native-install.py")
    installer = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(installer)
    launcher = root / "positronic"
    launcher.write_text(installer.render_launcher(f"{sys.executable} {release / 'positronic-serve-native.py'} {tui_config}"))
    launcher.chmod(0o700)
    environment = {key: os.environ[key] for key in ["PATH", "LANG"] if key in os.environ}
    environment.update(HOME=str(root), POSITRONIC_HOME=str(home), POSITRONIC_PROJECTS=str(root),
      OPENCODE_CONFIG=str(config_file), OPENCODE_DISABLE_MODELS_FETCH="true", OPENCODE_DISABLE_AUTOUPDATE="true",
      TERM="xterm-256color", EXPERIMENTAL_POSITRONIC="true",
      FIXTURE_ALPHA_KEY="test-alpha-key", FIXTURE_BETA_KEY="test-beta-key")
    server = http.server.ThreadingHTTPServer(("127.0.0.1", llm_port), Llm)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    api_calls = []

    class Proxy(http.server.BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def forward(self):
            import http.client
            body = self.rfile.read(int(self.headers.get("Content-Length", "0")))
            api_calls.append({"method": self.command, "path": self.path,
                              "body": json.loads(body) if body else None})
            connection = http.client.HTTPConnection("127.0.0.1", port, timeout=30)
            connection.request(self.command, self.path, body=body,
                               headers={key: value for key, value in self.headers.items()
                                        if key.lower() not in ["host", "connection"]})
            response = connection.getresponse()
            self.send_response(response.status)
            for key, value in response.getheaders():
                if key.lower() not in ["transfer-encoding", "connection"]:
                    self.send_header(key, value)
            self.end_headers()
            try:
                self.wfile.write(response.read())
            except ConnectionResetError:
                pass
            connection.close()

        do_GET = forward
        do_POST = forward

    proxy = http.server.ThreadingHTTPServer(("127.0.0.1", proxy_port), Proxy)
    threading.Thread(target=proxy.serve_forever, daemon=True).start()
    authority_log = (root / "authority.log").open("w")
    authority = subprocess.Popen([sys.executable, str(release / "positronic-serve-native.py"), str(config), "serve"],
      cwd=project, env=environment, stdout=authority_log, stderr=subprocess.STDOUT)
    child = None
    master = None
    transcript = bytearray()
    try:
        deadline = time.monotonic() + 40
        while time.monotonic() < deadline:
            if authority.poll() is not None:
                raise AssertionError(f"authority exited {authority.returncode}")
            try:
                import urllib.request
                request = urllib.request.Request(f"http://127.0.0.1:{port}/global/health", headers={"Authorization": "Basic " + __import__("base64").b64encode(f"opencode:{password}".encode()).decode()})
                with urllib.request.urlopen(request, timeout=1) as response:
                    if response.status == 200:
                        break
            except OSError:
                time.sleep(.2)
        else:
            raise AssertionError("authority did not become healthy")
        import urllib.parse
        catalog_query = urllib.parse.urlencode({"location[directory]": str(home)})
        deadline = time.monotonic() + 30
        while time.monotonic() < deadline:
            request = urllib.request.Request(f"http://127.0.0.1:{port}/api/model?{catalog_query}", headers={"Authorization": "Basic " + __import__("base64").b64encode(f"opencode:{password}".encode()).decode()})
            with urllib.request.urlopen(request, timeout=10) as response:
                available = {item["providerID"] for item in json.load(response)["data"]}
            if {"alpha", "beta"}.issubset(available):
                break
            time.sleep(.2)
        else:
            raise AssertionError("fixture models did not become available")
        print("authority healthy; starting default launcher PTY", file=sys.stderr, flush=True)
        master, slave = pty.openpty()
        fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack("HHHH", 32, 120, 0, 0))
        child = subprocess.Popen([str(launcher)], cwd=project, env=environment, stdin=slave, stdout=slave, stderr=slave)
        os.close(slave)
        if not read_pty(master, transcript, time.monotonic() + 45, "Ask anything"):
            raise AssertionError(f"TUI did not render: {transcript[-2000:]!r}")
        if not read_pty(master, transcript, time.monotonic() + 30, "Alpha"):
            raise AssertionError(f"Alpha model did not become available: {transcript[-2000:]!r}")
        print("TUI rendered; submitting fixture prompt", file=sys.stderr, flush=True)
        os.write(master, PROMPT.encode())
        read_pty(master, transcript, time.monotonic() + .5)
        os.write(master, b"\r")
        deadline = time.monotonic() + 4
        while time.monotonic() < deadline and not any(call["method"] == "POST" and call["path"].split("?", 1)[0].endswith("/prompt") for call in api_calls):
            read_pty(master, transcript, time.monotonic() + .25)
            if child.poll() is not None:
                raise AssertionError(f"TUI exited {child.returncode}: {transcript[-2000:]!r}")
        database = home / "runtime/data/opencode/opencode-positronic-oci.db"
        with sqlite3.connect(database) as connection:
            session = connection.execute("select id, model from session order by time_created desc limit 1").fetchone()
        if not session:
            raise AssertionError("TUI did not create a session")
        import urllib.parse
        query = urllib.parse.urlencode({"location[directory]": str(home)})
        observations = {}
        for path in ["/api/location", "/api/model", "/api/integration"]:
            request = urllib.request.Request(f"http://127.0.0.1:{port}{path}?{query}", headers={"Authorization": "Basic " + __import__("base64").b64encode(f"opencode:{password}".encode()).decode()})
            with urllib.request.urlopen(request, timeout=10) as response:
                observations[path] = json.load(response)
        for path in ["/api/model", "/api/integration"]:
            observations[path]["data"] = [item for item in observations[path]["data"]
                if item.get("providerID", item.get("id")) in ["alpha", "beta"]]
        (root / "catalog-observation.json").write_text(json.dumps(observations, indent=2) + "\n")
        print("session open; switching provider through the model dialog", file=sys.stderr, flush=True)
        os.write(master, b"\x18m")
        read_pty(master, transcript, time.monotonic() + 2)
        os.write(master, b"Beta")
        read_pty(master, transcript, time.monotonic() + .2)
        os.write(master, b"\r")
        deadline = time.monotonic() + 2
        while time.monotonic() < deadline and not any(call["path"].split("?", 1)[0].endswith("/model") for call in api_calls):
            read_pty(master, transcript, time.monotonic() + .25)
        deadline = time.monotonic() + 10
        while time.monotonic() < deadline:
            request = urllib.request.Request(f"http://127.0.0.1:{port}/api/session/{session[0]}", headers={"Authorization": "Basic " + __import__("base64").b64encode(f"opencode:{password}".encode()).decode()})
            with urllib.request.urlopen(request, timeout=10) as response:
                switched = json.load(response)["data"].get("model")
            if switched and switched.get("providerID") == "beta" and switched.get("id") == "beta-model":
                break
            read_pty(master, transcript, time.monotonic() + .2)
        else:
            raise AssertionError(f"Beta switch was not persisted: {switched}")
        stop_tui(child, master)
        child, master = None, None
        print("reopening the same session", file=sys.stderr, flush=True)
        master, slave = pty.openpty()
        fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack("HHHH", 32, 120, 0, 0))
        child = subprocess.Popen([str(launcher), "--session", session[0]], cwd=project, env=environment,
                                 stdin=slave, stdout=slave, stderr=slave)
        os.close(slave)
        reopened = bytearray()
        read_pty(master, reopened, time.monotonic() + 6)
        before_second_prompt = bytes(reopened)
        request = urllib.request.Request(f"http://127.0.0.1:{port}/api/session/{session[0]}", headers={"Authorization": "Basic " + __import__("base64").b64encode(f"opencode:{password}".encode()).decode()})
        with urllib.request.urlopen(request, timeout=10) as response:
            reopened_projection = json.load(response)["data"]
        if b"beta-model" not in before_second_prompt:
            raise AssertionError("reopened prompt did not show beta-model before the second input")
        if reopened_projection.get("model") != {"providerID": "beta", "id": "beta-model", "variant": "default"}:
            raise AssertionError(f"unexpected reopened session model: {reopened_projection.get('model')}")
        if reopened_projection.get("location") != {"directory": str(home)}:
            raise AssertionError(f"unexpected reopened session Location: {reopened_projection.get('location')}")
        os.write(master, b"\x18m")
        selector = bytearray()
        read_pty(master, selector, time.monotonic() + 2)
        switch_count = sum(call["method"] == "POST" and call["path"].split("?", 1)[0].endswith("/model") for call in api_calls)
        os.write(master, b"\r")
        deadline = time.monotonic() + 3
        while time.monotonic() < deadline and sum(call["method"] == "POST" and call["path"].split("?", 1)[0].endswith("/model") for call in api_calls) == switch_count:
            read_pty(master, selector, time.monotonic() + .2)
        switches = [call for call in api_calls if call["method"] == "POST" and call["path"].split("?", 1)[0].endswith("/model")]
        active_switch = switches[-1] if len(switches) == switch_count + 1 else None
        if not active_switch or active_switch["body"]["model"].get("providerID") != "beta" or active_switch["body"]["model"].get("id") != "beta-model":
            raise AssertionError(f"reopened selector did not activate Beta: {active_switch}")
        read_pty(master, reopened, time.monotonic() + .5)
        os.write(master, SWITCH_PROMPT.encode())
        os.write(master, b"\r")
        read_pty(master, reopened, time.monotonic() + 4)
        transcript.extend(reopened)
        (root / "tui.ansi").write_bytes(transcript)
        with sqlite3.connect(database) as connection:
            persisted = connection.execute("select model from session where id = ?", [session[0]]).fetchone()
            input_row = connection.execute("select id, delivery, admitted_seq, promoted_seq from session_input where session_id = ? order by admitted_seq desc limit 1", [session[0]]).fetchone()
            model_event = connection.execute("select data from event where aggregate_id = ? and type = 'session.next.model.switched.1' order by seq desc limit 1", [session[0]]).fetchone()
            steps = connection.execute("select data from event where aggregate_id = ? and type = 'session.next.step.started.1' order by seq", [session[0]]).fetchall()
        switch = next((call for call in api_calls if call["method"] == "POST" and call["path"].split("?", 1)[0].endswith("/model")), None)
        endpoint = Llm.calls[-1] if Llm.calls else None
        result = {"result": "observation",
          "fixture": str(root), "release": str(release), "sessionID": session[0],
          "launchDirectory": str(project), "locationDirectory": str(home), "initialPrompt": PROMPT,
          "reopenedPrompt": SWITCH_PROMPT, "selectorSawBetaModel": b"Beta" in transcript,
          "beforeSecondPromptShowsBeta": b"Beta Model" in before_second_prompt,
          "beforeSecondPromptShowsBetaID": b"beta-model" in before_second_prompt,
          "reopenedSelectorShowsBeta": b"Beta Model" in selector,
          "reopenedSelectorActiveSwitch": active_switch,
          "reopenedProjectionModel": reopened_projection.get("model"),
          "reopenedProjectionLocation": reopened_projection.get("location"),
          "reopenedPromptVisible": SWITCH_PROMPT.encode() in reopened,
          "reopenedShowsAlphaModel": b"Alpha Model" in reopened,
          "reopenedShowsBetaModel": b"Beta Model" in reopened,
          "switchRequest": switch, "persistedSessionModel": json.loads(persisted[0]) if persisted else None,
          "modelSwitchEvent": json.loads(model_event[0]) if model_event else None,
          "resolvedModels": [json.loads(step[0])["model"] for step in steps],
          "inputID": input_row[0] if input_row else None, "delivery": input_row[1] if input_row else None,
          "admittedSeq": input_row[2] if input_row else None, "promotedSeq": input_row[3] if input_row else None,
          "endpointCalls": len(Llm.calls), "endpointPath": endpoint["path"] if endpoint else None,
          "endpoints": [{"path": call["path"], "model": call["body"].get("model")} for call in Llm.calls],
          "endpointModel": endpoint["body"].get("model") if endpoint else None,
          "terminalContainsResponse": RESPONSE.encode() in transcript, "authorityLog": str(root / "authority.log"),
          "transcript": str(root / "tui.ansi"), "catalogObservation": str(root / "catalog-observation.json"),
          "apiCalls": [call for call in api_calls if call["method"] == "POST"]}
        (root / "result.json").write_text(json.dumps(result, indent=2) + "\n")
        print(json.dumps(result, indent=2))
    finally:
        (root / "tui.ansi").write_bytes(transcript)
        if child and child.poll() is None:
            child.terminate()
            child.wait(timeout=10)
        if master is not None:
            os.close(master)
        if authority.poll() is None:
            authority.send_signal(signal.SIGTERM)
            authority.wait(timeout=15)
        authority_log.close()
        server.shutdown()


if __name__ == "__main__":
    main()
