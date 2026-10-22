#!/usr/bin/env python3
"""Local F4.0.2 proof; poweroff is performed separately by the operator."""
import argparse
import base64
import fcntl
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import re
import stat
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

sys.dont_write_bytecode = True
REPO = Path(__file__).resolve().parents[2]
ROOT = Path('/home/bill/.local/share/positronic/f40')
STATE = Path('/home/bill/.positronic')
HOME = ROOT / 'process-home'
ENV = ROOT / 'compose.env'
if (REPO.parent / 'bundle-manifest.json').is_file() and REPO.name == 'bundle':
    ENV = REPO.parent / 'compose.env'
HOLD = ROOT / 'native-writers-paused'
UNIT = 'positronic-core.service'
DOCKER = ['/usr/bin/docker', '--host', 'unix:///var/run/docker.sock']
BASE = REPO / 'positronic/compose/core.compose.yml'
OVERLAY = REPO / 'positronic/compose/core.host-test.override.yml'
SNAPSHOT = REPO / 'positronic/docs/reports/f401-2026-10-21/snapshot.ts'
OBSERVER = REPO / 'positronic/scripts/positronic-core-state.ts'
PAUSE = REPO / 'positronic/scripts/positronic-core-pause.py'
NATIVE_UNIT = 'positronic-broker-native.service'
NATIVE_CONFIG = Path('/home/bill/.config/positronic/native.json')
NATIVE_DROPIN = Path('/home/bill/.config/systemd/user') / (NATIVE_UNIT + '.d/90-f40-proof.conf')
NATIVE_LINK = Path('/home/bill/.config/systemd/user/default.target.wants') / NATIVE_UNIT
PROC = Path('/proc')
BUNDLE_INPUTS = ['positronic/scripts/positronic-core-proof.py',
    'positronic/scripts/positronic-core-pause.py', 'positronic/scripts/positronic-core-state.ts',
    'positronic/docs/reports/f401-2026-10-21/snapshot.ts',
    'positronic/compose/core.compose.yml', 'positronic/compose/core.host-test.override.yml',
    'positronic/systemd/positronic-core.service']
PERCIVAL = ['nanobot-nanobot-gateway-1', 'nanobot-percival-mcp-broker-1',
            'percival-mcp-deep-research', 'percival-mcp-weather',
            'percival-mcp-osm', 'percival-mcp-agentmail']


class Failure(RuntimeError):
    def __init__(self, message, code=1):
        super().__init__(message)
        self.code = code


def now():
    return datetime.now(timezone.utc).isoformat()


def run(args, *, allowed=(0,), timeout=120, env=None):
    result = subprocess.run(list(map(str, args)), capture_output=True, text=True,
                            timeout=timeout, env=env or environment())
    if result.returncode not in allowed:
        # Do not print command output: CLI diagnostics may contain private paths/data.
        save(ROOT / 'last-command-error.json', {'at': now(), 'program': Path(str(args[0])).name,
            'status': result.returncode, 'stdout': result.stdout, 'stderr': result.stderr})
        raise Failure(f'{Path(str(args[0])).name} failed (status {result.returncode}); no further step executed',
                      result.returncode if 0 < result.returncode < 256 else 1)
    return result.stdout.strip()


def environment():
    result = dict(os.environ)
    for name in ['DOCKER_CONTEXT', 'DOCKER_TLS_VERIFY', 'DOCKER_CERT_PATH',
                 'COMPOSE_FILE', 'COMPOSE_PROJECT_NAME']:
        result.pop(name, None)
    result['DOCKER_HOST'] = 'unix:///var/run/docker.sock'
    result['DOCKER_CONFIG'] = str(ROOT / 'docker-cli')
    return result


def save(path, value):
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    temporary = path.with_name(path.name + '.tmp')
    with temporary.open('w') as stream:
        stream.write(json.dumps(value, indent=2) + '\n')
        stream.flush()
        os.fsync(stream.fileno())
    temporary.chmod(0o600)
    if os.getuid() == 0:
        os.chown(temporary, 1000, 1000)
    temporary.replace(path)
    descriptor = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)


def load(path):
    return json.loads(path.read_text())


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def verify_restore_host(directory, restore=None, receipt=None, *, check_sqlite=True):
    expected = load(directory / 'manifest-before.json')
    restore = Path(restore) if restore is not None else directory / 'restore'
    differences = []
    databases = []
    expected_paths = {entry['path'] for entry in expected}
    observed_paths = {'.'}
    for current, directories, files in os.walk(restore, followlinks=False):
        for name in directories + files:
            observed_paths.add((Path(current) / name).relative_to(restore).as_posix())
        directories[:] = [name for name in directories if not (Path(current) / name).is_symlink()]
    for path in sorted(observed_paths - expected_paths):
        differences.append({'path': path, 'field': 'unexpected-entry'})
    for entry in expected:
        if entry['path'] not in observed_paths:
            differences.append({'path': entry['path'], 'field': 'missing'})
            continue
        path = restore / entry['path']
        try:
            info = path.lstat()
        except FileNotFoundError:
            differences.append({'path': entry['path'], 'field': 'missing'})
            continue
        kind = 'symlink' if stat.S_ISLNK(info.st_mode) else 'directory' if stat.S_ISDIR(info.st_mode) else 'file' if stat.S_ISREG(info.st_mode) else 'special'
        actual = {'type': kind, 'uid': info.st_uid, 'gid': info.st_gid, 'mode': info.st_mode & 0o7777}
        for key in ['type', 'uid', 'gid', 'mode']:
            if actual[key] != entry[key]:
                differences.append({'path': entry['path'], 'field': key})
        if kind == 'file':
            actual['size'] = info.st_size
            actual['sha256'] = digest(path)
            if actual['size'] != entry['size'] or actual['sha256'] != entry['sha256']:
                differences.append({'path': entry['path'], 'field': 'bytes'})
            if check_sqlite and re.search(r'\.(sqlite|db)$', entry['path']):
                with path.open('rb') as stream:
                    header = stream.read(16)
                if header != b'SQLite format 3\0':
                    databases.append({'path': entry['path'], 'result': 'empty-preserved' if info.st_size == 0 else 'non-sqlite-preserved'})
                    continue
                uri = path.resolve().as_uri() + '?mode=ro'
                with sqlite3.connect(uri, uri=True, timeout=10) as database:
                    result = database.execute('PRAGMA quick_check').fetchall()
                if not result or any(row[0] != 'ok' for row in result):
                    differences.append({'path': entry['path'], 'field': 'sqlite-quick-check'})
                databases.append({'path': entry['path'], 'result': 'ok' if result and all(row[0] == 'ok' for row in result) else 'failed'})
        elif kind == 'symlink' and os.readlink(path) != entry.get('link'):
            differences.append({'path': entry['path'], 'field': 'symlink-target'})
    archive = directory / 'state.tar.gz'
    captured = load(directory / 'snapshot-summary.json')
    archive_hash = digest(archive)
    if archive_hash != captured['archiveSha256']:
        differences.append({'path': 'state.tar.gz', 'field': 'sha256'})
    result = {'verified': not differences, 'hostView': True, 'entries': len(expected),
        'differences': differences, 'archiveSha256': archive_hash,
        'databases': databases,
        'sqlitePassed': all(item['result'] != 'failed' for item in databases) if check_sqlite else None}
    save(Path(receipt) if receipt is not None else directory / 'host-restore-verification.json', result)
    if differences:
        raise Failure(f'host-side restore verification found {len(differences)} difference(s); details saved privately')
    return result


