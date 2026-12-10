#!/usr/bin/env python3
"""Exercise an installed standalone candidate in a disposable account."""

import argparse
import base64
from contextlib import closing
import http.server
import json
import os
from pathlib import Path
import re
import secrets
import socket
import sqlite3
import ssl
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

sys.dont_write_bytecode = True
from native_smoke_terminal import terminal


UNIT = "positronic-broker-native.service"


class Provider(http.server.BaseHTTPRequestHandler):
    calls = 0
    reply = b"native-ready-" + secrets.token_hex(6).encode()

    def log_message(self, *_):
        pass

    def do_POST(self):
        request = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        if self.path != "/v1/chat/completions" or request.get("model") != "fixture-model" or not request.get("stream"):
            self.send_error(400)
            return
        Provider.calls += 1
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        for delta, finish in (({"role": "assistant"}, None), ({"content": self.reply.decode()}, "stop")):
            event = {"id": "fixture-turn", "choices": [{"index": 0, "delta": delta, "finish_reason": finish}]}
            self.wfile.write(f"data: {json.dumps(event)}\n\n".encode())
        self.wfile.write(b"data: [DONE]\n\n")


def run(*command, **options):
    result = subprocess.run(command, capture_output=True, text=True, timeout=130, **options)
    if result.returncode:
        detail = (result.stderr or result.stdout or "").strip()
        suffix = f": {detail[-1500:]}" if detail else ""
        raise ValueError(f"{Path(command[0]).name} failed ({result.returncode}){suffix}")
    return result.stdout.strip()


