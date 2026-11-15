#!/usr/bin/env python3
"""Check fixture guards without connecting to a Docker daemon."""
import hashlib
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]


class Guards(unittest.TestCase):
    def test_fixtures_refuse_wrong_engine_without_effects(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            listener = socket.socket(socket.AF_UNIX)
            listener.bind(str(root / 'engine.sock'))
            self.addCleanup(listener.close)
            record = {'dirty': False, 'imageId': 'sha256:' + 'a' * 64}
            data = json.dumps(record).encode()
            (root / 'build-record.json').write_bytes(data)
            (root / 'release.json').write_text(json.dumps({'imageId': record['imageId'], 'buildRecord': 'sha256:' + hashlib.sha256(data).hexdigest()}))
            (root / 'deployment.json').write_text(json.dumps({'name': 'candidate', 'services': {'agent-server': {'image': record['imageId']}}}))
            fake = root / 'docker'
            fake.write_text('#!/bin/sh\nprintf "%s\\n" "$*" >> "$FIXTURE_LOG"\nprintf "other-engine\\n"\n')
            fake.chmod(0o700)
            log = root / 'calls'
            env = dict(os.environ, PATH=str(root) + ':' + os.environ['PATH'], FIXTURE_LOG=str(log), TMPDIR=tmp)
            for fixture in ('docker-access-fixture.py', 'docker-deployment-fixture.py'):
                log.unlink(missing_ok=True)
                result = subprocess.run(['python3', str(ROOT / 'positronic/tests' / fixture), '--socket', str(root / 'engine.sock'),
                                         '--engine', 'expected-engine', '--release', str(root), '--deployment', str(root / 'deployment.json')], capture_output=True, text=True, env=env)
                self.assertNotEqual(result.returncode, 0)
                self.assertEqual(log.read_text().splitlines(), ['info --format {{.ID}}'])


    def test_failed_fixtures_cleanup_only_identified_resources(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            record = {'dirty': False, 'imageId': 'sha256:' + 'a' * 64}
            data = json.dumps(record).encode()
            (root / 'build-record.json').write_bytes(data)
            (root / 'release.json').write_text(json.dumps({'imageId': record['imageId'], 'buildRecord': 'sha256:' + hashlib.sha256(data).hexdigest()}))
            deployment = root / 'deployment.json'
            deployment.write_text(json.dumps({'name': 'candidate', 'services': {'agent-server': {'image': record['imageId']}}}))
            log = root / 'calls'
            docker = root / 'docker'
            docker.write_text("""#!/bin/sh
printf 'docker %s\\n' "$*" >> "$FIXTURE_LOG"
case "$1 $2" in
  'info --format') printf 'expected-engine\\n'; exit 0 ;;
  'build --pull=false') exit 19 ;;
  'image inspect') exit 1 ;;
  'container ls') if [ ! -e "$FIXTURE_REMOVED" ]; then printf 'owned-container\\n'; fi; exit 0 ;;
  'container rm') touch "$FIXTURE_REMOVED"; exit 0 ;;
esac
exit 0
""")
            docker.chmod(0o700)
            python = root / 'python3'
            python.write_text("#!/bin/sh\ncase \"$*\" in *' render') exit 0;; *) exit 19;; esac\n")
            python.chmod(0o700)
            systemctl = root / 'systemctl'
            systemctl.write_text("#!/bin/sh\nprintf 'systemctl %s\\n' \"$*\" >> \"$FIXTURE_LOG\"\nexit 0\n")
            systemctl.chmod(0o700)
            env = dict(os.environ, PATH=str(root) + ':' + os.environ['PATH'], FIXTURE_LOG=str(log),
                       FIXTURE_REMOVED=str(root / 'removed'), TMPDIR=tmp)
            for fixture in ('docker-access-fixture.py', 'docker-deployment-fixture.py'):
                log.unlink(missing_ok=True)
                (root / 'removed').unlink(missing_ok=True)
                command = [sys.executable, str(ROOT / 'positronic/tests' / fixture), '--socket', str(root / 'engine.sock'),
                           '--engine', 'expected-engine', '--release', str(root), '--deployment', str(deployment)]
                if fixture == 'docker-deployment-fixture.py':
                    command.append('--mcp')
                result = subprocess.run(command, capture_output=True, text=True, env=env)
                self.assertNotEqual(result.returncode, 0)
                calls = log.read_text().splitlines()
                self.assertFalse(any('prune' in call for call in calls))
                if fixture == 'docker-access-fixture.py':
                    self.assertTrue(any('container ls -q --filter label=fixture=positronic-p2-' in call for call in calls), calls)
                    self.assertIn('docker container rm -f owned-container', calls)
                    self.assertTrue(any('compose -f ' in call and ' down --remove-orphans' in call for call in calls), calls)
                else:
                    self.assertTrue(any('systemctl --user stop positronic-p2-unit-' in call for call in calls), calls)
                    self.assertTrue(any('label=com.docker.compose.project=positronic-p2-unit-' in call for call in calls), calls)


if __name__ == '__main__':
    unittest.main()
