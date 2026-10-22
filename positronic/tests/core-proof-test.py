#!/usr/bin/env python3
"""Host-independent checks; no Docker, systemd mutation, or real state access."""
import importlib.util
import contextlib
import io
import json
import os
from pathlib import Path
import sqlite3
import stat
import shutil
import subprocess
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


class LifecycleTests(unittest.TestCase):
    """Real files/Git/processes; host commands terminate at explicit fixture adapters."""
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory(prefix='positronic-f402-lifecycle-')
        self.root = Path(self.directory.name)
        spec = importlib.util.spec_from_file_location('isolated_proof', SCRIPT)
        self.p = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.p)
        self.p.ROOT = self.root / 'proofs'
        self.p.ROOT.mkdir()
        self.p.ENV = self.p.ROOT / 'compose.env'
        self.p.HOLD = self.p.ROOT / 'native-writers-paused'
        self.p.NATIVE_DROPIN = self.root / 'native-dropin.conf'
        self.p.NATIVE_LINK = self.root / 'native-enabled-link'
        self.p.PROC = self.root / 'proc'
        self.p.PROC.mkdir()
        self.p.REPO = self.root / 'source'
        self.p.REPO.mkdir()
        for name in self.p.BUNDLE_INPUTS:
            target = self.p.REPO / name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(SCRIPT.parents[2] / name, target)
        self.p.ENV.write_text('POSITRONIC_IMAGE=sha256:' + 'a' * 64 + '\n' +
            'POSITRONIC_UID=1000\nPOSITRONIC_GID=1000\n' +
            'POSITRONIC_OCI_HOME=' + str(self.p.HOME) + '\n' +
            'POSITRONIC_OCI_STATE=' + str(self.p.STATE) + '\n' +
            'POSITRONIC_PROJECT_SOURCE=/home/bill/Projects/cevap-unesp\n' +
            'POSITRONIC_OCI_PASSWORD_FILE=/home/bill/.config/positronic/server-password\n' +
            'POSITRONIC_HOST_PORT=14096\n')
        self.bin = self.root / 'bin'
        self.bin.mkdir()
        # These executable adapters never delegate to Docker or systemd.
        adapter = """#!/usr/bin/env python3
import json, pathlib, sys
record = json.loads((pathlib.Path(__file__).parent / 'responses.json').read_text())
program = pathlib.Path(sys.argv[0]).name
if program == 'systemctl':
    args = sys.argv[1:]
    if 'is-active' in args:
        print('active')
    elif 'is-enabled' in args:
        print('enabled')
    elif '--user' in args:
        state = record.get('native', 'ActiveState=active\\nUnitFileState=enabled')
        if 'disable' in args:
            record['native'] = 'ActiveState=inactive\\nUnitFileState=disabled'
        elif 'enable' in args:
            record['native'] = 'ActiveState=inactive\\nUnitFileState=enabled'
        elif 'start' in args:
            record['native'] = 'ActiveState=active\\nUnitFileState=enabled'
        elif 'show' in args:
            print(state)
        (pathlib.Path(__file__).parent / 'responses.json').write_text(json.dumps(record))
    else:
        print(record.get('unit', 'ActiveState=inactive\\nUnitFileState=disabled'))
elif program == 'docker':
    if sys.argv[1] == 'inspect':
        print(json.dumps([record['inspect'][sys.argv[2]]]))
    else:
        print(record.get('containers', ''))
elif program == 'loginctl':
    print('Linger=yes')
else:
    sys.exit(99)
"""
        for name in ['systemctl', 'docker', 'loginctl']:
            (self.bin / name).write_text(adapter)
            (self.bin / name).chmod(0o700)
        self.responses()
        self.old_path = os.environ['PATH']
        os.environ['PATH'] = str(self.bin) + os.pathsep + self.old_path
        self.p.DOCKER = [str(self.bin / 'docker')]
        for args in [['init', '-q'], ['add', '.'], ['-c', 'user.name=Fixture', '-c',
                'user.email=fixture@example.invalid', 'commit', '-qm', 'fixture']]:
            subprocess.run(['git', '-C', str(self.p.REPO), *args], check=True, capture_output=True)
        self.commit = self.p.run(['git', '-C', self.p.REPO, 'rev-parse', 'HEAD'])

    def tearDown(self):
        os.environ['PATH'] = self.old_path
        self.directory.cleanup()

    def responses(self, **values):
        (self.bin / 'responses.json').write_text(json.dumps(values))

    def sealed(self):
        with contextlib.redirect_stdout(io.StringIO()):
            self.p.seal(self.commit)
        return self.p.active()

    def bundled(self, attempt):
        self.p.REPO = attempt / 'bundle'
        self.p.ENV = attempt / 'compose.env'

    def held(self):
        self.p.HOLD.write_text('fixture hold')
        self.p.NATIVE_DROPIN.write_text('[Unit]\n# F4.0 exclusive OCI proof; remove only via the recovery procedure.\nConditionPathExists=!' + str(self.p.HOLD) + '\n')

    def test_bundle_matches_git_and_survives_source_edits(self):
        attempt = self.sealed()
        manifest = self.p.load(attempt / 'bundle-manifest.json')
        self.assertEqual(manifest['helperCommit'], self.commit)
        self.assertIn('positronic/scripts/positronic-core-pause.py', manifest['inputs'])
        (self.p.REPO / self.p.BUNDLE_INPUTS[0]).write_text('source drift')
        self.bundled(attempt)
        self.assertEqual(self.p.require_bundle(), attempt)
        self.assertEqual(self.p.status()['state'], 'sealed')
        pause = self.p.REPO / 'positronic/scripts/positronic-core-pause.py'
        pause.chmod(0o600)
        pause.write_text('tampered bundle')
        with self.assertRaisesRegex(self.p.Failure, 'bundle input changed'):
            self.p.require_bundle()

    def test_dirty_checkout_and_wrong_revision_are_rejected(self):
        (self.p.REPO / 'untracked').write_text('dirty')
        with self.assertRaisesRegex(self.p.Failure, 'clean committed'):
            self.p.seal(self.commit)
        (self.p.REPO / 'untracked').unlink()
        with self.assertRaisesRegex(self.p.Failure, 'explicit --commit'):
            self.p.seal(None)

    def test_bundle_manifest_environment_and_symlink_tampering_are_rejected(self):
        attempt = self.sealed()
        self.bundled(attempt)
        original = self.p.ENV.read_bytes()
        self.p.ENV.write_text('changed environment')
        with self.assertRaisesRegex(self.p.Failure, 'environment changed'):
            self.p.require_bundle()
        self.p.ENV.write_bytes(original)
        path = self.p.REPO / self.p.BUNDLE_INPUTS[-1]
        content = path.read_bytes()
        path.unlink()
        replacement = self.root / 'replacement'
        replacement.write_bytes(content)
        path.symlink_to(replacement)
        with self.assertRaisesRegex(self.p.Failure, 'bundle input changed'):
            self.p.require_bundle()
        manifest = attempt / 'bundle-manifest.json'
        manifest.write_text('{}')
        with self.assertRaisesRegex(self.p.Failure, 'manifest changed'):
            self.p.verify_bundle(attempt)

    def test_cancel_is_terminal_new_attempt_has_new_baseline_and_pointer_history(self):
        first = self.sealed()
        self.held()
        # No native runtime and no overlapping mounts in this fixture.
        self.p.STATE = self.root / 'never-used-state'
        receipt = self.p.close_proof(first, 'cancelled', 'fixture interruption', 'none')
        self.assertEqual(receipt['authority'], 'none')
        with self.assertRaises(self.p.Failure):
            self.p.active()
        with self.assertRaises(self.p.Failure):
            self.p.require_open(first)
        self.assertEqual(self.p.status(first)['state'], 'cancelled')
        self.assertEqual(self.p.status()['state'], 'idle')
        self.p.STATE = Path('/home/bill/.positronic')
        self.p.HOLD.unlink()
        self.p.NATIVE_DROPIN.unlink()
        second = self.sealed()
        self.assertNotEqual(first, second)
        self.assertFalse((second / 'host-baseline.json').exists())
        history = sorted((self.p.ROOT / 'pointer-history').glob('*.json'))
        self.assertEqual(len(history), 3)
        self.assertEqual(self.p.load(history[1])['previous']['path'], str(first))
        self.assertEqual(self.p.load(first / 'closed.json'), receipt)

    def test_cancellation_requires_reason_and_safe_authority(self):
        attempt = self.sealed()
        for reason, authority, message in [(None, 'none', 'reason'), ('stop', 'none', 'hold missing')]:
            with self.assertRaisesRegex(self.p.Failure, message):
                self.p.close_proof(attempt, 'cancelled', reason, authority)
        self.assertFalse((attempt / 'closed.json').exists())

    def test_terminal_receipt_recovers_interrupted_pointer_update(self):
        attempt = self.sealed()
        record = {'result': 'cancelled', 'reason': 'already ended'}
        self.p.save(attempt / 'closed.json', record)
        with self.assertRaisesRegex(self.p.Failure, 'closed'):
            self.p.active()
        self.assertEqual(self.p.close_proof(attempt, 'cancelled', 'repair pointer', 'none'), record)
        self.assertEqual(self.p.status()['state'], 'idle')
        with self.assertRaisesRegex(self.p.Failure, 'cannot be changed'):
            self.p.close_proof(attempt, 'completed', 'change outcome', 'none')

    def test_absent_unit_with_stopped_or_running_core_container_blocks_handoff(self):
        for unit in ['ActiveState=inactive\nUnitFileState=disabled',
                     'ActiveState=failed\nUnitFileState=']:
            self.responses(unit=unit, containers='residual-core')
            with self.assertRaisesRegex(self.p.Failure, 'container'):
                self.p.core_absent()
        self.responses(unit='ActiveState=active\nUnitFileState=disabled')
        with self.assertRaises(self.p.Failure):
            self.p.core_absent()
        self.responses(unit='ActiveState=inactive\nUnitFileState=enabled-runtime')
        with self.assertRaises(self.p.Failure):
            self.p.core_absent()
        self.responses(unit='ActiveState=failed\nUnitFileState=')
        self.p.core_absent()

    def test_existing_attempt_requires_explicit_closure_before_sealing(self):
        self.sealed()
        with self.assertRaisesRegex(self.p.Failure, 'close the previous'):
            self.p.seal(self.commit)

    def test_original_preparation_is_preserved_by_upgrade(self):
        attempt = self.sealed()
        self.bundled(attempt)
        initial = {'at': 'initial', 'imageId': 'old', 'version': 'one', 'commit': 'image-one',
            'backup': 'initial-backup', 'engineId': 'engine', 'helperCommit': self.commit,
            'inputs': {str(self.p.ENV): self.p.digest(self.p.ENV), 'sealed-code': 'original'}}
        self.p.save(attempt / 'prepared.json', initial)
        original_bytes = (attempt / 'prepared.json').read_bytes()
        self.p.ENV.write_text('new config')
        self.p.record_upgrade(attempt, {'imageId': 'new', 'version': 'two', 'commit': 'image-two'}, attempt / 'upgrade')
        current = self.p.effective_prepared(attempt)
        self.assertEqual(current['imageId'], 'new')
        self.assertEqual(current['helperCommit'], self.commit)
        self.assertEqual((attempt / 'prepared.json').read_bytes(), original_bytes)
        with self.assertRaises(self.p.Failure):
            self.p.record_upgrade(attempt, {}, attempt / 'upgrade')
        transition = self.p.load(attempt / 'upgrade-transition.json')
        transition['after']['inputs']['sealed-code'] = 'changed'
        self.p.save(attempt / 'upgrade-transition.json', transition)
        with self.assertRaisesRegex(self.p.Failure, 'sealed executable'):
            self.p.effective_prepared(attempt)

    def test_unit_uses_bundle_and_attempt_environment(self):
        attempt = self.sealed()
        unit = self.p.render_unit(attempt / 'bundle', attempt / 'compose.env')
        self.assertNotIn('@', unit)
        self.assertNotIn(str(self.p.REPO), unit)
        self.assertIn(str(attempt / 'bundle/positronic/scripts/positronic-core-proof.py'), unit)
        self.assertEqual(unit.count('--env-file ' + str(attempt / 'compose.env')), 2)

    def test_legacy_attempt_cannot_advance_or_resume_capture(self):
        attempt = self.p.ROOT / 'legacy'
        attempt.mkdir()
        self.p.save(attempt / 'prepared.json', {'at': 'old'})
        self.p.pointer_update(attempt, 'fixture legacy')
        self.assertTrue(self.p.status()['legacy'])
        for action in [self.p.gate, self.p.prepare, self.p.resume_prepare]:
            with self.assertRaisesRegex(self.p.Failure, 'sealed bundle'):
                action()

    def test_prepared_attempt_is_not_recaptured_or_resealed_by_resume(self):
        attempt = self.sealed()
        self.bundled(attempt)
        self.p.save(attempt / 'prepared.json', {'inputs': {str(self.p.ENV): self.p.digest(self.p.ENV)}})
        original = (attempt / 'prepared.json').read_bytes()
        self.assertEqual(self.p.status()['state'], 'prepared')
        for action in [self.p.prepare, self.p.resume_prepare]:
            with self.assertRaisesRegex(self.p.Failure, 'already'):
                action()
        self.assertEqual((attempt / 'prepared.json').read_bytes(), original)

    def test_partial_container_handoff_only_allows_the_original_running_set(self):
        attempt = self.sealed()
        item = {'id': 'original', 'name': 'original-name', 'running': True,
            'restartPolicy': {'Name': 'unless-stopped', 'MaximumRetryCount': 0}}
        self.p.save(attempt / 'host-baseline.json', {'percival': [item]})
        detail = {'Id': item['id'], 'Name': '/' + item['name'], 'State': {'Running': True},
            'HostConfig': {'RestartPolicy': item['restartPolicy']}}
        self.responses(inspect={'original': detail})
        self.p.baseline_containers(attempt, partial=True)
        self.p.baseline_containers(attempt, restored=True)
        with self.assertRaisesRegex(self.p.Failure, 'state differs'):
            self.p.baseline_containers(attempt)
        item['running'] = False
        self.p.save(attempt / 'host-baseline.json', {'percival': [item]})
        with self.assertRaisesRegex(self.p.Failure, 'state differs'):
            self.p.baseline_containers(attempt, partial=True)

    def checkpoints(self, attempt):
        p = self.p
        health = {'healthy': True, 'authenticated': True, 'unauthenticatedRejected': True,
            'uid': 1000, 'gid': 1000, 'approvedMounts': True, 'dockerSocketAbsent': True}
        unit = {'ActiveState': 'active', 'UnitFileState': 'enabled', 'InvocationID': 'invocation',
            'ActiveEnterTimestampMonotonic': '100'}
        core = {**health, 'bootId': 'new', 'containerId': 'container', 'containerStartedAt': 'start'}
        p.save(attempt / 'before-boot.json', {'bootId': 'old'})
        p.save(attempt / 'p1-p2.json', health)
        p.save(attempt / 'p5-observed.json', {'unit': unit, 'core': core,
            'readiness': {**core, 'invocationId': 'invocation'}, 'observerDidNotStartCore': True,
            'multiUserTargetMonotonic': '200'})
        p.save(attempt / 'post-boot.json', {'newBootId': 'new', 'previousBootId': 'old',
            'p5ObservedBeforeManualStart': True, 'healthyAfterObservation': health})
        p.save(attempt / 'p7.json', {'state': {'passed': True}, 'backupRestoreVerified': True,
            'finalHealth': health})
        for name in ['p3', 'p4', 'p6', 'p7']:
            p.save(attempt / (name + '-summary.json'), {'passed': True, 'processHome': {'passed': True}})
        for name in ['backup-initial', 'upgrade']:
            for domain in ['state', 'process-home']:
                backup = attempt / name / domain
                backup.mkdir(parents=True)
                (backup / 'state.tar.gz').write_bytes(b'fixture-archive')
                checksum = p.digest(backup / 'state.tar.gz')
                p.save(backup / 'accepted.json', {'restoreVerified': True,
                    'stableBeforeAfter': True, 'archiveSha256': checksum, 'sqlite': {'passed': True}})
                p.save(backup / 'snapshot-summary.json', {'archiveSha256': checksum})
            p.save(attempt / name / 'candidate-fixture/accepted.json', {'healthy': True, 'passed': True})

    def test_complete_audits_receipts_and_clears_pointer_without_resealing(self):
        attempt = self.sealed()
        self.checkpoints(attempt)
        self.held()
        attestation = self.root / 'operator-record.md'
        attestation.write_text('Fixture operator attests poweroff and no manual start.')
        record = self.p.close_proof(attempt, 'completed', 'all checkpoints passed', 'none', attestation)
        self.assertEqual(record['result'], 'completed')
        self.assertTrue(record['evidence']['audit']['passed'])
        self.assertEqual(len(record['evidence']['audit']['archives']), 4)
        self.assertEqual(self.p.status()['state'], 'idle')
        self.bundled(attempt)
        with self.assertRaises(self.p.Failure):
            self.p.require_bundle(attempt)
        # Recovery is an operation after closure, never a reopening of the proof.
        self.assertEqual(self.p.require_bundle(attempt, recovery=True), attempt)

    def test_completion_without_attestation_does_not_write_terminal_receipt(self):
        attempt = self.sealed()
        self.held()
        with self.assertRaisesRegex(self.p.Failure, 'attestation'):
            self.p.close_proof(attempt, 'completed', 'missing human record', 'none')
        self.assertFalse((attempt / 'closed.json').exists())

    def test_audit_detects_archive_corruption_and_invalid_boot_chain(self):
        attempt = self.sealed()
        self.checkpoints(attempt)
        self.assertTrue(self.p.audit(attempt)['passed'])
        archive = attempt / 'upgrade/state/state.tar.gz'
        archive.write_bytes(b'corrupted')
        with self.assertRaisesRegex(self.p.Failure, 'archive'):
            self.p.audit(attempt)
        archive.write_bytes(b'fixture-archive')
        p5 = self.p.load(attempt / 'p5-observed.json')
        p5['readiness']['invocationId'] = 'other'
        self.p.save(attempt / 'p5-observed.json', p5)
        with self.assertRaisesRegex(self.p.Failure, 'readiness receipt'):
            self.p.audit(attempt)

    def test_native_writer_blocks_exclusivity_in_isolated_process_fixture(self):
        self.p.STATE = self.root / 'state'
        proc = self.p.PROC / '999999'
        proc.mkdir()
        (proc / 'comm').write_text('bun')
        (proc / 'environ').write_bytes(b'POSITRONIC_HOME=' + str(self.p.STATE).encode() + b'\0')
        with self.assertRaisesRegex(self.p.Failure, 'native process'):
            self.p.exclusive()

    def test_container_writer_blocks_exclusivity_even_without_core_unit(self):
        self.p.STATE = self.root / 'state'
        self.responses(containers='writer', inspect={'writer': {'Mounts': [
            {'RW': True, 'Source': str(self.p.STATE)}]}})
        with self.assertRaisesRegex(self.p.Failure, 'overlapping writable'):
            self.p.exclusive()

    def test_hold_does_not_authorize_native_boot_when_link_remains_enabled(self):
        self.held()
        self.p.NATIVE_LINK.symlink_to(self.root / 'missing-unit')
        with self.assertRaisesRegex(self.p.Failure, 'still enabled'):
            self.p.native_held()

    @unittest.skipUnless(os.getuid() == 1000 and os.getgid() == 1000, 'host proof uses UID/GID 1000')
    def test_pause_and_resume_use_attempt_baseline_and_preserve_changed_config_hold(self):
        attempt = self.sealed()
        spec = importlib.util.spec_from_file_location('isolated_pause', SCRIPT.with_name('positronic-core-pause.py'))
        pause = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(pause)
        pause.ROOT, pause.ATTEMPT, pause.PROC = self.p.ROOT, attempt, self.p.PROC
        pause.HOLD, pause.DROPIN = self.p.HOLD, self.p.NATIVE_DROPIN
        pause.TEXT = '[Unit]\\nConditionPathExists=!' + str(pause.HOLD) + '\\n'
        pause.DOCKER = self.p.DOCKER
        pause.NATIVE_CONFIG = self.root / 'native.json'
        pause.NATIVE_UNIT_FILE = self.root / pause.UNIT
        pause.NATIVE_UNIT_FILE.write_text('fixture unit')
        binary = self.root / 'native-binary'
        binary.write_bytes(b'fixture native')
        secret = self.root / 'secret'
        secret.write_text('fixture secret')
        opencode_config = self.root / 'opencode.jsonc'
        opencode_config.write_text('{}')
        self.p.save(pause.NATIVE_CONFIG, {'binary': str(binary), 'passwordFile': str(secret),
            'opencodeConfig': str(opencode_config)})
        original = pause.NATIVE_CONFIG.read_bytes()
        # A legacy global baseline must never be adopted by a fresh attempt.
        self.p.save(pause.ROOT / 'native-baseline.json', {'stale': True})
        previous = os.environ.get('POSITRONIC_PROOF_ATTEMPT')
        os.environ['POSITRONIC_PROOF_ATTEMPT'] = str(attempt)
        try:
            with contextlib.redirect_stdout(io.StringIO()):
                pause.main('pause')
            baseline = self.p.load(attempt / 'native-baseline.json')
            self.assertEqual(baseline['binarySha256'], self.p.digest(binary))
            self.assertNotIn('stale', baseline)
            self.assertTrue(pause.HOLD.exists())
            pause.NATIVE_CONFIG.write_text('{}')
            with self.assertRaisesRegex(RuntimeError, 'differs from this attempt'):
                pause.main('resume')
            self.assertTrue(pause.HOLD.exists())
            self.assertTrue(pause.DROPIN.exists())
            pause.NATIVE_CONFIG.write_bytes(original)
            opencode_config.write_text('{"changed":true}')
            with self.assertRaisesRegex(RuntimeError, 'differs from this attempt'):
                pause.main('resume')
            self.assertTrue(pause.HOLD.exists())
            opencode_config.write_text('{}')
            with contextlib.redirect_stdout(io.StringIO()):
                pause.main('resume')
            self.assertFalse(pause.HOLD.exists())
            self.assertFalse(pause.DROPIN.exists())
            self.assertIn('ActiveState=active', json.loads((self.bin / 'responses.json').read_text())['native'])
        finally:
            if previous is None:
                os.environ.pop('POSITRONIC_PROOF_ATTEMPT', None)
            else:
                os.environ['POSITRONIC_PROOF_ATTEMPT'] = previous


if __name__ == '__main__':
    unittest.main()
