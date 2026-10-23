#!/usr/bin/env python3
"""Real /proc identity regression coverage for the native installer."""
import importlib.util
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import unittest

sys.dont_write_bytecode = True

spec = importlib.util.spec_from_file_location("installer", Path(__file__).parents[1] / "scripts/positronic-native-install.py")
installer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(installer)


class NativeLockTest(unittest.TestCase):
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
            self.assertFalse(installer.owner_is_dead(path))
            for value, expected in cases:
                with self.subTest(value=value):
                    path.write_text(json.dumps(value))
                    self.assertEqual(installer.owner_is_dead(path), expected)
            path.write_text("{")
            self.assertFalse(installer.owner_is_dead(path))


if __name__ == "__main__":
    unittest.main()
