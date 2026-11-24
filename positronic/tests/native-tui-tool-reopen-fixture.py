#!/usr/bin/env python3
"""One native TUI turn that reads a file, then reopen and require the tool part.

Uses a disposable fake LLM and HOME. The first response is a `read` tool call.
The second prompt is admitted only after that turn is idle. Reopening the same
session must paint the file name from the hydrated tool part.
"""
import importlib.util
import json
import os
from pathlib import Path
import re
import sqlite3
import subprocess
import sys
import tempfile
import time
import urllib.request

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("chat", ROOT / "positronic/tests/native-tui-chat-fixture.py")
chat = importlib.util.module_from_spec(spec)
spec.loader.exec_module(chat)

PROMPT_READ = "fixture prompt: read the note"
PROMPT_NEXT = "fixture prompt: status after the read"
NOTE = "fixture-note.md"
USAGE = {"prompt_tokens": 40, "completion_tokens": 7, "total_tokens": 47}
TOKEN_LABEL = "47 tokens"
ASSISTANT_LINE = re.compile(r"Build · Alpha Model · (\d+ms|\d+\.\ds|\d+m \d+s) · 47 tokens")
ANSI = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")
SPINNER = ("■", "⬝", "[⋯]")


def plain(data):
    return ANSI.sub("", data.decode("utf-8", "replace"))


def tool_scenario():
    return {"name": "read-tool", "kind": "tool", "gate": chat.threading.Event(), "gate_timeout": False}


def stop_scenario(name):
    text = f"idle-after-read-{name}-{chat.RUN}"
    return {
        "name": name,
        "kind": "stream",
        "text": text,
        "first": len(text),
        "gate": chat.threading.Event(),
        "gate_timeout": False,
    }