def configuration():
    values = {}
    for line in ENV.read_text().splitlines():
        if not line or line.startswith('#'):
            continue
        key, value = line.split('=', 1)
        if key in values:
            raise Failure('duplicate Compose setting')
        values[key] = value
    expected = {'POSITRONIC_UID': '1000', 'POSITRONIC_GID': '1000',
                'POSITRONIC_OCI_HOME': str(HOME), 'POSITRONIC_OCI_STATE': str(STATE),
                'POSITRONIC_PROJECT_SOURCE': '/home/bill/Projects/cevap-unesp',
                'POSITRONIC_OCI_PASSWORD_FILE': '/home/bill/.config/positronic/server-password',
                'POSITRONIC_HOST_PORT': '14096'}
    if set(values) != set(expected) | {'POSITRONIC_IMAGE'}:
        raise Failure('unexpected Compose settings; review required')
    if any(values.get(key) != value for key, value in expected.items()):
        raise Failure('Compose paths/identity differ from the approved F4.0.1 mapping')
    if not re.fullmatch(r'sha256:[a-f0-9]{64}', values['POSITRONIC_IMAGE']):
        raise Failure('a full immutable local image ID is required')
    return values


def compose(*args):
    return [*DOCKER, 'compose', '--project-name', 'positronic-core', '--env-file', ENV,
            '-f', BASE, '-f', OVERLAY, *args]


def active():
    pointer = ROOT / 'f402-active.json'
    path = load(pointer).get('path') if pointer.exists() else None
    if not path:
        raise Failure('no active proof; use seal --commit <revision> for a new attempt')
    proof = Path(path)
    require_open(proof)
    return proof


def require_open(proof):
    if (proof / 'closed.json').exists():
        raise Failure('proof is closed; inspect status, then seal a new attempt (never edit old pins)')


