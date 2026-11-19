#!/usr/bin/env python3
"""Exercise one default native TUI chat turn against a disposable fake LLM.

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
PROMPT = "fixture prompt: verify the isolated native TUI chat path"
RESPONSE = "fixture-response-9b6c8d65: visible only from the controlled endpoint"


class Llm(http.server.BaseHTTPRequestHandler):
    calls = []

    def log_message(self, *_):
        pass

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length", "0")))
        Llm.calls.append({"path": self.path, "body": json.loads(body), "headers": dict(self.headers)})
        if self.path != "/v1/chat/completions":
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
    port, llm_port = free_port(), free_port()
    password = os.urandom(24).hex()
    (root / "password").write_text(password)
    (root / "password").chmod(0o600)
    config_file = root / "opencode.json"
    config_file.write_text(json.dumps({
        "formatter": False, "lsp": False, "model": "test/test-model",
        "provider": {"test": {"name": "Test", "id": "test", "env": [],
          "npm": "@ai-sdk/openai-compatible", "models": {"test-model": {
            "id": "test-model", "name": "Test Model", "attachment": False,
            "reasoning": False, "temperature": False, "tool_call": True,
            "release_date": "2025-01-01", "limit": {"context": 100000, "output": 10000},
            "cost": {"input": 0, "output": 0}, "options": {}}},
          "options": {"apiKey": "test-key", "baseURL": f"http://127.0.0.1:{llm_port}/v1"}}}
    }))
    binary = release / "opencode"
    config = root / "native.json"
    config.write_text(json.dumps({"profile": "standalone", "home": str(home), "projects": str(root),
      "binary": str(binary), "release": str(release), "sha256": hashlib.sha256(binary.read_bytes()).hexdigest(),
      "passwordFile": str(root / "password"), "opencodeConfig": str(config_file), "cli": str(binary),
      "port": port, "version": json.loads((release / "build.json").read_text()).get("version", "0.1.0")
    }))
    config.chmod(0o600)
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
    launcher.write_text(installer.render_launcher(f"{sys.executable} {release / 'positronic-serve-native.py'} {config}"))
    launcher.chmod(0o700)
    environment = {key: os.environ[key] for key in ["PATH", "LANG"] if key in os.environ}
    environment.update(HOME=str(root), POSITRONIC_HOME=str(home), POSITRONIC_PROJECTS=str(root),
      OPENCODE_CONFIG=str(config_file), OPENCODE_DISABLE_MODELS_FETCH="true", OPENCODE_DISABLE_AUTOUPDATE="true",
      TERM="xterm-256color", EXPERIMENTAL_POSITRONIC="true")
    server = http.server.ThreadingHTTPServer(("127.0.0.1", llm_port), Llm)
    threading.Thread(target=server.serve_forever, daemon=True).start()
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
        print("authority healthy; starting default launcher PTY", file=sys.stderr, flush=True)
        master, slave = pty.openpty()
        fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack("HHHH", 32, 120, 0, 0))
        child = subprocess.Popen([str(launcher)], cwd=project, env=environment, stdin=slave, stdout=slave, stderr=slave)
        os.close(slave)
        if not read_pty(master, transcript, time.monotonic() + 45, "Ask anything"):
            raise AssertionError(f"TUI did not render: {transcript[-2000:]!r}")
        print("TUI rendered; submitting fixture prompt", file=sys.stderr, flush=True)
        os.write(master, PROMPT.encode())
        read_pty(master, transcript, time.monotonic() + .5)
        os.write(master, b"\r")
        deadline = time.monotonic() + 12
        while time.monotonic() < deadline and not Llm.calls:
            read_pty(master, transcript, time.monotonic() + .25)
            if child.poll() is not None:
                raise AssertionError(f"TUI exited {child.returncode}: {transcript[-2000:]!r}")
        if len(Llm.calls) != 1:
            database = home / "runtime/data/opencode/opencode-positronic-oci.db"
            with sqlite3.connect(database) as connection:
                session = connection.execute("select id, model from session order by time_created desc limit 1").fetchone()
                input_row = connection.execute(
                    "select id, delivery, admitted_seq, promoted_seq from session_input order by admitted_seq desc limit 1",
                ).fetchone()
            (root / "tui.ansi").write_bytes(transcript)
            result = {"result": "observed-failure", "fixture": str(root), "release": str(release),
              "prompt": PROMPT, "response": RESPONSE, "endpointCalls": 0,
              "terminalContainsResponse": False, "sessionID": session[0] if session else None,
              "sessionModel": json.loads(session[1]) if session else None,
              "inputID": input_row[0] if input_row else None,
              "delivery": input_row[1] if input_row else None,
              "admittedSeq": input_row[2] if input_row else None,
              "promotedSeq": input_row[3] if input_row else None,
              "authorityLog": str(root / "authority.log"), "transcript": str(root / "tui.ansi")}
            (root / "result.json").write_text(json.dumps(result, indent=2) + "\n")
            print(json.dumps(result, indent=2))
            return
        print("endpoint received one request; waiting for terminal response", file=sys.stderr, flush=True)
        read_pty(master, transcript, time.monotonic() + 20, RESPONSE)
        (root / "tui.ansi").write_bytes(transcript)
        body = Llm.calls[0]["body"]
        result = {"result": "pass" if RESPONSE.encode() in transcript else "observed-failure", "fixture": str(root),
          "release": str(release), "prompt": PROMPT, "response": RESPONSE, "endpointCalls": len(Llm.calls),
          "endpointModel": body.get("model"), "endpointContainsPrompt": PROMPT in json.dumps(body),
          "terminalContainsResponse": RESPONSE.encode() in transcript, "terminalContainsPrompt": PROMPT.encode() in transcript,
          "authorityLog": str(root / "authority.log"), "transcript": str(root / "tui.ansi")}
        (root / "result.json").write_text(json.dumps(result, indent=2) + "\n")
        print(json.dumps(result, indent=2))
        if result["result"] != "pass":
            raise AssertionError("endpoint response was not rendered in the TUI")
    finally:
        (root / "tui.ansi").write_bytes(transcript)
        if child and child.poll() is None:
            os.write(master, b"\x03\x03")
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
