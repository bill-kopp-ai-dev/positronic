#!/usr/bin/env python3
"""Exercise a native release's ChatGPT OAuth route with an isolated TLS proxy."""
import argparse
import fcntl
import hashlib
import http.server
import importlib.util
import json
import os
from pathlib import Path
import pty
import sqlite3
import ssl
import struct
import subprocess
import sys
import tempfile
import termios
import threading
import time
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parents[2]
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("fixture", ROOT / "positronic/tests/native-tui-chat-fixture.py")
fixture = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fixture)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--release", type=Path, required=True)
    release = parser.parse_args().release.resolve(strict=True)
    root = Path(tempfile.mkdtemp(prefix="positronic-chatgpt-oauth-fixture-"))
    home, project = root / "home", root / "project"
    home.mkdir(mode=0o700)
    project.mkdir()
    cert, key = root / "cert.pem", root / "key.pem"
    subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", str(key),
                    "-out", str(cert), "-days", "1", "-subj", "/CN=chatgpt.com",
                    "-addext", "subjectAltName=DNS:chatgpt.com"], check=True, capture_output=True)
    tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    tls.load_cert_chain(cert, key)
    calls = []

    class Proxy(http.server.BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def do_CONNECT(self):
            if self.path != "chatgpt.com:443":
                self.send_error(502)
                return
            self.send_response(200)
            self.end_headers()
            with tls.wrap_socket(self.connection, server_side=True) as connection:
                stream = connection.makefile("rb")
                request = stream.readline().decode().strip()
                headers = {}
                while True:
                    line = stream.readline()
                    if line in (b"\r\n", b"\n", b""):
                        break
                    name, value = line.decode().split(":", 1)
                    headers[name.lower()] = value.strip()
                body = json.loads(stream.read(int(headers.get("content-length", 0))))
                calls.append({"request": request, "model": body.get("model"), "store": body.get("store"),
                              "instructions": bool(body.get("instructions")),
                              "auth_ok": headers.get("authorization") == "Bearer fixture-access-secret",
                              "account_ok": headers.get("chatgpt-account-id") == "fixture-account-secret"})
                if len(calls) == 1:
                    payload = (b'data: {"type":"response.output_text.delta","item_id":"msg_fixture",'
                               b'"delta":"oauth-fixture-visible"}\n\n'
                               b'data: {"type":"response.completed","response":{"id":"resp_fixture"}}\n\n')
                    status = b"200 OK"
                    content_type = b"text/event-stream"
                else:
                    payload = b'fixture-access-secret fixture-account-secret'
                    status = b"401 Unauthorized"
                    content_type = b"text/plain"
                connection.sendall(b"HTTP/1.1 " + status + b"\r\nContent-Type: " + content_type +
                                   b"\r\nContent-Length: " + str(len(payload)).encode() +
                                   b"\r\nConnection: close\r\n\r\n" + payload)

    proxy = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Proxy)
    threading.Thread(target=proxy.serve_forever, daemon=True).start()
    port = fixture.free_port()
    password = os.urandom(24).hex()
    (root / "password").write_text(password)
    (root / "password").chmod(0o600)
    provider = fixture.model_config("OpenAI", "gpt-6-luna", "https://ignored.invalid/v1")
    provider["npm"] = "@ai-sdk/openai"
    config_file = root / "opencode.json"
    config_file.write_text(json.dumps({"formatter": False, "lsp": False, "model": "openai/gpt-6-luna",
                                       "provider": {"openai": provider}}))
    config_dir = home / "runtime/config/opencode"
    config_dir.mkdir(parents=True)
    (config_dir / "opencode.json").write_text(config_file.read_text())
    binary = release / "opencode"
    native = root / "native.json"
    native.write_text(json.dumps({"profile": "standalone", "home": str(home), "projects": str(root),
       "binary": str(binary), "release": str(release), "sha256": hashlib.sha256(binary.read_bytes()).hexdigest(),
       "passwordFile": str(root / "password"), "opencodeConfig": str(config_file), "cli": str(binary),
       "port": port, "version": json.loads((release / "build.json").read_text())["version"]}))
    native.chmod(0o600)
    environment = {key: os.environ[key] for key in ("PATH", "LANG") if key in os.environ}
    environment.update(HOME=str(root), POSITRONIC_HOME=str(home), POSITRONIC_PROJECTS=str(root),
       OPENCODE_CONFIG=str(config_file), OPENCODE_DISABLE_MODELS_FETCH="true", OPENCODE_DISABLE_AUTOUPDATE="true",
       TERM="xterm-256color", EXPERIMENTAL_POSITRONIC="true", HTTPS_PROXY=f"http://127.0.0.1:{proxy.server_port}",
       NO_PROXY="127.0.0.1,localhost", NODE_EXTRA_CA_CERTS=str(cert), SSL_CERT_FILE=str(cert))
    log = (root / "authority.log").open("w")
    authority = subprocess.Popen([sys.executable, str(release / "positronic-serve-native.py"), str(native), "serve"],
                                 cwd=project, env=environment, stdout=log, stderr=subprocess.STDOUT)
    child = master = None
    try:
        headers = fixture.auth_headers(password)
        for _ in range(200):
            try:
                with urllib.request.urlopen(urllib.request.Request(f"http://127.0.0.1:{port}/global/health", headers=headers), timeout=1):
                    break
            except OSError:
                time.sleep(.2)
        else:
            raise AssertionError("fixture authority did not start")
        database = home / "runtime/data/opencode/opencode-positronic-oci.db"
        now = int(time.time() * 1000)
        with sqlite3.connect(database) as db:
            db.execute("insert into credential (id,integration_id,label,value,time_created,time_updated) values (?,?,?,?,?,?)",
                ("cred_fixture", "openai", "fixture", json.dumps({"type": "oauth", "methodID": "chatgpt-browser",
                 "access": "fixture-access-secret", "refresh": "fixture-refresh-secret", "expires": now + 3600000,
                 "metadata": {"accountID": "fixture-account-secret"}}), now, now))
        query = urllib.parse.urlencode({"location[directory]": str(home)})
        for _ in range(100):
            with urllib.request.urlopen(urllib.request.Request(f"http://127.0.0.1:{port}/api/model?{query}", headers=headers)) as response:
                models = json.load(response)["data"]
            if any(item["providerID"] == "openai" and item["id"] == "gpt-6-luna" for item in models):
                break
            time.sleep(.2)
        else:
            raise AssertionError("fixture OAuth model unavailable")
        events = fixture.Events(database)
        installer_spec = importlib.util.spec_from_file_location("installer", ROOT / "positronic/scripts/positronic-native-install.py")
        installer = importlib.util.module_from_spec(installer_spec)
        installer_spec.loader.exec_module(installer)
        launcher = root / "positronic"
        launcher.write_text(installer.render_launcher(f"{sys.executable} {release / 'positronic-serve-native.py'} {native}"))
        launcher.chmod(0o700)
        for number in (1, 2):
            master, slave = pty.openpty()
            fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack("HHHH", 32, 120, 0, 0))
            child = subprocess.Popen([str(launcher)], cwd=project, env=environment, stdin=slave, stdout=slave, stderr=slave)
            os.close(slave)
            screen = bytearray()
            if not fixture.read_pty(master, screen, time.monotonic() + 45, "OpenAI Model"):
                raise AssertionError("OAuth model did not appear in TUI")
            prompt = f"oauth fixture turn {number}"
            os.write(master, prompt.encode())
            fixture.read_pty(master, screen, time.monotonic() + .5)
            os.write(master, b"\r")
            admission = events.wait(lambda items: next((item["properties"] for item in items
                if item["type"] == "session.next.prompt.admitted" and item["properties"]["prompt"]["text"] == prompt), None))
            if not admission:
                raise AssertionError("prompt was not admitted")
            session = admission["sessionID"]
            expected = "session.next.step.ended" if number == 1 else "session.next.step.failed"
            settled = events.wait(lambda items: next((item for item in items if item["type"] == expected and
                                                       item["properties"]["sessionID"] == session), None), timeout=30)
            if not settled:
                raise AssertionError(f"missing {expected}")
            started = events.of_type("session.next.step.started", session)
            if len(started) != 1 or started[0]["properties"]["model"]["id"] != "gpt-6-luna":
                raise AssertionError("step did not use the selected model")
            if "fixture-access-secret" in json.dumps(settled) or "fixture-account-secret" in json.dumps(settled):
                raise AssertionError("durable result leaked a fixture secret")
            marker = "oauth-fixture-visible" if number == 1 else "HTTP 401"
            if not fixture.read_pty(master, screen, time.monotonic() + 10, marker):
                raise AssertionError(f"TUI did not show {marker}")
            if b"fixture-access-secret" in screen or b"fixture-account-secret" in screen:
                raise AssertionError("TUI leaked a fixture secret")
            fixture.stop_tui(child, master)
            child = master = None
        with urllib.request.urlopen(urllib.request.Request(f"http://127.0.0.1:{port}/api/session/active", headers=headers)) as response:
            if json.load(response)["data"]:
                raise AssertionError("fixture sessions did not return to idle")
        expected_call = {"request": "POST /backend-api/codex/responses HTTP/1.1", "model": "gpt-6-luna",
                         "store": False, "instructions": True, "auth_ok": True, "account_ok": True}
        if calls != [expected_call, expected_call]:
            raise AssertionError(f"unexpected sanitized calls: {calls}")
        print(json.dumps({"result": "qualified", "fixture": str(root), "release": str(release), "calls": calls}))
    finally:
        if child and master is not None:
            fixture.stop_tui(child, master)
        authority.terminate()
        authority.wait(timeout=10)
        proxy.shutdown()
        log.close()


if __name__ == "__main__":
    main()
