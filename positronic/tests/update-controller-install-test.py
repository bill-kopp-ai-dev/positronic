#!/usr/bin/env python3
"""Exercise the controller installer only in an isolated temporary tree."""
import json
import fcntl
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
INSTALL = ROOT / "positronic/scripts/positronic-update-controller-install.py"
BUILD = ROOT / "positronic/scripts/positronic-update-controller-build.py"
BUN = os.environ.get("POSITRONIC_TEST_BUN_1314")


@unittest.skipUnless(BUN, "set POSITRONIC_TEST_BUN_1314 to exercise the pinned bundle")
class InstallTest(unittest.TestCase):
    def test_dry_run_apply_and_validation(self):
        with tempfile.TemporaryDirectory(prefix="positronic-p65- ") as temporary:
            root = Path(temporary)
            home = root / "home"
            release = root / "release"
            helpers = root / "helpers % $safe"
            units = root / "units"
            for path in (home, helpers, units):
                path.mkdir(mode=0o700)
            subprocess.run(["python3", BUILD, "--bun", BUN, "--output", release], check=True, capture_output=True)
            key = root / "key.pem"
            public = root / "public.pem"
            subprocess.run(["openssl", "genpkey", "-algorithm", "ED25519", "-out", key], check=True, capture_output=True)
            subprocess.run(["openssl", "pkey", "-in", key, "-pubout", "-out", public], check=True, capture_output=True)
            config = {
                "schemaVersion": 2, "ledgerDirectory": str(root), "publicKeyPath": str(public),
                "candidateDirectory": str(root), "snapshotDirectory": str(root), "docker": "/usr/bin/docker",
                "socket": "/var/run/docker.sock", "retainedImage": "positronic-update-retained/test:fixture",
                "lockDirectory": str(root), "composeFile": str(root / "compose.json"),
                "projectDirectory": str(root), "barrierDirectory": str(root), "services": ["agent"],
                "releaseServices": ["agent"], "systemctl": "/usr/bin/systemctl", "targetUnit": "agent.service",
                "target": "agent", "controllerUnit": "positronic-update-controller.service",
                "restoreTargets": {"compose.json": str(root / "compose.json"), "agent.unit": str(root / "agent.service"),
                                   "helper": str(root / "agent-helper")},
                "units": [{"name": "agent.service", "fragment": "agent.unit", "dropIns": [],
                           "executables": ["helper"], "configuration": ["compose.json"]}],
            }
            config_path = root / "controller.json"
            config_path.write_text(json.dumps(config))
            config_path.chmod(0o600)
            base = ["python3", str(INSTALL), "--home", str(home), "--bun", BUN, "--release", str(release),
                    "--config", str(config_path), "--helper-directory", str(helpers), "--unit-directory", str(units)]
            def run(*args, ok=True):
                result = subprocess.run([*base, *args], capture_output=True, text=True)
                self.assertEqual(result.returncode == 0, ok, result.stderr)
                return result
            result = run("--dry-run")
            plan = json.loads(result.stdout)
            self.assertIn('Type=simple', plan["unit"])
            self.assertIn('helpers %% $$safe', plan["unit"])
            self.assertFalse(list(helpers.iterdir()))
            self.assertFalse(list(units.iterdir()))
            plan_file = root / "plan.json"
            plan_file.write_text(result.stdout)
            config_path.write_text(json.dumps({**config, "unexpected": True}))
            run("--dry-run", ok=False)
            config_path.write_text(json.dumps({**config, "target": "executor"}))
            run("--apply-plan", str(plan_file), ok=False)
            config_path.write_text(json.dumps(config))
            config_path.chmod(0o644)
            run("--dry-run", ok=False)
            config_path.chmod(0o600)
            (home / "runtime/serve.lock").mkdir(parents=True)
            run("--dry-run", ok=False)
            (home / "runtime/serve.lock").rmdir()
            run("--apply-plan", str(plan_file))
            unit = units / "positronic-update-controller.service"
            helper = helpers / "positronic-update-controller.js"
            self.assertEqual(unit.read_text(), plan["unit"])
            self.assertEqual(helper.read_bytes(), (release / "controller.js").read_bytes())
            run("--dry-run", ok=False)
            env = dict(os.environ, POSITRONIC_UPDATE_CONTROLLER_CONFIG=str(config_path))
            subprocess.run(["/usr/bin/flock", "--exclusive", "--nonblock", str(root / "controller-service.lock"),
                            BUN, helper], env=env, check=True, capture_output=True)
            with (root / "controller-service.lock").open("r+") as held:
                fcntl.flock(held, fcntl.LOCK_EX | fcntl.LOCK_NB)
                blocked = subprocess.run(["/usr/bin/flock", "--exclusive", "--nonblock",
                                          str(root / "controller-service.lock"), BUN, helper], env=env)
                self.assertNotEqual(blocked.returncode, 0)


if __name__ == "__main__":
    unittest.main()
