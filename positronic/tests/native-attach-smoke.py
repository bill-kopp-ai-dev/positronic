#!/usr/bin/env python3
"""Issue 0016: generated launcher, real PTYs/HTTP authority and six synthetic Docker MCPs."""
import argparse
import base64
import concurrent.futures
import fcntl
import hashlib
import http.client
import http.server
import importlib.util
import json
import os
from pathlib import Path
import pty
import queue
import select
import signal
import shlex
import socket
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
HELPER = ROOT / "tests/integration/mcp-local-image-smoke/attach-context.ts"
PACKAGE = ROOT / "packages/positronic-mcp-docker"
sys.dont_write_bytecode = True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--release", type=Path, required=True)
    parser.add_argument("--bun", type=Path, required=True)
    parser.add_argument("--docker-context", default="default")
    args = parser.parse_args()
    os.umask(0o077)
    root = Path(tempfile.mkdtemp(prefix="positronic-attach-context-"))
    print(f"Fixture evidence: {root}", file=sys.stderr, flush=True)
    home = root / "global home"
    home.mkdir(mode=0o700)
    for name in ["caller-one", "caller-two", "server-cwd"]:
        (root / name).mkdir()
    docker = ["docker", "--context", args.docker_context]
    engine = subprocess.check_output([*docker, "info", "--format", "{{.ID}}"], text=True).strip()
    image = subprocess.check_output([*docker, "build", "--pull=false", "-q", str(HELPER.parent)], text=True).strip()
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    manifest = dict(account=str(root), home=str(home), engine=engine, dockerContext=args.docker_context,
                    image=image, port=port, endpoint=f"http://127.0.0.1:{port}", password=os.urandom(24).hex())
    manifest_path = root / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2))
    config = root / "native.json"
    config.write_text(json.dumps(dict(home=str(home), projects=str(root), binary=str(args.release / "opencode"),
                                     release=str(args.release), sha256=hashlib.sha256((args.release / "opencode").read_bytes()).hexdigest(),
                                     passwordFile=str(root / "password"), opencodeConfig=str(root / "opencode.json"),
                                     docker=shlex.split(subprocess.check_output(["which", "docker"], text=True))[0],
                                     dockerContext=args.docker_context, engine=engine, port=port, cli=str(root / "cli"))))
    (root / "password").write_text(manifest["password"])
    (root / "opencode.json").write_text(json.dumps({"autoupdate": False, "experimental": {"positronic": {"memory": {"backend": "sqlite"}}}}))
    spec = importlib.util.spec_from_file_location("installer", ROOT / "positronic/scripts/positronic-native-install.py")
    installer = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(installer)
    launcher = root / "positronic"
    launcher.write_text(installer.render_launcher(shlex.join(["/usr/bin/python3", str(args.release / "positronic-serve-native.py"), str(config)])))
    launcher.chmod(0o700)
    environment = {key: os.environ[key] for key in ["PATH", "LANG", "DOCKER_CONFIG"] if key in os.environ}
    environment.update(HOME=str(root), POSITRONIC_HOME=str(home), POSITRONIC_PROJECTS=str(root),
                       DOCKER_CONTEXT=args.docker_context, OPENCODE_CONFIG=str(root / "opencode.json"),
                       OPENCODE_TEST_HOME=str(root), OPENCODE_TEST_MANAGED_CONFIG_DIR=str(root / "managed"),
                       OPENCODE_DISABLE_MODELS_FETCH="true", OPENCODE_DISABLE_AUTOUPDATE="true",
                       OPENCODE_SERVER_PASSWORD=manifest["password"], TERM="xterm-256color", EXPERIMENTAL_POSITRONIC="true")
    for kind in ["DATA", "CONFIG", "STATE", "CACHE"]:
        environment[f"XDG_{kind}_HOME"] = str(home / "runtime" / kind.lower())
    environment["TMPDIR"] = str(home / "runtime/tmp")
    Path(environment["TMPDIR"]).mkdir(parents=True)
    disposed = set()

    def helper(action, directory=None, success=True, custom_manifest=None):
        result = subprocess.run([str(args.bun), str(HELPER), action, str(custom_manifest or manifest_path),
                                 *([str(directory)] if directory else [])], cwd=PACKAGE, env=environment,
                                capture_output=True, text=True, timeout=90)
        if not success:
            assert result.returncode != 0, "Cleanup failure was silently accepted"
            return
        assert result.returncode == 0, result.stderr[-4000:]
        if action == "dispose":
            disposed.add(str(directory))
        return json.loads(result.stdout)

    helper("setup")
    log = (root / "authority.log").open("w")
    server = subprocess.Popen([str(args.bun), str(HELPER), "serve", str(manifest_path)], cwd=root / "server-cwd",
                              env=environment, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=log, text=True)
    manifest["authorityPID"] = server.pid
    manifest_path.write_text(json.dumps(manifest, indent=2))
    messages = queue.Queue()

    def output():
        for line in server.stdout:
            if line.startswith("@fixture "):
                messages.put(json.loads(line.removeprefix("@fixture ")))
            else:
                log.write(line)
                log.flush()

    threading.Thread(target=output, daemon=True).start()
    clients = []
    contexts = []
    observations = []

    class Proxy(http.server.BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.0"

        def log_message(self, *_):
            pass

        def do_GET(self):
            self.forward()

        def do_POST(self):
            self.forward()

        def forward(self):
            observations.append({"path": self.path, "directory": self.headers.get("x-opencode-directory")})
            connection = http.client.HTTPConnection("127.0.0.1", port, timeout=65)
            try:
                connection.request(self.command, self.path, body=self.rfile.read(int(self.headers.get("Content-Length", "0"))),
                                   headers={key: value for key, value in self.headers.items() if key.lower() not in ["host", "connection"]})
                response = connection.getresponse()
                self.send_response(response.status)
                for key, value in response.getheaders():
                    if key.lower() not in ["transfer-encoding", "connection"]:
                        self.send_header(key, value)
                self.end_headers()
                while chunk := response.read1(65536):
                    self.wfile.write(chunk)
                    self.wfile.flush()
            except (OSError, http.client.HTTPException):
                pass
            finally:
                connection.close()

    proxy = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Proxy)
    proxy.daemon_threads = True
    threading.Thread(target=proxy.serve_forever, daemon=True).start()
    settings = json.loads(config.read_text())
    settings["port"] = proxy.server_port
    config.write_text(json.dumps(settings))

    def call():
        server.stdin.write("call\n")
        server.stdin.flush()
        assert messages.get(timeout=20) == {"called": True}

    def request(path, directory):
        request = urllib.request.Request(manifest["endpoint"] + path + "?" + urllib.parse.urlencode({"directory": str(directory)}),
                                         headers={"Authorization": "Basic " + base64.b64encode(f'opencode:{manifest["password"]}'.encode()).decode()})
        with urllib.request.urlopen(request, timeout=60) as response:
            return json.load(response)

    def attach(directory=None, cwd="caller-one", options=None):
        master, slave = pty.openpty()
        fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack("HHHH", 32, 120, 0, 0))
        child = subprocess.Popen([str(launcher), *([str(directory)] if directory else []), *(options or [])],
                                 cwd=root / cwd, env=environment, stdin=slave, stdout=slave, stderr=slave)
        os.close(slave)
        clients.append((child, master))
        transcript = bytearray()
        deadline = time.monotonic() + 45
        while time.monotonic() < deadline:
            if b"Ask anything" in transcript or b"Send a message" in transcript:
                break
            assert child.poll() is None, f"TUI exited {child.returncode}: {transcript[-1800:]!r}"
            if select.select([master], [], [], 0.1)[0]:
                transcript.extend(os.read(master, 65536))
        else:
            raise AssertionError(f"TUI did not render: {transcript[-1800:]!r}")
        (root / f"tui-{len(clients)}.ansi").write_bytes(transcript)
        return child, master

    def detach(client, interrupt=False):
        child, master = client
        if child.poll() is not None:
            return
        if interrupt:
            child.kill()
        else:
            os.write(master, b"\x03\x03")
        deadline = time.monotonic() + 15
        while child.poll() is None and time.monotonic() < deadline:
            if select.select([master], [], [], 0.1)[0]:
                try:
                    os.read(master, 65536)
                except OSError:
                    break
        child.wait(timeout=5)
        assert interrupt or child.returncode == 0, f"TUI exit code {child.returncode}"

    def inventory(directory):
        value = helper("inventory", directory)
        assert len(value["containers"]) == len(value["records"]) == 6, value
        assert {item["container"] for item in value["containers"]} == {item["container"] for item in value["records"]}
        return value

    checks = []
    def interrupted(*_):
        raise InterruptedError("Fixture interrupted; finalizing owned contexts")

    signal.signal(signal.SIGTERM, interrupted)
    try:
        assert messages.get(timeout=90)["ready"] is True, "Authority failed readiness"
        original = inventory(home)
        call()
        first = attach()
        second = attach(cwd="caller-two")
        assert inventory(home) == original
        detach(first)
        assert second[0].poll() is None
        call()
        detach(second)
        checks.append("default and simultaneous reattach reuse six CIDs; remaining client and cached MCP tool functional")
        for index in range(3):
            directory = root / f"temporary-{index}"
            directory.mkdir()
            contexts.append(directory)
            client = attach(directory)
            assert request("/path", directory)["directory"] == str(directory)
            request("/mcp", directory)
            inventory(directory)
            if index == 2:
                try:
                    client[0].wait(timeout=0.05)
                except subprocess.TimeoutExpired:
                    pass
                else:
                    raise AssertionError("Client must still be running at the synthetic deadline")
            detach(client, interrupt=index == 2)
            inventory(directory)  # Detach intentionally retains the shared instance.
            if index == 1:
                broken = root / "unavailable.json"
                broken.write_text(json.dumps({**manifest, "endpoint": "http://127.0.0.1:1"}))
                helper("dispose", directory, success=False, custom_manifest=broken)
                inventory(directory)
            with concurrent.futures.ThreadPoolExecutor() as executor:
                cleanup = executor.submit(helper, "dispose", directory)
                call()
                cleanup.result()
            assert inventory(home) == original
            call()
        checks.append("three temporary TUI contexts: Ctrl-C, failed teardown retry and client timeout/SIGKILL; zero leftovers; A unchanged")
        failure = root / "assertion-failure"
        failure.mkdir()
        contexts.append(failure)
        try:
            request("/mcp", failure)
            inventory(failure)
            raise AssertionError("synthetic assertion after connection")
        except AssertionError as cause:
            assert str(cause) == "synthetic assertion after connection"
        finally:
            helper("dispose", failure)
        assert inventory(home) == original
        call()
        checks.append("assertion after connection executes context finalizer and preserves A")
        parallel = [root / "parallel-b", root / "parallel-c"]
        for directory in parallel:
            directory.mkdir()
            contexts.append(directory)
            request("/mcp", directory)
            inventory(directory)
        with concurrent.futures.ThreadPoolExecutor() as executor:
            futures = [executor.submit(helper, "dispose", directory) for directory in parallel]
            call()
            for future in futures:
                future.result()
        assert inventory(home) == original
        call()
        checks.append("concurrent B/C disposal preserves persistent A")
        for invalid in ["invalid-json", "missing-owner", "unreadable-owner"]:
            run = home / "mcp/executions/11111111-1111-4111-8111-111111111111"
            run.mkdir()
            owner = run / "owner.json"
            if invalid != "missing-owner":
                owner.write_text("invalid JSON")
                if invalid == "unreadable-owner":
                    owner.chmod(0)
            helper("clean", contexts[0], success=False)
            if owner.exists():
                owner.chmod(0o600)
                owner.unlink()
            run.rmdir()
        broken = root / "unavailable-engine.json"
        broken.write_text(json.dumps({**manifest, "dockerContext": "positronic-missing-fixture-context"}))
        helper("clean", contexts[0], success=False, custom_manifest=broken)
        checks.append("invalid, missing, unreadable records and unavailable Engine fail visibly")
        paths = [item for item in observations if urllib.parse.urlsplit(item["path"]).path == "/path"]
        assert len(paths) >= 5, observations
        expected = [str(home), str(home), *(str(directory) for directory in contexts[:3])]
        actual = [urllib.parse.parse_qs(urllib.parse.urlsplit(item["path"]).query).get("directory", [item["directory"]])[0] for item in paths]
        assert actual == expected, actual
        checks.append("real TUI /path HTTP requests carry the configured or explicit directory")
    finally:
        for client in clients:
            detach(client, interrupt=True)
            os.close(client[1])
        failures = []
        for directory in [*contexts, home]:
            if str(directory) in disposed:
                continue
            try:
                helper("dispose", directory)
            except (AssertionError, subprocess.SubprocessError) as cause:
                failures.append(str(cause))
        if failures:
            raise AssertionError(f"Cleanup failed; retain live authority and manifest at {root}: {failures}")
        if server.poll() is None:
            server.stdin.write("stop\n")
            server.stdin.flush()
            server.wait(timeout=30)
        assert server.returncode == 0, f"Authority failed; inspect {root}"
        helper("clean", home)
        assert not list((home / "mcp/executions").iterdir())
        proxy.shutdown()
        log.close()
    result = dict(result="pass", fixture=str(root), release=str(args.release), checks=checks,
                  contexts=len(contexts) + 1, finalContainers=0, finalRecords=0, providerCalls=0)
    (root / "result.json").write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