def pointer_update(path, reason):
    pointer = ROOT / 'f402-active.json'
    before = load(pointer) if pointer.exists() else None
    record = {'at': now(), 'previous': before, 'path': str(path) if path else None, 'reason': reason}
    history = ROOT / 'pointer-history'
    receipt = history / (datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ') + '.json')
    save(receipt, record)
    save(pointer, {'at': record['at'], 'path': record['path'], 'reason': reason, 'history': str(receipt),
        'lastAttempt': str(path) if path else (before or {}).get('path') or (before or {}).get('lastAttempt')})


def seal(commit):
    pointer = ROOT / 'f402-active.json'
    previous = load(pointer).get('path') if pointer.exists() else None
    if previous and not (Path(previous) / 'closed.json').exists():
        raise Failure('close the previous attempt before sealing another')
    if HOLD.exists() or NATIVE_DROPIN.exists():
        raise Failure('recover the previous native hold before sealing another attempt')
    if not commit:
        raise Failure('seal requires an explicit --commit')
    if run(['git', '-C', REPO, 'status', '--porcelain']):
        raise Failure('seal requires a clean committed checkout')
    revision = run(['git', '-C', REPO, 'rev-parse', '--verify', commit + '^{commit}'])
    if revision != run(['git', '-C', REPO, 'rev-parse', 'HEAD']):
        raise Failure('checkout must match the explicit helper revision')
    core_absent()
    configuration()
    proof = ROOT / ('proof-' + datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ'))
    proof.mkdir(mode=0o700)
    bundle = proof / 'bundle'
    entries = {}
    for name in BUNDLE_INPUTS:
        blob = subprocess.run(['git', '-C', str(REPO), 'show', revision + ':' + name],
            capture_output=True, check=True).stdout
        source = REPO / name
        if source.is_symlink() or source.read_bytes() != blob:
            raise Failure('executed source differs from the chosen Git blob')
        target = bundle / name
        target.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        target.write_bytes(blob)
        target.chmod(0o400)
        entries[name] = hashlib.sha256(blob).hexdigest()
    shutil.copyfile(ENV, proof / 'compose.env')
    (proof / 'compose.env').chmod(0o600)
    save(proof / 'bundle-manifest.json', {'helperCommit': revision, 'inputs': entries})
    save(proof / 'sealed.json', {'at': now(), 'helperCommit': revision,
        'manifestSha256': digest(proof / 'bundle-manifest.json'),
        'environmentSha256': digest(proof / 'compose.env')})
    verify_bundle(proof, bundle)
    pointer_update(proof, 'sealed new attempt; no writers paused')
    print(json.dumps({'sealed': True, 'attempt': str(proof), 'helperCommit': revision,
        'helper': str(bundle / BUNDLE_INPUTS[0]), 'next': 'run the bundled helper prepare'}, indent=2))


def verify_bundle(proof, bundle=None):
    bundle = bundle or REPO
    sealed = load(proof / 'sealed.json')
    manifest = proof / 'bundle-manifest.json'
    if digest(manifest) != sealed['manifestSha256']:
        raise Failure('bundle manifest changed')
    record = load(manifest)
    if record['helperCommit'] != sealed['helperCommit'] or set(record['inputs']) != set(BUNDLE_INPUTS):
        raise Failure('bundle provenance or input set changed')
    for name, checksum in record['inputs'].items():
        path = bundle / name
        if path.is_symlink() or not path.resolve().is_relative_to(bundle.resolve()) or not path.is_file() or digest(path) != checksum:
            raise Failure('sealed bundle input changed: ' + name)


def require_bundle(proof=None, *, recovery=False):
    proof = proof or active()
    if not recovery:
        require_open(proof)
    pointer = ROOT / 'f402-active.json'
    current = load(pointer).get('path') if pointer.exists() else None
    if current and current != str(proof):
        raise Failure('a different attempt owns the active pointer')
    if REPO != proof / 'bundle':
        raise Failure('run this attempt from its sealed bundle; legacy attempts can only be audited/closed')
    verify_bundle(proof)
    if not recovery:
        expected = effective_prepared(proof)['inputs'][str(ENV)] if (proof / 'prepared.json').exists() else load(proof / 'sealed.json')['environmentSha256']
        if digest(ENV) != expected:
            raise Failure('attempt environment changed without an accepted transition')
    return proof


def effective_prepared(proof):
    original = load(proof / 'prepared.json')
    transition = proof / 'upgrade-transition.json'
    if not transition.exists():
        return original
    record = load(transition)
    if record['preparedSha256'] != digest(proof / 'prepared.json') or record['before'] != original:
        raise Failure('upgrade transition does not match the original preparation')
    updated = record['after']
    for key, value in original.items():
        if key not in ('imageId', 'version', 'commit', 'backup', 'inputs') and updated.get(key) != value:
            raise Failure('upgrade changed an immutable preparation field')
    if set(updated['inputs']) != set(original['inputs']) or any(
            value != updated['inputs'][path] for path, value in original['inputs'].items() if path != str(ENV)):
        raise Failure('upgrade changed sealed executable inputs')
    return updated


def status(proof=None):
    pointer = ROOT / 'f402-active.json'
    current = load(pointer).get('path') if pointer.exists() else None
    if proof is None and not current:
        return {'state': 'idle', 'active': None, 'lastAttempt': load(pointer).get('lastAttempt') if pointer.exists() else None}
    proof = proof or Path(current)
    closed = proof / 'closed.json'
    state = load(closed)['result'] if closed.exists() else 'running' if (proof / 'p1-p2.json').exists() else 'prepared' if (proof / 'prepared.json').exists() else 'preparing' if (proof / 'host-baseline.json').exists() else 'sealed'
    return {'attempt': str(proof), 'state': state, 'active': current == str(proof),
        'legacy': not (proof / 'sealed.json').exists(),
        'lastCheckpoint': next((name for name in ['p7.json', 'post-boot.json', 'before-boot.json', 'prepared.json', 'host-baseline.json', 'sealed.json'] if (proof / name).exists()), None),
        'closure': load(closed) if closed.exists() else None}


def core_absent():
    unit = properties()
    if unit.get('ActiveState') not in ('inactive', 'failed') or unit.get('UnitFileState') not in ('', 'disabled', 'masked', 'not-found'):
        raise Failure('core must be stopped and disabled before closing or returning authority')
    # Inspect by labels independently of Compose/env and unit presence. Even a
    # stopped container may return after daemon restart under its old policy.
    if run([*DOCKER, 'ps', '--all', '-q', '--filter', 'label=com.docker.compose.project=positronic-core']):
        raise Failure('remove the reviewed stopped core container via Compose rm before handoff; volumes must remain')
    return unit


def baseline_containers(proof, *, restored=False, partial=False):
    observed = []
    for item in load(proof / 'host-baseline.json')['percival']:
        detail = load_inspect(item['id'])
        if detail['Id'] != item['id'] or detail['Name'].removeprefix('/') != item['name'] or detail['HostConfig']['RestartPolicy'] != item['restartPolicy']:
            raise Failure('baseline container identity or restart policy changed')
        if not (partial and item['running']) and detail['State']['Running'] != (item['running'] if restored else False):
            raise Failure('baseline container state differs from the handoff stage')
        observed.append({'name': item['name'], 'id': item['id'], 'running': detail['State']['Running'],
            'restartPolicy': detail['HostConfig']['RestartPolicy']})
    return observed


def native_held():
    if not HOLD.is_file():
        raise Failure('native-writer hold missing')
    expected = '[Unit]\n# F4.0 exclusive OCI proof; remove only via the recovery procedure.\nConditionPathExists=!' + str(HOLD) + '\n'
    if not NATIVE_DROPIN.is_file() or NATIVE_DROPIN.read_text() != expected:
        raise Failure('native bridge boot hold differs from the verified drop-in')
    if NATIVE_LINK.is_symlink() or NATIVE_LINK.exists():
        raise Failure('native bridge is still enabled')


def native_observation():
    unit = dict(line.split('=', 1) for line in run(['systemctl', '--user', 'show', NATIVE_UNIT,
        '-p', 'ActiveState', '-p', 'UnitFileState', '-p', 'InvocationID', '-p', 'MainPID']).splitlines() if '=' in line)
    if HOLD.exists() or NATIVE_DROPIN.exists() or unit.get('ActiveState') != 'active' or unit.get('UnitFileState') != 'enabled':
        raise Failure('native is not active/enabled with the proof hold removed')
    if run(['loginctl', 'show-user', 'bill', '-p', 'Linger', '--value']) != 'yes':
        raise Failure('native boot without login requires linger')
    config = load(NATIVE_CONFIG)
    if config['home'] != str(STATE) or digest(Path(config['binary'])) != config['sha256']:
        raise Failure('native HOME or binary identity differs from its pinned config')
    pid = int(unit.get('MainPID', '0'))
    if pid <= 0 or (PROC / str(pid)).stat().st_uid != 1000 or digest(PROC / str(pid) / 'exe') != config['sha256']:
        raise Failure('native service process does not match the pinned binary/UID')
    if run([*DOCKER, 'info', '--format', '{{.ID}}']) != config['engine']:
        raise Failure('native Docker Engine identity differs')
    secret = Path(config['passwordFile']).read_bytes().removesuffix(b'\n').removesuffix(b'\r')
    request = urllib.request.Request(f'http://127.0.0.1:{config["port"]}/global/health',
        headers={'Authorization': 'Basic ' + base64.b64encode(b'opencode:' + secret).decode()})
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(request, timeout=5) as response:
        health = json.loads(response.read(16385))
    if health.get('healthy') is not True or not health.get('version'):
        raise Failure('authenticated native health failed')
    return {'at': now(), 'unit': unit, 'linger': True, 'healthy': True,
        'version': health['version'], 'binarySha256': config['sha256'],
        'configSha256': digest(NATIVE_CONFIG), 'bootId': (PROC / 'sys/kernel/random/boot_id').read_text().strip()}


def audit(proof):
    before = load(proof / 'before-boot.json')
    p5 = load(proof / 'p5-observed.json')
    post = load(proof / 'post-boot.json')
    p7 = load(proof / 'p7.json')
    validate_boot(before, p5['unit'], p5['readiness'], post['newBootId'], p5['multiUserTargetMonotonic'])
    if post['previousBootId'] != before['bootId'] or not post['p5ObservedBeforeManualStart'] or not p5['observerDidNotStartCore']:
        raise Failure('boot observation chain incomplete')
    if any(p5['core'][key] != p5['readiness'][key] for key in ['containerId', 'containerStartedAt']):
        raise Failure('boot container differs from readiness receipt')
    for name in ['p3-summary.json', 'p4-summary.json', 'p6-summary.json', 'p7-summary.json']:
        summary = load(proof / name)
        if not summary.get('passed') or not summary.get('processHome', {}).get('passed'):
            raise Failure('offline preservation failed: ' + name)
    for health in [load(proof / 'p1-p2.json'), p5['core'], post['healthyAfterObservation'], p7['finalHealth']]:
        if (any(health.get(key) is not True for key in ['healthy', 'authenticated', 'unauthenticatedRejected', 'approvedMounts', 'dockerSocketAbsent'])
                or health.get('uid') != 1000 or health.get('gid') != 1000):
            raise Failure('historical health receipt failed')
    if not p7['state']['passed'] or not p7['backupRestoreVerified']:
        raise Failure('P7 evidence incomplete')
    archives = []
    backups = sorted(proof.glob('backup-*')) + [proof / 'upgrade']
    if len(backups) < 2:
        raise Failure('initial and upgrade backups required')
    for backup in backups:
        for domain in ['state', 'process-home']:
            accepted = load(backup / domain / 'accepted.json')
            checksum = digest(backup / domain / 'state.tar.gz')
            captured = load(backup / domain / 'snapshot-summary.json')
            if not accepted.get('restoreVerified') or not accepted.get('stableBeforeAfter') or not accepted.get('sqlite', {}).get('passed') or checksum != accepted['archiveSha256'] or checksum != captured['archiveSha256']:
                raise Failure('archive or restore receipt failed')
            archives.append({'backup': backup.name, 'domain': domain, 'sha256': checksum, 'restoreVerified': True})
        fixture = load(backup / 'candidate-fixture/accepted.json')
        if not fixture.get('healthy') or not fixture.get('passed'):
            raise Failure('isolated candidate receipt failed')
    return {'at': now(), 'passed': True, 'bootChainVerified': True, 'archives': archives,
        'poweroffRequiresHumanAttestation': True, 'freshRestorePerformed': False}


def close_proof(proof, result, reason, authority, attestation=None):
    if not reason:
        raise Failure('closure requires --reason')
    closed = proof / 'closed.json'
    pointer = ROOT / 'f402-active.json'
    current = load(pointer).get('path') if pointer.exists() else None
    if closed.exists():
        if load(closed)['result'] != result:
            raise Failure('terminal result cannot be changed')
        if current == str(proof):
            pointer_update(None, 'reconciled terminal receipt: ' + str(proof))
        return load(closed)
    if current != str(proof):
        raise Failure('only the active attempt can be closed')
    unit = core_absent()
    if authority == 'native':
        native = native_observation()
        containers = baseline_containers(proof, restored=True) if (proof / 'host-baseline.json').exists() else []
        save(proof / 'native-reconciled.json', {'observedOnly': True, **native, 'containers': containers})
    else:
        native_held()
        exclusive()
        native = None
    evidence = None
    if result == 'completed':
        if not attestation or not attestation.is_file():
            raise Failure('completion requires --attestation with the operator poweroff record')
        evidence = {'audit': audit(proof), 'attestation': str(attestation.resolve()), 'sha256': digest(attestation)}
    record = {'at': now(), 'attempt': str(proof), 'result': result, 'reason': reason,
        'authority': authority, 'lastCheckpoint': status(proof)['lastCheckpoint'],
        'coreUnit': unit, 'native': native, 'evidence': evidence}
    save(closed, record)
    pointer_update(None, 'closed ' + str(proof))
    return record


def properties():
    return dict(line.split('=', 1) for line in run(['systemctl', 'show', UNIT, '-p', 'ActiveState',
        '-p', 'SubState', '-p', 'UnitFileState', '-p', 'InvocationID',
        '-p', 'ActiveEnterTimestampMonotonic']).splitlines() if '=' in line)


def container():
    ids = run(compose('ps', '--all', '-q', 'agent')).split()
    if len(ids) != 1:
        raise Failure('expected exactly one Compose agent container')
    return load_inspect(ids[0])


def load_inspect(identifier):
    return json.loads(run([*DOCKER, 'inspect', identifier]))[0]


def overlaps(path):
    value = Path(path).resolve()
    return value == STATE or value in STATE.parents or STATE in value.parents


def exclusive(allow_core=False):
    allowed_pids = {os.getpid()}
    core_ids = run(compose('ps', '-q', 'agent')).split() if allow_core else []
    # Compose emits full IDs while `docker ps -q` abbreviates them by default.
    for cid in run([*DOCKER, 'ps', '--no-trunc', '-q']).split():
        detail = load_inspect(cid)
        if not any(m.get('RW') and overlaps(m['Source']) for m in detail['Mounts'] if m.get('Source')):
            continue
        if cid not in core_ids:
            raise Failure('a running container has an overlapping writable state mount')
        # Docker top reports host PIDs, including the init and server processes.
        allowed_pids.update(int(line.strip()) for line in run([*DOCKER, 'top', cid, '-eo', 'pid']).splitlines()[1:])
    for proc in PROC.iterdir():
        if not proc.name.isdigit() or int(proc.name) in allowed_pids:
            continue
        suspected = False
        try:
            if proc.stat().st_uid != 1000:
                continue
            suspected = (proc / 'comm').read_text().strip() in {'bun', 'opencode', 'positronic', 'python', 'python3'}
            env = (proc / 'environ').read_bytes().split(b'\0')
            if b'POSITRONIC_HOME=' + str(STATE).encode() in env:
                raise Failure('a native process still uses the durable state')
            for fd in (proc / 'fd').iterdir():
                try:
                    target = str(fd.readlink()).removesuffix(' (deleted)')
                    if not target.startswith(str(STATE) + '/'):
                        continue
                    flags = next(line.split()[1] for line in (proc / 'fdinfo' / fd.name).read_text().splitlines() if line.startswith('flags:'))
                    if int(flags, 8) & (os.O_WRONLY | os.O_RDWR):
                        raise Failure('a native process holds a writable durable-state descriptor')
                except (FileNotFoundError, ProcessLookupError):
                    continue
        except (FileNotFoundError, ProcessLookupError):
            continue
        except PermissionError:
            if suspected:
                raise Failure('cannot inspect a runtime process; exclusivity is unproven')


def image_metadata(image):
    detail = json.loads(run([*DOCKER, 'image', 'inspect', image]))[0]
    if detail['Id'] != image or detail['Architecture'] != 'amd64':
        raise Failure('image identity/architecture mismatch')
    metadata = json.loads(run([*DOCKER, 'run', '--rm', '--network', 'none', '--read-only',
        '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges:true', image, 'version', '--json']))
    labels = detail['Config']['Labels']
    if metadata['commit'] != labels['org.opencontainers.image.revision'] or metadata['version'] != labels['org.opencontainers.image.version']:
        raise Failure('version metadata does not match OCI labels')
    return {'imageId': image, 'version': metadata['version'], 'commit': metadata['commit']}


def helper(image, script, mounts, *args):
    command = [*DOCKER, 'run', '--rm', '--network', 'none', '--read-only', '--user', '0:0',
        '--cap-drop', 'ALL', '--cap-add', 'DAC_OVERRIDE', '--cap-add', 'CHOWN', '--cap-add', 'FOWNER',
        '--security-opt', 'no-new-privileges:true', '--entrypoint', '/usr/local/bin/bun']
    for source, target, mode in [(script, '/proof.ts', 'ro'), *mounts]:
        command += ['--mount', f'type=bind,source={source},target={target}' + (',readonly' if mode == 'ro' else '')]
    return run([*command, image, '/proof.ts', *args], timeout=1800)


def snapshot(source, directory, image):
    directory.mkdir(mode=0o700, parents=True)
    restore = directory / 'restore'
    restore.mkdir(mode=0o700)
    mounts = [(source, '/source', 'ro'), (directory, '/snapshot', 'rw'), (restore, '/restore', 'rw')]
    summary = json.loads(helper(image, SNAPSHOT, mounts, 'capture'))
    restore_archive(directory, restore, image)
    helper(image, SNAPSHOT, mounts, 'verify-restore')
    sqlite = json.loads(helper(image, SNAPSHOT, mounts, 'sqlite-check'))
    save(directory / 'accepted.json', {**summary, 'restoreVerified': True, 'sqlite': sqlite})
    return directory


def restore_archive(directory, restore, image):
    # Extraction is into the new isolated directory, never the source.
    run([*DOCKER, 'run', '--rm', '--network', 'none', '--read-only', '--user', '0:0',
         '--cap-drop', 'ALL', '--cap-add', 'CHOWN', '--cap-add', 'DAC_OVERRIDE', '--cap-add', 'FOWNER',
         '--security-opt', 'no-new-privileges:true', '--entrypoint', '/bin/tar',
         '--mount', f'type=bind,source={directory},target=/snapshot,readonly',
         '--mount', f'type=bind,source={restore},target=/restore', image,
         '--acls', '--xattrs', '--numeric-owner', '--same-owner', '-xpf', '/snapshot/state.tar.gz', '-C', '/restore'], timeout=1800)


def candidate_fixture(image, backup):
    fixture = backup / 'candidate-fixture'
    fixture.mkdir(mode=0o700)
    for name in ['state', 'process-home']:
        (fixture / name).mkdir(mode=0o700)
        restore_archive(backup / name, fixture / name, image)
    secret = fixture / 'password'
    secret.write_text('f402-isolated-fixture-password\n')
    secret.chmod(0o600)
    cid = run([*DOCKER, 'run', '-d', '--init', '--network', 'none', '--read-only',
        '--user', '1000:1000', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges:true',
        '--restart', 'no', '--workdir', '/home/bill',
        '-e', 'HOME=/home/bill', '-e', 'POSITRONIC_HOME=/home/bill/.positronic',
        '-e', 'POSITRONIC_PROJECTS=/home/bill', '-e', 'POSITRONIC_JOURNAL_OKF=1',
        '-e', 'POSITRONIC_SERVER_PASSWORD_FILE=/run/secrets/server_password',
        '--mount', f'type=bind,source={fixture / "process-home"},target=/home/bill',
        '--mount', f'type=bind,source={fixture / "state"},target=/home/bill/.positronic',
        '--mount', 'type=bind,source=/home/bill/Projects/cevap-unesp,target=/home/bill/Projects/cevap-unesp,readonly',
        '--mount', f'type=bind,source={secret},target=/run/secrets/server_password,readonly', image, 'server'])
    try:
        deadline = time.monotonic() + 180
        while time.monotonic() < deadline:
            state = load_inspect(cid)['State']
            if not state['Running']:
                raise Failure('candidate copy fixture exited', state['ExitCode'] or 1)
            if state.get('Health', {}).get('Status') == 'healthy':
                break
            if state.get('Health', {}).get('Status') == 'unhealthy':
                raise Failure('candidate copy fixture unhealthy')
            time.sleep(2)
        else:
            raise Failure('candidate copy fixture readiness timeout')
        run([*DOCKER, 'exec', cid, '/opt/positronic/bin/positronic-healthcheck'])
        metadata = json.loads(run([*DOCKER, 'exec', cid, 'positronic', 'version', '--json']))
        save(fixture / 'healthy.json', {'at': now(), 'imageId': image, 'version': metadata['version'],
             'healthy': True, 'network': 'none', 'realStateMounted': False, 'syntheticSecret': True})
    finally:
        # Stop first: an error must never leave an untracked fixture writer.
        run([*DOCKER, 'stop', '--time', '60', cid])
        run([*DOCKER, 'rm', cid])
    summary = observe(fixture / 'state', backup / 'state', fixture / 'comparison', image)
    save(fixture / 'accepted.json', {'at': now(), **summary, 'imageId': image, 'healthy': True})


def observe(source, baseline, output, image):
    output.mkdir(mode=0o700, parents=True)
    return json.loads(helper(image, OBSERVER, [(source, '/source', 'ro'),
        (baseline, '/baseline', 'ro'), (output, '/snapshot', 'rw')]))


def probe():
    detail = container()
    values = configuration()
    if not detail['State']['Running'] or detail['State'].get('Health', {}).get('Status') != 'healthy':
        raise Failure('core is not running/healthy')
    if detail['Image'] != values['POSITRONIC_IMAGE'] or detail['Config']['User'] != '1000:1000':
        raise Failure('container image/user mismatch')
    host = detail['HostConfig']
    if not host['ReadonlyRootfs'] or not host['Init'] or 'ALL' not in host['CapDrop'] or 'no-new-privileges:true' not in host['SecurityOpt']:
        raise Failure('container hardening differs from the approved configuration')
    expected = {str(STATE): (str(STATE), True), str(HOME): ('/home/bill', True),
        values['POSITRONIC_PROJECT_SOURCE']: (values['POSITRONIC_PROJECT_SOURCE'], False),
        values['POSITRONIC_OCI_PASSWORD_FILE']: ('/run/secrets/server_password', False)}
    actual = {m['Source']: (m['Destination'], m['RW']) for m in detail['Mounts']}
    if actual != expected or host['RestartPolicy']['Name'] != 'unless-stopped':
        raise Failure('container mounts/restart policy differ from the approved mapping')
    if host['PortBindings'] != {'4096/tcp': [{'HostIp': '127.0.0.1', 'HostPort': '14096'}]}:
        raise Failure('unexpected published port')
    cid = detail['Id']
    run([*DOCKER, 'exec', cid, '/opt/positronic/bin/positronic-healthcheck'])
    ids = run([*DOCKER, 'exec', cid, '/bin/sh', '-c', 'id -u; id -g']).splitlines()
    # Inspect the actual server process, rather than relying only on docker exec's user.
    processes = run([*DOCKER, 'top', cid, '-eo', 'pid,uid,gid,comm']).splitlines()[1:]
    server_identity = any((fields := line.split(maxsplit=3)) and len(fields) == 4
        and fields[1:3] == ['1000', '1000'] and 'opencode' in fields[3] for line in processes)
    if ids != ['1000', '1000'] or not server_identity:
        raise Failure('effective server UID/GID not proven')
    secret = Path(values['POSITRONIC_OCI_PASSWORD_FILE']).read_bytes().removesuffix(b'\n').removesuffix(b'\r')
    auth = base64.b64encode(b'opencode:' + secret).decode()
    request = urllib.request.Request('http://127.0.0.1:14096/global/health', headers={'Authorization': 'Basic ' + auth})
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(request, timeout=5) as response:
        body = json.loads(response.read(16385))
    if body.get('healthy') is not True:
        raise Failure('authenticated global health failed')
    try:
        opener.open('http://127.0.0.1:14096/global/health', timeout=5).close()
    except urllib.error.HTTPError as error:
        if error.code != 401:
            raise Failure('unexpected unauthenticated health status')
    else:
        raise Failure('health endpoint accepted an unauthenticated request')
    metadata = json.loads(run([*DOCKER, 'exec', cid, 'positronic', 'version', '--json']))
    if body.get('version') != metadata['version']:
        raise Failure('HTTP version and image version mismatch')
    return {'at': now(), 'bootId': Path('/proc/sys/kernel/random/boot_id').read_text().strip(),
        'containerId': cid, 'containerStartedAt': detail['State']['StartedAt'],
        'imageId': detail['Image'], 'healthy': True, 'authenticated': True,
        'unauthenticatedRejected': True, 'uid': 1000, 'gid': 1000,
        'version': metadata['version'], 'approvedMounts': True, 'dockerSocketAbsent': True}


def wait_ready():
    deadline = time.monotonic() + 180
    while time.monotonic() < deadline:
        detail = container()
        status = detail['State']
        if not status['Running'] or status.get('Restarting'):
            raise Failure('core exited during readiness', status['ExitCode'] or 1)
        if status.get('Health', {}).get('Status') == 'healthy':
            return probe()
        if status.get('Health', {}).get('Status') == 'unhealthy':
            raise Failure('core healthcheck is unhealthy')
        time.sleep(2)
    raise Failure('core readiness timeout')


def gate():
    require_bundle()
    values = configuration()
    proof = active()
    ready = effective_prepared(proof)
    if run([*DOCKER, 'info', '--format', '{{.ID}}']) != ready['engineId']:
        raise Failure('Docker Engine identity changed')
    for path in [STATE, HOME]:
        stat = path.lstat()
        if path.is_symlink() or not path.is_dir() or (stat.st_uid, stat.st_gid, stat.st_mode & 0o777) != (1000, 1000, 0o700):
            raise Failure('state/process HOME ownership, type or permissions changed')
    native_held()
    for path, checksum in ready['inputs'].items():
        if digest(Path(path)) != checksum:
            raise Failure('proof inputs changed since backup/preparation')
    if ready['imageId'] != values['POSITRONIC_IMAGE']:
        raise Failure('image changed without an accepted upgrade')
    for domain in ['state', 'process-home']:
        if load(Path(ready['backup']) / domain / 'accepted.json').get('restoreVerified') is not True:
            raise Failure('verified backup/restore receipt missing')
    fixture = load(Path(ready['backup']) / 'candidate-fixture/accepted.json')
    if fixture.get('healthy') is not True or fixture.get('passed') is not True or fixture['imageId'] != values['POSITRONIC_IMAGE']:
        raise Failure('the configured candidate lacks a successful isolated copy proof')
    exclusive(allow_core=True)


def prepare():
    directory = require_bundle()
    values = configuration()
    if (directory / 'prepared.json').exists():
        raise Failure('F4.0.2 is already prepared; continue with setup instead of repeating the cut')
    if (directory / 'host-baseline.json').exists():
        raise Failure('interrupted preparation; use resume-prepare or cancel after handoff')
    engine = run([*DOCKER, 'info', '--format', '{{.ID}}'])
    if run(['systemctl', 'is-enabled', 'docker.service']) != 'enabled':
        raise Failure('operator must enable docker.service explicitly')
    run(['systemctl', 'is-active', '--quiet', 'docker.service'])
    if run(compose('ps', '--all', '-q', 'agent')):
        raise Failure('an existing core container needs review before a new cut')
    if shutil.disk_usage(ROOT).free < 24 * 1024**3:
        raise Failure('less than 24 GiB free for state backup and isolated restore')
    metadata = image_metadata(values['POSITRONIC_IMAGE'])
    if HOLD.exists():
        raise Failure('previous native hold must be reconciled before capturing a new baseline')
    native = native_observation()
    baseline = []
    for name in PERCIVAL:
        detail = load_inspect(name)
        baseline.append({'name': name, 'id': detail['Id'], 'running': detail['State']['Running'],
                         'restartPolicy': detail['HostConfig']['RestartPolicy']})
        if detail['HostConfig']['RestartPolicy']['Name'] not in ('no', 'unless-stopped'):
            raise Failure('Percival has an automatic return policy that needs review before the boot proof')
    save(directory / 'host-baseline.json', {'at': now(), 'imageId': metadata['imageId'], 'percival': baseline,
        'engineId': engine,
        'native': native})
    # Stop dispatchers before their children; stopped unless-stopped policies survive boot.
    for item in baseline:
        current = load_inspect(item['id'])
        if current['State']['Running']:
            run([*DOCKER, 'stop', '--time', '60', item['id']])
    run(['python3', PAUSE, 'pause'], env={**environment(), 'POSITRONIC_PROOF_ATTEMPT': str(directory)})
    exclusive()
    backup = directory / ('backup-' + datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ'))
    print('Writers pausados; capturando e verificando backup + restauração isolada.', flush=True)
    snapshot(STATE, backup / 'state', values['POSITRONIC_IMAGE'])
    snapshot(HOME, backup / 'process-home', values['POSITRONIC_IMAGE'])
    # The candidate runs on a second extraction, keeping recovery artifacts separate.
    candidate_fixture(values['POSITRONIC_IMAGE'], backup)
    exclusive()
    unchanged = observe(STATE, backup / 'state', directory / 'source-after-backup', values['POSITRONIC_IMAGE'])
    if any(unchanged[key] for key in ['added', 'removed', 'changed']):
        raise Failure('source changed after snapshot')
    inputs = [ENV, BASE, OVERLAY, Path(__file__).resolve(), OBSERVER, SNAPSHOT, PAUSE,
              REPO / 'positronic/systemd/positronic-core.service']
    save(directory / 'prepared.json', {'at': now(), **metadata, 'engineId': engine, 'backup': str(backup),
        'inputs': {str(path): digest(path) for path in inputs}, 'writers': 0,
        'helperCommit': load(directory / 'sealed.json')['helperCommit']})
    print(json.dumps({'prepared': True, **metadata, 'backupRestoreVerified': True,
                      'evidence': str(directory), 'next': 'setup'}, indent=2))


def resume_prepare():
    directory = require_bundle()
    if (directory / 'prepared.json').exists():
        raise Failure('preparation is already complete; continue with setup')
    values = configuration()
    metadata = image_metadata(values['POSITRONIC_IMAGE'])
    baseline = load(directory / 'host-baseline.json')
    if baseline['imageId'] != metadata['imageId']:
        raise Failure('candidate changed since the interrupted preparation')
    engine_id = baseline['engineId']
    if run([*DOCKER, 'info', '--format', '{{.ID}}']) != engine_id:
        raise Failure('Docker Engine changed since the interrupted preparation')
    if run(compose('ps', '--all', '-q', 'agent')):
        raise Failure('an OCI core container exists; review before accepting the interrupted proof')
    backups = sorted(path for path in directory.glob('backup-*')
        if (path / 'state/accepted.json').is_file() and (path / 'process-home/accepted.json').is_file()
        and (path / 'candidate-fixture/healthy.json').is_file())
    if len(backups) != 1:
        raise Failure('expected one unambiguous interrupted, fully captured backup/fixture')
    backup = backups[0]
    run(['python3', PAUSE, 'pause'], env={**environment(), 'POSITRONIC_PROOF_ATTEMPT': str(directory)})
    exclusive()
    resumed = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    accepted_archives = {domain: load(backup / domain / 'accepted.json')['archiveSha256']
                         for domain in ['state', 'process-home']}
    validation = None
    for candidate in sorted(backup.glob('resume-validation-*'), reverse=True):
        valid = True
        for domain in ['state', 'process-home']:
            try:
                validation_receipt = load(candidate / domain / 'accepted.json')
                verification = load(candidate / domain / 'host-restore-verification.json')
                valid &= (validation_receipt.get('hostRestoreVerified') is True
                    and verification.get('verified') is True
                    and verification.get('archiveSha256') == accepted_archives[domain])
            except (FileNotFoundError, json.JSONDecodeError):
                valid = False
        if valid:
            validation = candidate
            break
    if validation is None:
        validation = backup / ('resume-validation-' + resumed)
        validation.mkdir(mode=0o700)
    for domain in ['state', 'process-home']:
        copy = backup / domain
        accepted = load(copy / 'accepted.json')
        if not accepted.get('restoreVerified') or not accepted.get('stableBeforeAfter'):
            raise Failure('the captured backup does not have a stable restore receipt')
        if domain == 'state':
            sqlite_receipt = load(copy / 'sqlite-check.json')
            sqlite_summary = accepted.get('sqlite', {})
            checked_databases = sqlite_receipt.get('databases', [])
            expected_checks = sqlite_summary.get('databasesChecked', 0) + sqlite_summary.get('emptyPreserved', 0)
            if (not sqlite_summary.get('passed') or len(checked_databases) != expected_checks
                    or any(item.get('result') == 'failed' for item in checked_databases)):
                raise Failure('the captured state backup lacks a passing SQLite receipt')
        clean = validation / domain
        clean_receipt = clean / 'accepted.json'
        if not clean_receipt.exists():
            clean_restore = clean / 'restore'
            clean_restore.mkdir(mode=0o700, parents=True)
            restore_archive(copy, clean_restore, values['POSITRONIC_IMAGE'])
            checked = verify_restore_host(copy, clean_restore,
                clean / 'host-restore-verification.json', check_sqlite=False)
            if not checked['verified'] or checked['archiveSha256'] != accepted['archiveSha256']:
                raise Failure('a clean host-side archive restore did not match its captured receipt')
            save(clean_receipt, {'at': now(), 'domain': domain,
                'hostRestoreVerified': True, 'archiveSha256': checked['archiveSha256'],
                'entries': checked['entries'], 'sqliteReceiptReused': domain == 'state'})
    fixture = backup / 'candidate-fixture'
    healthy = load(fixture / 'healthy.json')
    if healthy.get('healthy') is not True or healthy.get('realStateMounted') is not False or healthy['imageId'] != metadata['imageId']:
        raise Failure('interrupted fixture receipt is missing or mismatched')
    check = observe(fixture / 'state', backup / 'state', fixture / ('resume-check-' + resumed), values['POSITRONIC_IMAGE'])
    if not check['passed']:
        raise Failure('fixture lost or unexpectedly changed durable payloads')
    save(fixture / 'accepted.json', {'at': now(), **check, 'imageId': metadata['imageId'], 'healthy': True})
    source = observe(STATE, backup / 'state', directory / ('source-after-resume-' + resumed), values['POSITRONIC_IMAGE'])
    source_home = observe(HOME, backup / 'process-home', directory / ('home-after-resume-' + resumed), values['POSITRONIC_IMAGE'])
    if any(source[key] for key in ['added', 'removed', 'changed']) or any(source_home[key] for key in ['added', 'removed', 'changed']):
        raise Failure('real state or prepared HOME changed since the interrupted backup')
    inputs = [ENV, BASE, OVERLAY, Path(__file__).resolve(), OBSERVER, SNAPSHOT, PAUSE,
              REPO / 'positronic/systemd/positronic-core.service']
    save(directory / 'prepared.json', {'at': now(), **metadata, 'engineId': engine_id,
        'backup': str(backup), 'inputs': {str(path): digest(path) for path in inputs}, 'writers': 0,
        'resumedInterruptedCapture': True, 'helperCommit': load(directory / 'sealed.json')['helperCommit']})
    print(json.dumps({'prepared': True, 'resumedInterruptedCapture': True, **metadata,
        'backupRestoreVerified': True, 'fixturePreserved': True, 'evidence': str(directory), 'next': 'setup'}, indent=2))


def setup():
    gate()
    if run(['systemctl', 'is-enabled', 'docker.service']) != 'enabled':
        raise Failure('docker.service must be explicitly enabled by the operator')
    source = render_unit(REPO, ENV)
    target = active() / UNIT
    target.write_text(source)
    target.chmod(0o600)
    run(['systemd-analyze', 'verify', target])
    installed = Path('/etc/systemd/system') / UNIT
    if installed.exists() and installed.read_text() != source:
        raise Failure('a different core system unit already exists; preserved')
    # Sudo is interactive in the operator terminal. It is never attempted by Codex.
    subprocess.run(['sudo', '/usr/bin/install', '-o', 'root', '-g', 'root', '-m', '0644', str(target), str(installed)], check=True)
    subprocess.run(['sudo', 'systemctl', 'daemon-reload'], check=True)
    print('Unit instalada. Execute explicitamente: sudo systemctl enable --now positronic-core.service')


def stop_and_observe(label, baseline=None):
    subprocess.run(['sudo', 'systemctl', 'stop', UNIT], check=True)
    exclusive()
    proof = active()
    ready = effective_prepared(proof)
    image = configuration()['POSITRONIC_IMAGE']
    summary = observe(STATE, baseline or Path(ready['backup']) / 'state', proof / label, image)
    summary['processHome'] = observe(HOME, Path(ready['backup']) / 'process-home', proof / (label + '-home'), image)
    save(proof / (label + '-summary.json'), {'at': now(), **summary})
    return summary


def before_boot():
    gate()
    proof = active()
    if (proof / 'before-boot.json').exists():
        raise Failure('pre-boot checkpoint already exists; use post-boot after poweroff')
    if properties().get('UnitFileState') != 'enabled':
        raise Failure('core unit is not enabled for boot')
    first = probe()
    save(proof / 'p1-p2.json', first)
    p3 = stop_and_observe('p3')
    shutil.copy2(proof / 'p3/observed.json', proof / 'p3/manifest-before.json')
    subprocess.run(['sudo', 'systemctl', 'start', UNIT], check=True)
    second = probe()
    p4 = stop_and_observe('p4', proof / 'p3')
    # Preserve the post-cycle offline checkpoint for comparison after boot.
    shutil.copy2(proof / 'p4/observed.json', proof / 'p4/manifest-before.json')
    subprocess.run(['sudo', 'systemctl', 'start', UNIT], check=True)
    final = probe()
    receipt = {'at': now(), 'bootId': final['bootId'], 'p1p2': first, 'p3': p3, 'p4': p4,
               'afterStopStart': second, 'beforePoweroff': final, 'unit': properties(), 'poweroffPerformed': False}
    save(proof / 'before-boot.json', receipt)
    print(json.dumps({'p1p2p3p4': 'passed', 'bootId': second['bootId'],
        'poweroff': 'pending explicit operator action', 'evidence': str(proof)}, indent=2))


def validate_boot(before, status, receipt, boot, target):
    if boot == before['bootId']:
        raise Failure('boot ID unchanged; real poweroff/restart has not been observed')
    if status.get('ActiveState') != 'active' or status.get('UnitFileState') != 'enabled':
        raise Failure('core did not return enabled/active at boot')
    if receipt['bootId'] != boot or receipt['invocationId'] != status.get('InvocationID'):
        raise Failure('current boot lacks the matching unit readiness receipt')
    if not int(target) or not 0 < int(status['ActiveEnterTimestampMonotonic']) <= int(target):
        raise Failure('core activation was not completed before the boot target; automatic boot is unproven')


def post_boot():
    # Read/inspect first: no start/up/restart command can manufacture the boot proof.
    proof = active()
    before = load(proof / 'before-boot.json')
    boot = Path('/proc/sys/kernel/random/boot_id').read_text().strip()
    status = properties()
    receipt = load(proof / 'service-ready.json')
    target = run(['systemctl', 'show', 'multi-user.target', '-p', 'ActiveEnterTimestampMonotonic', '--value'])
    validate_boot(before, status, receipt, boot, target)
    gate()
    live = probe()
    if live['containerId'] != receipt['containerId'] or live['containerStartedAt'] != receipt['containerStartedAt']:
        raise Failure('core has restarted since the boot receipt; retain evidence and investigate')
    save(proof / 'p5-observed.json', {'at': now(), 'unit': status, 'readiness': receipt, 'core': live,
        'observerDidNotStartCore': True, 'multiUserTargetMonotonic': target,
        'journal': run(['journalctl', '-b', '-u', UNIT, '--output=json', '--no-pager', '--output-fields=__MONOTONIC_TIMESTAMP,_BOOT_ID,_SYSTEMD_INVOCATION_ID,SYSLOG_IDENTIFIER'])})
    summary = stop_and_observe('p6', proof / 'p4')
    subprocess.run(['sudo', 'systemctl', 'start', UNIT], check=True)
    save(proof / 'post-boot.json', {'at': now(), 'newBootId': boot, 'previousBootId': before['bootId'],
        'p5ObservedBeforeManualStart': True, 'p6': summary, 'healthyAfterObservation': probe()})
    print(json.dumps({'p5p6': 'observed; operator must attest poweroff and no manual start', 'evidence': str(proof)}, indent=2))


def build_upgrade(source, commit):
    require_bundle()
    if not source or not commit:
        raise Failure('build-upgrade requires --source-repository and --commit')
    revision = run(['git', '-C', source, 'rev-parse', '--verify', commit + '^{commit}'])
    directory = active() / 'upgrade-build'
    if directory.exists():
        raise Failure('upgrade build directory already exists; inspect existing provenance')
    directory.mkdir(mode=0o700)
    worktree = Path(tempfile.mkdtemp(prefix='positronic-f402-build-')) / 'worktree'
    previous_umask = os.umask(0o022)
    try:
        run(['git', '-C', source, 'worktree', 'add', '--detach', worktree, revision])
        try:
            subprocess.run(['python3', str(worktree / 'positronic/scripts/positronic-docker-build.py'),
                            '--output', str(directory)], env=environment(), cwd=worktree, check=True)
        finally:
            run(['git', '-C', source, 'worktree', 'remove', worktree])
    finally:
        # The proof process uses a private umask; the Docker context must retain Git-readable source modes.
        os.umask(previous_umask)
    print('Candidata construída; a prova P7 usa upgrade-build/build-record.json.')


def resume_native(compatibility, proof=None):
    proof = require_bundle(proof, recovery=True)
    status = core_absent()
    if not compatibility:
        raise Failure('resume-native requires --compatibility <reviewed receipt>')
    review = load(compatibility)
    baseline = load(proof / 'native-baseline.json')
    if (review.get('compatible') is not True or not review.get('reason')
            or review.get('attempt') != str(proof)
            or review.get('binarySha256') != baseline['binarySha256']
            or review.get('nativeConfigSha256') != baseline['nativeConfigSha256']):
        raise Failure('native compatibility review does not identify this attempt and binary/config')
    if (digest(NATIVE_CONFIG) != baseline['nativeConfigSha256'] or digest(Path(baseline['binary'])) != baseline['binarySha256']
            or any(digest(Path(path)) != checksum for path, checksum in baseline['files'].items())):
        raise Failure('native binary/config changed after the compatibility review')
    held = HOLD.exists()
    baseline_containers(proof, partial=not held)
    if held:
        exclusive()
    else:
        native_observation()  # Resume a partial handoff without restarting a live native writer.
    original = load(proof / 'host-baseline.json')
    save(proof / 'handoff-started.json', {'at': now(), 'reviewSha256': digest(compatibility), 'coreUnit': status})
    native = run(['python3', PAUSE, 'resume'], env={**environment(), 'POSITRONIC_PROOF_ATTEMPT': str(proof)}) if held else 'already returned; observed without restart'
    observation = native_observation()
    restored = []
    for item in original['percival']:
        if not item['running']:
            continue
        detail = load_inspect(item['id'])
        if not detail['State']['Running']:
            run([*DOCKER, 'start', item['id']])
        restored.append(item['name'])
        save(proof / 'handoff-progress.json', {'at': now(), 'native': observation, 'percivalRestored': restored})
    save(proof / 'native-restored.json', {'at': now(), 'native': native, 'percivalRestored': restored,
        'coreUnit': status, 'coreRestarted': False, 'observation': native_observation(),
        'containers': baseline_containers(proof, restored=True)})
    print(json.dumps({'nativeRestored': True, 'percivalRestored': restored, 'evidence': str(proof)}, indent=2))


def upgrade(record):
    gate()
    proof = active()
    load(proof / 'post-boot.json')  # P7 follows P5/P6.
    provenance = load(record)
    values = configuration()
    image = provenance['imageId']
    if provenance['dirty'] is not False or image == values['POSITRONIC_IMAGE']:
        raise Failure('upgrade requires a second clean candidate with a different ID')
    metadata = image_metadata(image)
    if provenance['commit'] != metadata['commit']:
        raise Failure('build provenance does not match the second image')
    if (proof / 'upgrade').exists():
        raise Failure('an upgrade checkpoint already exists; inspect it before retrying')
    if shutil.disk_usage(ROOT).free < 24 * 1024**3:
        raise Failure('less than 24 GiB free for upgrade backup, restore and fixture')
    stop_and_observe('pre-upgrade')
    backup = proof / 'upgrade'
    snapshot(STATE, backup / 'state', values['POSITRONIC_IMAGE'])
    snapshot(HOME, backup / 'process-home', values['POSITRONIC_IMAGE'])
    candidate_fixture(image, backup)
    exclusive()
    unchanged = observe(STATE, backup / 'state', backup / 'source-after-fixture', values['POSITRONIC_IMAGE'])
    unchanged_home = observe(HOME, backup / 'process-home', backup / 'home-after-fixture', values['POSITRONIC_IMAGE'])
    if any(item[key] for item in [unchanged, unchanged_home] for key in ['added', 'removed', 'changed']):
        raise Failure('real state changed while validating the upgrade copy')
    # Keep both image IDs and the exact previous config. No data is restored automatically.
    shutil.copy2(ENV, backup / 'previous-compose.env')
    old = ENV.read_text()
    ENV.write_text(old.replace(values['POSITRONIC_IMAGE'], image))
    ENV.chmod(0o600)
    record_upgrade(proof, metadata, backup)
    save(backup / 'candidate.json', {**metadata, 'previousImageId': values['POSITRONIC_IMAGE'],
        'previousImageRetained': True, 'record': str(record), 'at': now()})
    subprocess.run(['sudo', 'systemctl', 'start', UNIT], check=True)
    health = probe()
    summary = stop_and_observe('p7', backup / 'state')
    subprocess.run(['sudo', 'systemctl', 'start', UNIT], check=True)
    save(proof / 'p7.json', {'at': now(), 'upgrade': metadata, 'health': health, 'state': summary,
        'previousImageId': values['POSITRONIC_IMAGE'], 'previousImageRetained': True,
        'backupRestoreVerified': True, 'finalHealth': probe()})
    print(json.dumps({'p7': 'passed', **metadata, 'evidence': str(proof)}, indent=2))


def record_upgrade(proof, metadata, backup):
    if (proof / 'upgrade-transition.json').exists():
        raise Failure('upgrade transition already exists; preserve it and review partial execution')
    original = load(proof / 'prepared.json')
    updated = {**original, **metadata, 'backup': str(backup),
        'inputs': {**original['inputs'], str(ENV): digest(ENV)}}
    save(proof / 'upgrade-transition.json', {'at': now(), 'preparedSha256': digest(proof / 'prepared.json'),
        'before': original, 'after': updated})


def render_unit(repository, environment_file):
    return (repository / 'positronic/systemd/positronic-core.service').read_text().replace(
        '@REPOSITORY@', str(repository)).replace('@ENVIRONMENT@', str(environment_file))


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['seal', 'status', 'audit', 'complete', 'cancel', 'prepare', 'resume-prepare', 'setup', 'preflight', 'ready', 'before-boot', 'post-boot', 'build-upgrade', 'upgrade', 'resume-native'])
    parser.add_argument('--record', type=Path)
    parser.add_argument('--commit')
    parser.add_argument('--source-repository', type=Path)
    parser.add_argument('--attempt', type=Path)
    parser.add_argument('--reason')
    parser.add_argument('--authority', choices=['native', 'none'], default='native')
    parser.add_argument('--attestation', type=Path)
    parser.add_argument('--compatibility', type=Path)
    args = parser.parse_args()
    if os.getuid() not in (0, 1000) or (os.getuid() == 0 and args.action not in ('preflight', 'ready')):
        raise Failure('run as bill; only the system unit runs preflight/ready as root')
    ROOT.mkdir(mode=0o700, parents=True, exist_ok=True)
    (ROOT / 'docker-cli').mkdir(mode=0o700, exist_ok=True)
    if args.action not in ('preflight', 'ready', 'status', 'audit'):
        lock = (ROOT / 'lifecycle.lock').open('a')
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise Failure('another proof operation is in progress')
    if args.action == 'status':
        print(json.dumps(status(args.attempt), indent=2))
        return
    if args.action == 'audit':
        print(json.dumps(audit(args.attempt or active()), indent=2))
        return
    if args.action in ('complete', 'cancel'):
        selected = args.attempt or Path(load(ROOT / 'f402-active.json').get('path') or '')
        if selected == Path('.'):
            raise Failure('no active proof; specify --attempt to reconcile an existing closure')
        print(json.dumps(close_proof(selected.resolve(), 'completed' if args.action == 'complete' else 'cancelled',
            args.reason, args.authority, args.attestation), indent=2))
        return
    if args.action == 'seal':
        seal(args.commit)
        return
    if args.action == 'resume-native':
        resume_native(args.compatibility, args.attempt.resolve() if args.attempt else None)
        return
    if args.attempt:
        raise Failure('--attempt is only valid for status, audit, closure and native recovery')
    require_bundle()
    if args.action == 'preflight':
        gate()
    elif args.action == 'ready':
        result = wait_ready()
        result.update({'invocationId': os.environ.get('INVOCATION_ID'), 'monotonicSeconds': time.monotonic()})
        save(active() / 'service-ready.json', result)
    elif args.action == 'upgrade':
        upgrade(args.record or active() / 'upgrade-build/build-record.json')
    elif args.action == 'build-upgrade':
        build_upgrade(args.source_repository, args.commit)
    else:
        {'prepare': prepare, 'resume-prepare': resume_prepare, 'setup': setup, 'before-boot': before_boot, 'post-boot': post_boot,
         }[args.action]()


if __name__ == '__main__':
    try:
        main()
    except (Failure, OSError, ValueError, KeyError, subprocess.SubprocessError) as error:
        print('F4.0.2 interrompida: ' + str(error), file=sys.stderr)
        print('Estado preservado. Consulte status e os recibos antes de avançar ou trocar a autoridade.', file=sys.stderr)
        sys.exit(getattr(error, 'code', 1))
