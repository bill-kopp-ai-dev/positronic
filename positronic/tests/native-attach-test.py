#!/usr/bin/env python3
"""Exercise the generated launcher and native preflight/exec in isolated subprocesses."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shlex
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "positronic/scripts"))
spec = importlib.util.spec_from_file_location("native_install", ROOT / "positronic/scripts/positronic-native-install.py")
installer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(installer)


class NativeAttach(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix="positronic-native-attach-")
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.home = self.root / "custom global home"
        self.home.mkdir(mode=0o700)
        self.caller = self.root / "caller"
        self.caller.mkdir()
        (self.caller / "relative project").mkdir()
        self.binary = self.root / "capture"
        self.binary.write_text('''#!/usr/bin/python3
import json, os, sys
print(json.dumps({"argv": sys.argv[1:], "cwd": os.getcwd(), "home": os.environ["POSITRONIC_HOME"],
                  "passwordSet": bool(os.environ.get("OPENCODE_SERVER_PASSWORD"))}))
''')
        self.binary.chmod(0o755)
        self.password = self.root / "password"
        self.password.write_text("fixture-private-password\n")
        self.password.chmod(0o600)
        self.config = self.root / "native.json"
        self.settings = dict(home=str(self.home), projects=str(self.root), binary=str(self.binary),
                             release=str(self.root), passwordFile=str(self.password),
                             opencodeConfig=str(self.root / "opencode.json"), docker="/usr/bin/docker",
                             sha256=hashlib.sha256(self.binary.read_bytes()).hexdigest(),
                             profile="standalone", cli=str(self.root / "cli"), port=4137)
        self.write_config()
        self.invocation = [sys.executable, str(ROOT / "positronic/scripts/positronic-serve-native.py"), str(self.config)]
        self.launcher = self.root / "positronic"
        self.launcher.write_text(installer.render_launcher(shlex.join(self.invocation)))
        self.launcher.chmod(0o755)
        self.environment = dict(os.environ, HOME=str(self.root))

    def write_config(self):
        self.config.write_text(json.dumps(self.settings))
        self.config.chmod(0o600)

    def invoke(self, arguments, launcher=False, cwd=None, success=True):
        result = subprocess.run([str(self.launcher), *arguments] if launcher else [*self.invocation, "attach", *arguments],
                                cwd=cwd or self.caller, env=self.environment, capture_output=True, text=True, timeout=10)
        self.assertNotIn("fixture-private-password", result.stdout + result.stderr)
        self.assertEqual(result.returncode, 0 if success else 78, result.stderr)
        return json.loads(result.stdout) if success else result

    def test_launcher_default_from_distinct_working_directories(self):
        for cwd in [self.root, self.caller]:
            with self.subTest(cwd=cwd):
                value = self.invoke([], launcher=True, cwd=cwd)
                self.assertEqual(value["argv"], ["attach", "http://127.0.0.1:4137", "--dir", str(self.home)])
                self.assertEqual(value["home"], str(self.home))
                self.assertTrue(value["passwordSet"])

    def test_launcher_relative_directory_and_extra_options(self):
        value = self.invoke(["relative project", "--mini", "--continue"], launcher=True)
        self.assertEqual(value["argv"], ["attach", "http://127.0.0.1:4137", "--dir",
                                        str(self.caller / "relative project"), "--mini", "--continue"])

    def test_explicit_directory_forms(self):
        for arguments, expected in [
            (["--dir", str(self.caller)], ["--dir", str(self.caller)]),
            (["--dir=relative project"], ["--dir=" + str(self.caller / "relative project")]),
            (["--mini", "--dir", "relative project", "--session", "ses_fixture", "--fork"],
             ["--mini", "--dir", str(self.caller / "relative project"), "--session", "ses_fixture", "--fork"]),
        ]:
            with self.subTest(arguments=arguments):
                value = self.invoke(arguments)
                self.assertEqual(value["argv"], ["attach", "http://127.0.0.1:4137", *expected])

    def test_separator_does_not_supply_directory(self):
        value = self.invoke(["--mini", "--", "--dir", "ignored"])
        self.assertEqual(value["argv"][2:4], ["--dir", str(self.home)])
        self.assertEqual(value["argv"][4:], ["--mini", "--", "--dir", "ignored"])

    def test_invalid_directories_fail_before_exec(self):
        for arguments in [["--dir"], ["--dir", "--mini"], ["--dir", "-c"], ["--dir="], ["--dir", ""],
                          ["--dir", "missing"], ["--dir", str(self.password)], ["--no-dir"],
                          ["--dir", str(self.caller), "--dir", str(self.home)]]:
            with self.subTest(arguments=arguments):
                self.invoke(arguments, success=False)

    def test_interactive_flags_without_a_directory(self):
        for flags in (["--mini", "--continue"], ["--session=ses_fixture"], ["--dir", "relative project"]):
            with self.subTest(flags=flags):
                self.assertEqual(self.invoke(flags, launcher=True), self.invoke(flags))

    def test_cli_passthrough(self):
        for arguments in [["--version"], ["mcp", "server", "list"],
                          ["attach", "http://remote:4096", "--dir", "remote/path"]]:
            self.assertEqual(self.invoke(arguments, launcher=True)["argv"], arguments)

    def test_standalone_refuses_unreconciled_mcp_execution_without_registry(self):
        pending = self.home / "mcp/executions/pending"
        pending.mkdir(parents=True)
        (pending / "owner.json").write_text("{}")
        self.invoke([], launcher=True, success=False)
        self.assertTrue((pending / "owner.json").exists())

    def test_preflight_rejects_invalid_config_and_hash(self):
        self.config.chmod(0o644)
        self.invoke([], success=False)
        self.settings["sha256"] = "0" * 64
        self.write_config()
        self.invoke([], success=False)

    def bind_socket(self, path, private):
        previous = os.umask(0o077 if private else 0)
        try:
            listener = socket.socket(socket.AF_UNIX)
            try:
                listener.bind(str(path))
            finally:
                listener.close()
        finally:
            os.umask(previous)

    def docker_bridge(self, private_executor=True, executor_present=True):
        docker = self.root / "docker"
        docker.write_text("#!" + sys.executable + "\n"
                          "import sys\n"
                          "if sys.argv[1:] == ['info', '--format', '{{.ID}}']:\n"
                          "    print('fixture-engine')\n"
                          "    raise SystemExit(0)\n"
                          "raise SystemExit(1)\n")
        docker.chmod(0o755)
        endpoint = self.root / "docker.sock"
        self.bind_socket(endpoint, private=True)
        token = self.root / "executor-token"
        token.write_text("fixture-token\n")
        token.chmod(0o600)
        self.executor_path = self.root / "executor.sock"
        if executor_present:
            self.bind_socket(self.executor_path, private=private_executor)
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            port = probe.getsockname()[1]
        self.settings.update(profile="docker", docker=str(docker), engine="fixture-engine",
                             dockerHost="unix://" + str(endpoint), port=port,
                             bridge={"socket": str(self.executor_path), "tokenFile": str(token)})
        self.write_config()
        environment = dict(self.environment)
        for key in ("DOCKER_HOST", "DOCKER_CONTEXT", "DOCKER_TLS", "DOCKER_TLS_VERIFY",
                    "DOCKER_CERT_PATH", "POSITRONIC_MCP_DOCKER_BACKEND"):
            environment.pop(key, None)
        return environment

    def test_cli_rejects_a_missing_or_public_executor_socket(self):
        environment = self.docker_bridge(executor_present=False)
        started = time.monotonic()
        missing = subprocess.run([*self.invocation, "cli", "--version"], cwd=self.caller, env=environment,
                                 capture_output=True, text=True, timeout=10)
        self.assertEqual(missing.returncode, 78, missing.stderr)
        self.assertIn("executor socket is not ready", missing.stderr)
        self.assertLess(time.monotonic() - started, 2)
        self.bind_socket(self.executor_path, private=False)
        started = time.monotonic()
        public = subprocess.run([*self.invocation, "cli", "--version"], cwd=self.caller, env=environment,
                                capture_output=True, text=True, timeout=10)
        self.assertEqual(public.returncode, 78, public.stderr)
        self.assertIn("private Unix socket", public.stderr)
        self.assertLess(time.monotonic() - started, 2)

    def test_serve_waits_for_the_executor_socket(self):
        environment = self.docker_bridge(executor_present=False)

        def appear():
            time.sleep(.4)
            self.bind_socket(self.executor_path, private=True)

        threading.Thread(target=appear).start()
        result = subprocess.run([*self.invocation, "serve"], cwd=self.caller, env=environment,
                                capture_output=True, text=True, timeout=15)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(result.stdout)["argv"][:3], ["serve", "--hostname", "127.0.0.1"])
        self.assertNotIn("fixture-token", result.stdout + result.stderr)

    def test_pointer_backup_and_rollback_with_authority_stopped(self):
        backup = self.root / "backup"
        backup.mkdir()
        original = self.invoke([], launcher=True)
        installer.snapshot(self.config, backup / "native.json")
        installer.snapshot(self.launcher, backup / "launcher")
        self.settings["sha256"] = "0" * 64
        self.write_config()
        self.invoke([], success=False)
        for source, target in [(backup / "native.json", self.config), (backup / "launcher", self.launcher)]:
            shutil.copy2(source, target)
        self.assertEqual(self.invoke([], launcher=True), original)


if __name__ == "__main__":
    unittest.main()
