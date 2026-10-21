#!/usr/bin/env python3
"""Host-independent checks; no Docker, systemd mutation, or real state access."""
import importlib.util
import json
import os
from pathlib import Path
import sqlite3
import stat
import sys
import tempfile
import unittest

sys.dont_write_bytecode = True
SCRIPT = Path(__file__).resolve().parents[1] / 'scripts/positronic-core-proof.py'
spec = importlib.util.spec_from_file_location('proof', SCRIPT)
proof = importlib.util.module_from_spec(spec)
spec.loader.exec_module(proof)


class ProofTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory(prefix='positronic-f402-contract-')
        self.old_root, self.old_env = proof.ROOT, proof.ENV
        proof.ROOT = Path(self.directory.name)
        proof.ENV = proof.ROOT / 'compose.env'
        self.settings = {'POSITRONIC_IMAGE': 'sha256:' + 'a' * 64, 'POSITRONIC_UID': '1000',
            'POSITRONIC_GID': '1000', 'POSITRONIC_OCI_HOME': str(proof.HOME),
            'POSITRONIC_OCI_STATE': str(proof.STATE), 'POSITRONIC_PROJECT_SOURCE': '/home/bill/Projects/cevap-unesp',
            'POSITRONIC_OCI_PASSWORD_FILE': '/home/bill/.config/positronic/server-password', 'POSITRONIC_HOST_PORT': '14096'}

    def tearDown(self):
        proof.ROOT, proof.ENV = self.old_root, self.old_env
        self.directory.cleanup()

    def config(self):
        proof.ENV.write_text(''.join(f'{key}={value}\n' for key, value in self.settings.items()))

    def test_mapping_is_exact_and_image_id_is_immutable(self):
        self.config()
        self.assertEqual(proof.configuration(), self.settings)
        for key, value in [('POSITRONIC_IMAGE', 'positronic:latest'), ('POSITRONIC_UID', '10001'),
                           ('POSITRONIC_OCI_STATE', '/tmp/other'), ('POSITRONIC_PROJECT_SOURCE', '/home/bill'),
                           ('POSITRONIC_HOST_PORT', '4096')]:
            with self.subTest(key=key):
                original = self.settings[key]
                self.settings[key] = value
                self.config()
                with self.assertRaises(proof.Failure):
                    proof.configuration()
                self.settings[key] = original

    def test_duplicate_or_extra_compose_settings_are_rejected(self):
        self.config()
        with proof.ENV.open('a') as stream:
            stream.write('POSITRONIC_UID=1000\n')
        with self.assertRaises(proof.Failure):
            proof.configuration()
        self.settings['DOCKER_HOST'] = 'tcp://elsewhere'
        self.config()
        with self.assertRaises(proof.Failure):
            proof.configuration()

    def test_failures_preserve_specific_exit_codes_and_private_diagnostics(self):
        for code in [69, 73, 78]:
            with self.subTest(code=code), self.assertRaises(proof.Failure) as result:
                proof.run(['/bin/sh', '-c', f'echo private-diagnostic >&2; exit {code}'])
            self.assertEqual(result.exception.code, code)
            self.assertNotIn('private-diagnostic', str(result.exception))
            evidence = proof.ROOT / 'last-command-error.json'
            self.assertEqual(evidence.stat().st_mode & 0o777, 0o600)
            self.assertIn('private-diagnostic', proof.load(evidence)['stderr'])

    def test_engine_environment_ignores_shell_context(self):
        self.assertEqual(proof.environment()['DOCKER_HOST'], 'unix:///var/run/docker.sock')
        self.assertNotIn('DOCKER_CONTEXT', proof.environment())
        self.assertIn('--host', proof.compose('ps'))
        self.assertIn('--env-file', proof.compose('ps'))
        self.assertNotIn('down', proof.compose('stop', 'agent'))

    def test_state_ancestor_and_descendant_mounts_block_exclusivity(self):
        for source in ['/', '/home/bill', '/home/bill/.positronic', '/home/bill/.positronic/memory']:
            self.assertTrue(proof.overlaps(source))
        for source in ['/home/bill/.positronic-other', '/home/bill/Projects', '/tmp']:
            self.assertFalse(proof.overlaps(source))

    def test_boot_evidence_requires_new_boot_matching_invocation_and_early_activation(self):
        before = {'bootId': 'old'}
        status = {'ActiveState': 'active', 'UnitFileState': 'enabled', 'InvocationID': 'invocation',
                  'ActiveEnterTimestampMonotonic': '100'}
        receipt = {'bootId': 'new', 'invocationId': 'invocation'}
        proof.validate_boot(before, status, receipt, 'new', '200')
        for boot, current, ready, target in [
            ('old', status, receipt, '200'),
            ('new', {**status, 'UnitFileState': 'disabled'}, receipt, '200'),
            ('new', status, {**receipt, 'invocationId': 'another'}, '200'),
            ('new', status, {**receipt, 'bootId': 'old'}, '200'),
            ('new', {**status, 'ActiveEnterTimestampMonotonic': '201'}, receipt, '200'),
            ('new', status, receipt, '0'),
        ]:
            with self.subTest(boot=boot, current=current, ready=ready, target=target):
                with self.assertRaises(proof.Failure):
                    proof.validate_boot(before, current, ready, boot, target)

    def test_host_restore_verifier_checks_metadata_bytes_archive_and_sqlite_read_only(self):
        backup = Path(self.directory.name) / 'backup'
        restore = backup / 'restore'
        restore.mkdir(parents=True)
        db = sqlite3.connect(restore / 'state.sqlite')
        db.execute('create table proof (value text)')
        db.execute("insert into proof values ('preserved')")
        db.commit()
        db.close()
        note = restore / 'identity.md'
        note.write_text('preserved bytes')
        note.chmod(0o600)
        link = restore / 'identity-current'
        link.symlink_to('identity.md')
        entries = []
        for path in [restore, restore / 'state.sqlite', note, link]:
            info = path.lstat()
            entry = {'path': '.' if path == restore else path.name,
                     'type': 'symlink' if path.is_symlink() else 'directory' if path.is_dir() else 'file',
                     'uid': info.st_uid, 'gid': info.st_gid, 'mode': info.st_mode & 0o7777}
            if not path.is_symlink() and path.is_file():
                entry['size'] = info.st_size
                entry['sha256'] = proof.digest(path)
            if path.is_symlink():
                entry['link'] = os.readlink(path)
            entries.append(entry)
        (backup / 'manifest-before.json').write_text(json.dumps(entries))
        archive = backup / 'state.tar.gz'
        archive.write_bytes(b'fixture archive')
        proof.save(backup / 'snapshot-summary.json', {'archiveSha256': proof.digest(archive)})
        result = proof.verify_restore_host(backup)
        self.assertTrue(result['verified'])
        self.assertTrue(result['sqlitePassed'])
        self.assertEqual([item['result'] for item in result['databases']], ['ok'])

        note.write_text('modified bytes')
        with self.assertRaises(proof.Failure):
            proof.verify_restore_host(backup)
        self.assertIn('bytes', [item['field'] for item in proof.load(backup / 'host-restore-verification.json')['differences']])
        self.assertTrue(stat.S_ISDIR(restore.lstat().st_mode))


if __name__ == '__main__':
    unittest.main()
