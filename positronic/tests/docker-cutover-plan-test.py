#!/usr/bin/env python3
import hashlib
import importlib.util
import json
import os
import subprocess
from pathlib import Path
import sys
import tempfile
import unittest

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('cutover', Path(__file__).resolve().parents[1] / 'scripts/positronic-docker-cutover-plan.py')
cutover = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cutover)


class CutoverTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.config = self.root / 'config.json'
        self.socket = self.root / 'docker.sock'
        self.previous = self.root / 'previous.json'
        self.record = {'dirty': False, 'imageId': 'sha256:' + 'a' * 64, 'commit': 'commit', 'sourceTree': 'tree', 'arguments': {'POSITRONIC_VERSION': '1'}}
        data = json.dumps(self.record).encode()
        (self.root / 'build-record.json').write_bytes(data)
        (self.root / 'release.json').write_text(json.dumps({'imageId': self.record['imageId'], 'buildRecord': 'sha256:' + hashlib.sha256(data).hexdigest(),
            'sourceCommit': 'commit', 'sourceTree': 'tree', 'version': '1'}))
        self.config.write_text(json.dumps({'candidateDirectory': str(self.root), 'socket': str(self.socket), 'target': 'agent'}))
        self.config.chmod(0o600)
        self.previous.write_text(json.dumps({'release': 'sha256:' + 'b' * 64, 'config': 'sha256:' + 'c' * 64}))

    def prepare(self):
        return cutover.prepare(self.config, self.root, self.previous, self.socket, 'engine', 'agent')

    def test_plan_binds_candidate_and_previous_without_effects(self):
        before = {p.name: p.read_bytes() for p in self.root.iterdir()}
        plan = self.prepare()
        self.assertEqual(plan['request']['candidate']['imageId'], self.record['imageId'])
        self.assertEqual(plan['request']['previous'], json.loads(self.previous.read_text()))
        self.assertIn('exactly once', plan['prompt'])
        self.assertEqual(plan['scope'], 'prepared only')
        self.assertEqual(before, {p.name: p.read_bytes() for p in self.root.iterdir()})

    def test_invalid_previous_or_configuration_is_rejected(self):
        self.previous.write_text(json.dumps({'release': 'latest', 'config': 'sha256:' + 'c' * 64}))
        with self.assertRaisesRegex(ValueError, 'previous'):
            self.prepare()
        self.previous.write_text(json.dumps({'release': 'sha256:' + 'b' * 64, 'config': 'sha256:' + 'c' * 64}))
        self.config.chmod(0o644)
        with self.assertRaisesRegex(ValueError, 'private'):
            self.prepare()
        self.config.chmod(0o600)
        self.config.write_text(json.dumps({'candidateDirectory': str(self.root / 'other'), 'socket': str(self.socket), 'target': 'agent'}))
        with self.assertRaisesRegex(ValueError, 'candidate directory'):
            self.prepare()

    def test_cli_writes_private_exclusive_plan(self):
        output = self.root / 'plan.json'
        command = [sys.executable, str(Path(cutover.__file__)), '--config', str(self.config), '--release', str(self.root),
                   '--previous', str(self.previous), '--socket', str(self.socket), '--engine', 'engine', '--target', 'agent', '--output', str(output)]
        first = subprocess.run(command, capture_output=True, text=True)
        self.assertEqual(first.returncode, 0, first.stderr)
        original = output.read_bytes()
        self.assertEqual(output.stat().st_mode & 0o777, 0o600)
        self.assertEqual(json.loads(original)['scope'], 'prepared only')
        second = subprocess.run(command, capture_output=True, text=True)
        self.assertNotEqual(second.returncode, 0)
        self.assertEqual(output.read_bytes(), original)

    def test_executor_requires_artifact_and_tampering_fails(self):
        self.config.write_text(json.dumps({'candidateDirectory': str(self.root), 'socket': str(self.socket), 'target': 'executor'}))
        with self.assertRaisesRegex(ValueError, 'executor artifact'):
            cutover.prepare(self.config, self.root, self.previous, self.socket, 'engine', 'executor')
        (self.root / 'build-record.json').write_text('{}')
        with self.assertRaisesRegex(ValueError, 'digest mismatch'):
            cutover.prepare(self.config, self.root, self.previous, self.socket, 'engine', 'executor')


if __name__ == '__main__':
    unittest.main()