def exercise(version, commit, *, already_running, before_reopen=None):
    account = Path.home().resolve()
    linux = sys.platform == "linux"
    windows = os.name == "nt"
    root = account / (".config/positronic" if linux else ".positronic-native")
    config = root / "native.json"
    settings = json.loads(config.read_bytes())
    home = Path(settings["home"])
    release = Path(settings["release"])
    build = json.loads((release / "build.json").read_bytes())
    if any((record["version"], record["commit"]) != (version, commit) for record in (build, settings)):
        raise ValueError("Installed build and deployment must match the expected version and commit")
    if settings.get("profile", "standalone") != "standalone":
        raise ValueError("The disposable account must use the standalone profile")
    launcher = account / ".local/bin/positronic" if linux else root / ("positronic.cmd" if windows else "positronic")
    launch = ["cmd.exe", "/d", "/c", "call", launcher] if windows else [launcher]
    if run(*launch, "--version") != version:
        raise ValueError("Installed launcher version differs")
    start = ["systemctl", "--user", "start", UNIT] if linux else [*launch, "start"]
    stop = ["systemctl", "--user", "stop", UNIT] if linux else [*launch, "stop"]
    database = Path(settings["database"]) if linux else home / "opencode.db"
    if database.exists():
        with closing(sqlite3.connect(database.as_uri() + "?mode=ro", uri=True)) as db:
            if db.execute("SELECT 1 FROM session LIMIT 1").fetchone():
                raise ValueError("The installed session smoke requires a fresh database")
    placement = settings.get("placement")
    tls = ssl.create_default_context(cafile=placement["tls-server"]) if placement else None
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), urllib.request.HTTPSHandler(context=tls))
    endpoint = f"{'https' if tls else 'http'}://127.0.0.1:{settings['port']}"
    password = (Path(settings["passwordFile"]).read_text().strip()
                if "passwordFile" in settings else settings["password"])
    authorization = "Basic " + base64.b64encode(f"opencode:{password}".encode()).decode()
    owner = home / "runtime/serve.lock/owner.json"

    def request(route, *, authenticated=True):
        headers = {"Authorization": authorization} if authenticated else {}
        with opener.open(urllib.request.Request(endpoint + route, headers=headers), timeout=15) as response:
            return json.load(response)

    def ready():
        try:
            request("/global/health", authenticated=False)
        except urllib.error.HTTPError as error:
            if error.code not in (401, 403):
                raise
        else:
            raise ValueError("Installed authority accepted unauthenticated readiness")
        health = request("/global/health")
        pid = json.loads(owner.read_bytes())["pid"]
        if health.get("healthy") is not True or health.get("version") != version:
            raise ValueError("Authenticated authority did not report the expected version")
        if linux:
            bridge = release / "positronic-serve-native.py"
            checked = json.loads(run("/usr/bin/python3", bridge, config, "health"))
            if str(pid) != run("systemctl", "--user", "show", UNIT, "-p", "MainPID", "--value") or checked["pid"] != pid:
                raise ValueError("The configured port, unit and HOME have different owners")
        if windows and json.loads((root / "server-instance.json").read_bytes())["pid"] != pid:
            raise ValueError("The scheduled instance and HOME have different owners")
        if not (linux or windows):
            supervisor = run("launchctl", "print", f"gui/{os.getuid()}/com.positronicbean.positronic.native")
            if not re.search(rf"(?m)^\s*pid = {pid}\s*$", supervisor):
                raise ValueError("The LaunchAgent and HOME have different owners")
        return pid

    def exit_tui(client):
        client.write("/exit")
        time.sleep(0.3)
        client.write("\r")
        client.wait()

    provider_id = "nativefixture"
    model_id = "fixture-model"
    env = dict(os.environ, TERM="xterm-256color", OPENCODE_DISABLE_MODELS_FETCH="true")

    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), Provider) as provider, \
            tempfile.TemporaryDirectory(prefix="native-session-", dir=settings["projects"]) as temporary:
        thread = threading.Thread(target=provider.serve_forever, daemon=True)
        thread.start()
        first, second = (Path(temporary).resolve() / name for name in ("first", "second"))
        for project in (first, second):
            project.mkdir()
            run("git", "init", "-q", project)
            run("git", "-C", project, "-c", "user.name=Native fixture", "-c", "user.email=fixture@example.invalid",
                "commit", "-q", "--allow-empty", "-m", project.name)
        model = {"name": "Native Fixture Model", "limit": {"context": 100000, "output": 10000},
                 "capabilities": {"tools": True, "input": ["text"], "output": ["text"]}}
        (first / "opencode.json").write_text(json.dumps({
            "formatter": False, "lsp": False, "model": f"{provider_id}/{model_id}",
            "providers": {provider_id: {
                "name": "Native Fixture",
                "api": {"type": "aisdk", "package": "@ai-sdk/openai-compatible",
                        "url": f"http://127.0.0.1:{provider.server_port}/v1", "settings": {"apiKey": "fixture-only"}},
                "models": {model_id: model},
            }},
        }), encoding="utf-8")
        try:
            if not already_running:
                run(*start)
            pid = ready()
            catalog_path = "/api/model?" + urllib.parse.urlencode({"location[directory]": str(first)})
            deadline = time.monotonic() + 30
            while time.monotonic() < deadline:
                if any(model["providerID"] == provider_id for model in request(catalog_path)["data"]):
                    break
                time.sleep(0.2)
            else:
                raise ValueError("The fixture provider is missing from the installed server's project catalog")
            # A second serve attempt must lose the HOME lock even with a free port.
            with socket.socket() as sock:
                sock.bind(("127.0.0.1", 0))
                other_port = sock.getsockname()[1]
            duplicate = subprocess.run([*launch, "serve", "--hostname", "127.0.0.1", "--port", str(other_port)],
                                       capture_output=True, text=True, env=env, timeout=20)
            if not duplicate.returncode or "Another server owns this HOME" not in duplicate.stderr + duplicate.stdout:
                raise ValueError("A second authority did not reject the occupied HOME")

            with terminal([*launch, "--dir", first], env=env) as client:
                client.expect(b"Ask anything")
                # The prompt box is ready before the footer has the project model.
                # Submitting then is rejected and the fixture reply never arrives.
                client.expect(b"Fixture", seconds=45)
                client.write("Reply with a short confirmation.")
                time.sleep(0.3)
                client.write("\r")
                client.expect(Provider.reply, seconds=70)
                exit_tui(client)
            if ready() != pid:
                raise ValueError("Closing the TUI changed the supervised authority")

            def sessions(directory):
                query = urllib.parse.urlencode({"directory": str(directory)})
                return request("/api/session?" + query)["data"]

            visible = sessions(first)
            if len(visible) != 1 or sessions(second):
                raise ValueError("The first session did not stay in its own project directory")
            session = visible[0]["id"]
            if not database.is_file():
                raise ValueError("The expected state directory has no on-disk database")
            with closing(sqlite3.connect(database.as_uri() + "?mode=ro", uri=True)) as db:
                if db.execute("SELECT 1 FROM session WHERE id = ?", (session,)).fetchone() != (1,):
                    raise ValueError("The first session was not persisted to the configured database")
            if before_reopen:
                run(*stop)
                before_reopen(settings)
                run(*start)
                pid = ready()
            with terminal([*launch, "--dir", first, "--session", session], env=env) as client:
                client.expect(Provider.reply)
                exit_tui(client)
            if ready() != pid or Provider.calls != 1:
                raise ValueError("Reopening the session changed the authority or repeated provider work")
        finally:
            provider.shutdown()
            # A failure while stopping must not replace the session error.
            body = sys.exc_info()[1]
            try:
                run(*stop)
            except Exception:
                if body is None:
                    raise
    print("Installed version, authenticated readiness, exclusive HOME, first turn, project isolation and TUI reconnect passed.",
          flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--version", required=True)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--already-running", action="store_true")
    args = parser.parse_args()
    try:
        exercise(args.version, args.commit, already_running=args.already_running)
    except (OSError, ValueError, KeyError, sqlite3.Error, subprocess.SubprocessError) as error:
        sys.exit(f"Installed session smoke: {error}")
