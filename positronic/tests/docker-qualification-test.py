#!/usr/bin/env python3
import hashlib
import importlib.util
import json
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import unittest
from types import SimpleNamespace
from unittest.mock import patch

sys.dont_write_bytecode = True
script = Path(__file__).resolve().parents[1] / 'scripts/positronic-docker-qualification.py'
spec = importlib.util.spec_from_file_location('qualification', script)
qualification = importlib.util.module_from_spec(spec)
spec.loader.exec_module(qualification)


class QualificationTest(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)
        self.sock = socket.socket(socket.AF_UNIX)
        self.sock.bind(str(self.root / 'engine.sock'))
        self.addCleanup(self.temporary.cleanup)
        self.addCleanup(self.sock.close)
        self.deployment = self.root / 'compose.json'
        self.deployment.write_text(json.dumps({'name': 'fixture', 'services': {'agent-server': {}}}))
        self.record = {'dirty': False, 'imageId': 'sha256:' + 'a' * 64, 'commit': 'commit', 'sourceTree': 'tree',
                       'arguments': {'POSITRONIC_VERSION': '1'}}
        self.write_record()
        self.args = SimpleNamespace(socket=self.root / 'engine.sock', engine='engine-id', deployment=self.deployment,
                                    release=self.root, timeout=1)

    def write_record(self):
        data = json.dumps(self.record).encode()
        (self.root / 'build-record.json').write_bytes(data)
        (self.root / 'release.json').write_text(json.dumps({'imageId': self.record['imageId'], 'sourceCommit': 'commit',
            'sourceTree': 'tree', 'version': '1', 'buildRecord': 'sha256:' + hashlib.sha256(data).hexdigest()}))

    @patch.object(qualification.subprocess, 'run')
    def test_preflight_is_read_only_and_selects_engine(self, run):
        run.return_value = SimpleNamespace(returncode=0, stdout='engine-id\n')
        before = {p.name: p.read_bytes() for p in self.root.iterdir() if p.is_file()}
        results = qualification.run_preflight(self.args)
        self.assertEqual([item['status'] for item in results], ['passed'] * 3)
        self.assertEqual(run.call_count, 1)
        self.assertEqual(run.call_args.args[0], ['docker', '--host', 'unix://' + str(self.args.socket), 'info', '--format', '{{.ID}}'])
        self.assertNotIn('DOCKER_CONTEXT', run.call_args.kwargs['env'])
        self.assertEqual(before, {p.name: p.read_bytes() for p in self.root.iterdir() if p.is_file()})

    @patch.object(qualification.subprocess, 'run')
    def test_timeout_is_blocked_and_never_retried(self, run):
        run.side_effect = subprocess.TimeoutExpired('docker', 1)
        self.assertEqual(qualification.run_preflight(self.args)[0]['status'], 'blocked')
        self.assertEqual(run.call_count, 1)

    @patch.object(qualification.subprocess, 'run')
    def test_wrong_engine_fails(self, run):
        run.return_value = SimpleNamespace(returncode=0, stdout='another-engine')
        self.assertEqual(qualification.run_preflight(self.args)[0]['status'], 'failed')

    def test_manifest_detects_tampering_and_dirty_build(self):
        (self.root / 'build-record.json').write_text('{}')
        with self.assertRaisesRegex(ValueError, 'digest mismatch'):
            qualification.check_release(self.root)
        self.record['dirty'] = True
        self.write_record()
        with self.assertRaisesRegex(ValueError, 'clean acceptance'):
            qualification.check_release(self.root)

    def test_executor_identity_cannot_be_added_to_manifest(self):
        manifest = json.loads((self.root / 'release.json').read_text())
        manifest['hostExecutor'] = {'digest': 'sha256:' + 'b' * 64, 'version': '1'}
        (self.root / 'release.json').write_text(json.dumps(manifest))
        with self.assertRaisesRegex(ValueError, 'host executor identity'):
            qualification.check_release(self.root)

    @patch.object(qualification.subprocess, 'run')
    def test_missing_dependencies_are_blocked(self, run):
        run.side_effect = FileNotFoundError()
        self.deployment.unlink()
        (self.root / 'release.json').unlink()
        self.assertEqual([r['status'] for r in qualification.run_preflight(self.args)], ['blocked'] * 3)


if __name__ == '__main__':
    unittest.main()
