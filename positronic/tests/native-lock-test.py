#!/usr/bin/env python3
"""Real /proc identity regression coverage for the native installer."""
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import unittest

sys.dont_write_bytecode = True

sys.path.insert(0, str(Path(__file__).parents[1] / "scripts"))
from positronic_native_diagnostics import DiagnosticError
from positronic_native_lock import activation_permit, lifecycle_lock, owner_is_dead


class NativeLockTest(unittest.TestCase):
    def test_supervisor_admission(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            lock = root / ".install.lock"
            pending = root / ".install-pending"
            removing = root / ".uninstall-pending"

            def attempt(expected=None):
                result = subprocess.run(
                    [sys.executable, "-B", "-c",
                     "from pathlib import Path\nfrom sys import argv\n"
                     "from positronic_native_lock import supervisor_admission\n"
                     "with supervisor_admission(*map(Path, argv[1:])): print('admitted')",
                     lock, pending, removing], capture_output=True, text=True,
                    env=dict(os.environ, PYTHONPATH=sys.path[0]), timeout=5,
                )
                if expected:
                    self.assertNotEqual(result.returncode, 0)
                    self.assertIn(expected, result.stderr)
                else:
                    self.assertEqual(result.stdout.strip(), "admitted", result.stderr)

            attempt()
            identity = lock.stat()
            with lifecycle_lock(lock):
                attempt("Another lifecycle operation")
                pending.touch()
                with activation_permit(lock):
                    attempt()
                    removing.touch()
                    attempt("Resume the interrupted removal")
                    removing.unlink()
            attempt("Reconcile the interrupted installation")
            pending.unlink()
            attempt()
            self.assertTrue(os.path.samestat(identity, lock.stat()))

    def test_identity(self):
        stat = Path(f"/proc/{os.getpid()}/stat").read_text()
        owner = dict(pid=os.getpid(), host=socket.gethostname(),
                     boot=Path("/proc/sys/kernel/random/boot_id").read_text().strip(),
                     start=stat[stat.rfind(")") + 2:].split()[19])
        cases = [
            (owner, False),
            (dict(owner, boot="previous-boot"), True),
            (dict(owner, start=str(int(owner["start"]) + 1)), True),
            (dict(pid=owner["pid"], host=owner["host"]), False),
            (dict(owner, host="foreign-host", boot="previous-boot"), False),
            (dict(owner, boot="previous-boot", start=""), False),
            (dict(owner, boot="previous-boot", start="unknown"), False),
            (dict(owner, pid=True), False),
            (None, False),
        ]
        child = subprocess.Popen(["sleep", "60"])
        child.terminate()
        child.wait()
        cases.append((dict(pid=child.pid, host=owner["host"]), True))
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "owner.json"
            self.assertFalse(owner_is_dead(path))
            for value, expected in cases:
                with self.subTest(value=value):
                    path.write_text(json.dumps(value))
                    self.assertEqual(owner_is_dead(path), expected)
            path.write_text("{")
            self.assertFalse(owner_is_dead(path))

    def test_symlink_lock_is_refused(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            target = root / "other"
            target.write_text("x")
            lock = root / "installation.lock"
            lock.symlink_to(target)
            with self.assertRaises(DiagnosticError):
                with lifecycle_lock(lock):
                    pass
            self.assertEqual(target.read_text(), "x")


if __name__ == "__main__":
    unittest.main()