def main():
    parser = chat.argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--release", type=Path, required=True)
    args = parser.parse_args()
    release = args.release.resolve(strict=True)
    root = Path(tempfile.mkdtemp(prefix="positronic-native-tui-tool-"))
    print(f"Fixture evidence: {root}", file=sys.stderr, flush=True)
    home, project = root / "home", root / "project"
    home.mkdir(mode=0o700)
    project.mkdir()
    (project / NOTE).write_text("fixture note body\n")
    port, proxy_port, llm_port = chat.free_port(), chat.free_port(), chat.free_port()
    password = os.urandom(24).hex()
    (root / "password").write_text(password)
    (root / "password").chmod(0o600)
    config_file = root / "opencode.json"
    config_file.write_text(json.dumps({
        "formatter": False,
        "lsp": False,
        "model": "alpha/alpha-model",
        "permission": {"read": "allow", "edit": "allow", "bash": "allow", "external_directory": "allow"},
        "provider": {
            "alpha": chat.model_config("Alpha", "alpha-model", f"http://127.0.0.1:{llm_port}/alpha/v1"),
        },
    }))
    config_directory = home / "runtime/config/opencode"
    config_directory.mkdir(parents=True)
    (config_directory / "opencode.json").write_text(config_file.read_text())
    binary = release / "opencode"
    build = json.loads((release / "build.json").read_text())
    config = root / "native.json"
    config.write_text(json.dumps({
        "profile": "standalone",
        "home": str(home),
        "projects": str(root),
        "binary": str(binary),
        "release": str(release),
        "sha256": chat.hashlib.sha256(binary.read_bytes()).hexdigest(),
        "passwordFile": str(root / "password"),
        "opencodeConfig": str(config_file),
        "cli": str(binary),
        "port": port,
        "version": build.get("version", "0.1.0"),
    }))
    config.chmod(0o600)
    tui_config = root / "tui-native.json"
    tui_config.write_text(json.dumps({**json.loads(config.read_text()), "port": proxy_port}))
    tui_config.chmod(0o600)
    installer_spec = importlib.util.spec_from_file_location(
        "installer", ROOT / "positronic/scripts/positronic-native-install.py"
    )
    installer = importlib.util.module_from_spec(installer_spec)
    installer_spec.loader.exec_module(installer)
    launcher = root / "positronic"
    launcher.write_text(installer.render_launcher(f"{sys.executable} {release / 'positronic-serve-native.py'} {tui_config}"))
    launcher.chmod(0o700)
    environment = {key: os.environ[key] for key in ["PATH", "LANG"] if key in os.environ}
    environment.update(
        HOME=str(root),
        POSITRONIC_HOME=str(home),
        POSITRONIC_PROJECTS=str(root),
        OPENCODE_CONFIG=str(config_file),
        OPENCODE_DISABLE_MODELS_FETCH="true",
        OPENCODE_DISABLE_AUTOUPDATE="true",
        TERM="xterm-256color",
        EXPERIMENTAL_POSITRONIC="true",
        # The fixture owns the settlement ceiling so a stalled tool fails
        # durably in seconds. Production keeps the two-minute ceiling.
        POSITRONIC_FIXTURE_TOOL_SETTLEMENT_TIMEOUT_MS="5000",
        FIXTURE_ALPHA_KEY="test-alpha-key",
    )

    release_response = chat.threading.Event()

    class ToolLlm(chat.Llm):
        def do_POST(self):
            if self.path != "/alpha/v1/chat/completions":
                return super().do_POST()
            body = self.rfile.read(int(self.headers.get("Content-Length", "0")))
            record = {"path": self.path, "body": json.loads(body), "scenario": None}
            with chat.Llm.lock:
                scenario = chat.Llm.next_scenario
                chat.Llm.next_scenario = None
                chat.Llm.calls.append(record)
            if scenario is None:
                self.send_error(409)
                return
            record["scenario"] = scenario["name"]
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.end_headers()

            def write_event(delta, finish=None, usage=None):
                chunk = {"id": "chatcmpl-fixture", "object": "chat.completion.chunk", "choices": [{"delta": delta}]}
                if finish:
                    chunk["choices"][0]["finish_reason"] = finish
                if usage:
                    chunk["usage"] = usage
                self.wfile.write(f"data: {json.dumps(chunk)}\n\n".encode())
                self.wfile.flush()

            if scenario["kind"] == "tool":
                write_event({"role": "assistant"})
                release_response.wait(25)
                chat.Llm.next_scenario = stop_scenario("after-tool")
                arguments = json.dumps({"path": str(project / NOTE)})
                write_event({"role": "assistant", "tool_calls": [{
                    "index": 0,
                    "id": "call_read_fixture",
                    "type": "function",
                    "function": {"name": "read", "arguments": ""},
                }]})
                write_event({"tool_calls": [{"index": 0, "function": {"arguments": arguments}}]})
                write_event({}, "tool_calls")
                self.wfile.write(b"data: [DONE]\n\n")
                return
            text = scenario["text"]
            write_event({"role": "assistant"})
            write_event({"content": text}, "stop", USAGE)
            self.wfile.write(b"data: [DONE]\n\n")

    server = chat.http.server.ThreadingHTTPServer(("127.0.0.1", llm_port), ToolLlm)
    chat.threading.Thread(target=server.serve_forever, daemon=True).start()

    class Proxy(chat.http.server.BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def do_GET(self):
            self.forward()

        def do_POST(self):
            self.forward()

        def forward(self):
            import http.client
            body = self.rfile.read(int(self.headers.get("Content-Length", "0")))
            connection = http.client.HTTPConnection("127.0.0.1", port, timeout=60)
            connection.request(
                self.command,
                self.path,
                body=body,
                headers={key: value for key, value in self.headers.items() if key.lower() not in ["host", "connection"]},
            )
            response = connection.getresponse()
            self.send_response(response.status)
            for key, value in response.getheaders():
                if key.lower() not in ["transfer-encoding", "connection"]:
                    self.send_header(key, value)
            self.end_headers()
            self.close_connection = True
            try:
                while True:
                    # read1 returns whatever arrived instead of waiting for a
                    # full buffer, so a small server-sent frame is forwarded at once.
                    chunk = response.read1(4096)
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    self.wfile.flush()
            except (ConnectionResetError, BrokenPipeError):
                pass
            connection.close()

    proxy = chat.http.server.ThreadingHTTPServer(("127.0.0.1", proxy_port), Proxy)
    chat.threading.Thread(target=proxy.serve_forever, daemon=True).start()
    authority_log = (root / "authority.log").open("w")
    authority = subprocess.Popen(
        [sys.executable, str(release / "positronic-serve-native.py"), str(config), "serve"],
        cwd=project,
        env=environment,
        stdout=authority_log,
        stderr=subprocess.STDOUT,
    )
    database = home / "runtime/data/opencode/opencode-positronic-oci.db"
    events = chat.Events(database)
    failures = []
    transcript = bytearray()
    reopened = bytearray()
    session_id = None
    child = None
    master = None

    def check(condition, label):
        if not condition:
            failures.append(label)
            print(f"CHECK FAILED: {label}", file=sys.stderr, flush=True)

    def healthy():
        deadline = time.monotonic() + 40
        while time.monotonic() < deadline:
            if authority.poll() is not None:
                raise AssertionError(f"authority exited {authority.returncode}")
            try:
                request = urllib.request.Request(
                    f"http://127.0.0.1:{port}/global/health",
                    headers=chat.auth_headers(password),
                )
                with urllib.request.urlopen(request, timeout=1) as response:
                    if response.status == 200:
                        return
            except OSError:
                time.sleep(0.2)
        raise AssertionError("authority did not become healthy")

    try:
        healthy()
        master, slave = chat.pty.openpty()
        chat.fcntl.ioctl(slave, chat.termios.TIOCSWINSZ, chat.struct.pack("HHHH", 40, 120, 0, 0))
        child = subprocess.Popen([str(launcher)], cwd=project, env=environment, stdin=slave, stdout=slave, stderr=slave)
        os.close(slave)
        if not chat.read_pty(master, transcript, time.monotonic() + 45, "Ask anything"):
            raise AssertionError(f"TUI did not render: {transcript[-2000:]!r}")
        if not chat.read_pty(master, transcript, time.monotonic() + 30, "Alpha"):
            raise AssertionError(f"Alpha model did not become available: {transcript[-2000:]!r}")
        chat.Llm.next_scenario = tool_scenario()
        os.write(master, PROMPT_READ.encode())
        chat.read_pty(master, transcript, time.monotonic() + 0.5)
        os.write(master, b"\r")
        deadline = time.monotonic() + 20
        saw_spinner = False
        while time.monotonic() < deadline:
            chat.read_pty(master, transcript, time.monotonic() + 0.2)
            if any(marker in plain(transcript) for marker in SPINNER):
                saw_spinner = True
                break
        release_response.set()
        check(saw_spinner, "spinner was not visible while the turn was busy")
        admission = events.wait(
            lambda items: next(
                (
                    event["properties"]
                    for event in items
                    if event["type"] == "session.next.prompt.admitted"
                    and event["properties"]["prompt"]["text"] == PROMPT_READ
                ),
                None,
            ),
            timeout=30,
        )
        check(admission is not None, "read prompt was not admitted")
        if admission:
            session_id = admission["sessionID"]
        ended = events.wait(
            lambda items: next(
                (event for event in items if event["type"] == "session.next.tool.success"),
                None,
            ),
            timeout=40,
        )
        check(ended is not None, "read tool did not succeed")
        after_tool = stop_scenario("after-tool")["text"]
        saw_answer = chat.read_pty(master, transcript, time.monotonic() + 30, after_tool)
        check(saw_answer, "assistant text after the read was not visible")
        check(ASSISTANT_LINE.search(plain(transcript)) is not None, "assistant line missing agent, duration, or tokens")
        with chat.Llm.lock:
            if chat.Llm.next_scenario is None:
                chat.Llm.next_scenario = stop_scenario("after-prompt")
        os.write(master, PROMPT_NEXT.encode())
        chat.read_pty(master, transcript, time.monotonic() + 0.5)
        os.write(master, b"\r")
        second = events.wait(
            lambda items: next(
                (
                    event["properties"]
                    for event in items
                    if event["type"] == "session.next.prompt.admitted"
                    and event["properties"]["prompt"]["text"] == PROMPT_NEXT
                ),
                None,
            ),
            timeout=30,
        )
        check(second is not None, "prompt after the read was not admitted")
        if child.poll() is None:
            child.terminate()
            child.wait(timeout=10)
        os.close(master)
        master = None
        child = None
        (root / "tui.ansi").write_bytes(transcript)
        if session_id is None:
            raise AssertionError(f"no session to reopen; failures={failures}")
        master, slave = chat.pty.openpty()
        chat.fcntl.ioctl(slave, chat.termios.TIOCSWINSZ, chat.struct.pack("HHHH", 40, 120, 0, 0))
        child = subprocess.Popen(
            [str(launcher), "--session", session_id],
            cwd=project,
            env=environment,
            stdin=slave,
            stdout=slave,
            stderr=slave,
        )
        os.close(slave)
        saw_note = chat.read_pty(master, reopened, time.monotonic() + 30, NOTE)
        saw_line = chat.read_pty(master, reopened, time.monotonic() + 10, TOKEN_LABEL)
        (root / "reopen.ansi").write_bytes(reopened)
        check(saw_note, f"{NOTE} was not visible after reopen")
        check(ASSISTANT_LINE.search(plain(reopened)) is not None, "reopened assistant line missing agent, duration, or tokens")
        check(saw_line, "token label was not visible after reopen")
        with sqlite3.connect(database) as connection:
            inputs = connection.execute(
                "select delivery from session_input where session_id = ? order by admitted_seq",
                [session_id],
            ).fetchall()
            messages = connection.execute(
                "select data from session_message where session_id = ? and type = 'assistant'",
                [session_id],
            ).fetchall()
        check(any(row[0] == "steer" for row in inputs), "no steer session_input row")
        check(len(inputs) >= 2, "second prompt missing from session_input")
        tool_visible = any('"type":"tool"' in row[0] or '"type": "tool"' in row[0] for row in messages)
        check(tool_visible, "assistant message has no tool content")
        result = {
            "result": "observed-failure" if failures else "qualified",
            "failures": failures,
            "fixture": str(root),
            "release": str(release),
            "version": build.get("version"),
            "sessionID": session_id,
            "inputs": [row[0] for row in inputs],
            "authorityLog": str(root / "authority.log"),
        }
        (root / "result.json").write_text(json.dumps(result, indent=2) + "\n")
        print(json.dumps(result, indent=2))
        if failures:
            raise AssertionError(f"fixture criteria failed: {failures}")
    finally:
        if child is not None and child.poll() is None:
            child.terminate()
            child.wait(timeout=10)
        if master is not None:
            os.close(master)
        release_response.set()
        if authority.poll() is None:
            authority.send_signal(chat.signal.SIGTERM)
            authority.wait(timeout=15)
        authority_log.close()
        server.shutdown()
        proxy.shutdown()


if __name__ == "__main__":
    main()
