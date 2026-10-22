#!/usr/bin/env python3
"""Attempt-scoped recovery, adapted from the F4.0.1 host pause helper."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from datetime import datetime, timezone

STATE = Path('/home/bill/.positronic')
ROOT = Path('/home/bill/.local/share/positronic/f40')
ATTEMPT = Path(os.environ.get('POSITRONIC_PROOF_ATTEMPT', ROOT))
UNIT = 'positronic-broker-native.service'
DROPIN = Path('/home/bill/.config/systemd/user') / (UNIT + '.d') / '90-f40-proof.conf'
HOLD = ROOT / 'native-writers-paused'
TEXT = '[Unit]\n# F4.0 exclusive OCI proof; remove only via the recovery procedure.\nConditionPathExists=!' + str(HOLD) + '\n'
DOCKER = ['/usr/bin/docker', '--host', 'unix:///var/run/docker.sock']
PROC = Path('/proc')
NATIVE_CONFIG = Path('/home/bill/.config/positronic/native.json')
NATIVE_UNIT_FILE = Path('/home/bill/.config/systemd/user') / UNIT


def command(*args, allowed=(0,)):
    result = subprocess.run(args, capture_output=True, text=True, timeout=90)
    if result.returncode not in allowed:
        raise RuntimeError('command failed: ' + ' '.join(args[:4]) + ' (status ' + str(result.returncode) + ')')
    return result.stdout.strip()


def overlaps(path):
    p = Path(path)
    return p == STATE or STATE in p.parents or p in STATE.parents


def quiescence():
    blockers = []
    errors = []
    unrelated_denied = 0
    for p in PROC.iterdir():
        if not p.name.isdigit() or int(p.name) == os.getpid():
            continue
        suspected = False
        try:
            if p.stat().st_uid != os.getuid():
                continue
            suspected = (p / 'comm').read_text().strip() in {'opencode', 'positronic', 'bun', 'python', 'python3'}
            args = (p / 'cmdline').read_bytes().split(b'\0')
            env = dict(v.split(b'=', 1) for v in (p / 'environ').read_bytes().split(b'\0') if b'=' in v)
            uses_home = env.get(b'POSITRONIC_HOME') == str(STATE).encode()
            writes = False
            for fd in (p / 'fd').iterdir():
                try:
                    target = str(fd.readlink()).removesuffix(' (deleted)')
                    if not target.startswith(str(STATE) + '/'):
                        continue
                    flags = next(line.split()[1] for line in (p / 'fdinfo' / fd.name).read_text().splitlines() if line.startswith('flags:'))
                    writes = writes or bool(int(flags, 8) & (os.O_WRONLY | os.O_RDWR))
                except (FileNotFoundError, ProcessLookupError):
                    continue
            if uses_home or writes:
                blockers.append({'pid': int(p.name), 'program': Path(os.fsdecode(args[0])).name, 'homeEnvironment': uses_home, 'writableDescriptor': writes})
        except (FileNotFoundError, ProcessLookupError):
            continue
        except PermissionError:
            if suspected:
                errors.append({'pid': int(p.name), 'error': 'runtime-process-inspection-denied'})
            else:
                unrelated_denied += 1
    ids = command(*DOCKER, 'ps', '-q').split()
    mounts = []
    for cid in ids:
        details = json.loads(command(*DOCKER, 'inspect', '--format', '{{json .Mounts}}', cid))
        if any(m.get('RW') and m.get('Source') and overlaps(m['Source']) for m in details):
            mounts.append(cid)
    result = {'at': datetime.now(timezone.utc).isoformat(), 'processBlockers': blockers, 'inspectionErrors': errors, 'unrelatedProcessesDenied': unrelated_denied, 'containerBlockers': mounts}
    (ROOT / 'quiescence.json').write_text(json.dumps(result, indent=2) + '\n')
    if blockers or errors or mounts:
        print(json.dumps(result, indent=2))
        raise RuntimeError('HOME is not proven quiescent; native bridge remains held; no backup/start authorized by this result')
    return result


def main(action=None):
    os.umask(0o077)
    if 'POSITRONIC_PROOF_ATTEMPT' not in os.environ:
        raise RuntimeError('use the bundled proof helper; an explicit attempt is required')
    if os.getuid() != 1000 or os.getgid() != 1000:
        raise RuntimeError('run as bill (1000:1000), without sudo')
    ROOT.mkdir(mode=0o700, parents=True, exist_ok=True)
    action = action or (sys.argv[1] if len(sys.argv) == 2 else '')
    if action == 'pause':
        if command('systemctl', 'is-active', 'docker.service') != 'active':
            raise RuntimeError('Docker service is not active')
        if not (ATTEMPT / 'native-baseline.json').exists():
            if HOLD.exists() or DROPIN.exists():
                raise RuntimeError('previous native hold needs reconciliation before a new baseline')
            baseline = {'at': datetime.now(timezone.utc).isoformat(), 'unit': UNIT,
                        'properties': command('systemctl', '--user', 'show', UNIT, '-p', 'ActiveState', '-p', 'SubState', '-p', 'Result', '-p', 'ExecMainStatus', '-p', 'UnitFileState'),
                        'dockerEnabled': command('systemctl', 'is-enabled', 'docker.service', allowed=(0, 1)),
                        'linger': command('loginctl', 'show-user', 'bill', '-p', 'Linger')}
            backup = ATTEMPT / 'native-recovery'
            backup.mkdir(mode=0o700, exist_ok=True)
            config = NATIVE_CONFIG
            native = json.loads(config.read_text())
            sources = [(config, 'native.json'), (Path(native['passwordFile']), 'server-password'),
                (Path(native['opencodeConfig']), 'opencode.jsonc'), (NATIVE_UNIT_FILE, UNIT)]
            for source, name in sources:
                shutil.copy2(source, backup / name)
            baseline['binary'] = native['binary']
            baseline['binarySha256'] = hashlib.sha256(Path(native['binary']).read_bytes()).hexdigest()
            baseline['nativeConfigSha256'] = hashlib.sha256(config.read_bytes()).hexdigest()
            baseline['files'] = {str(source): hashlib.sha256(source.read_bytes()).hexdigest() for source, _ in sources}
            (ATTEMPT / 'native-baseline.json').write_text(json.dumps(baseline, indent=2) + '\n')
        if DROPIN.exists() and DROPIN.read_text() != TEXT:
            raise RuntimeError('unexpected existing F4.0 drop-in; preserved')
        HOLD.write_text('F4.0 proof holds native writers until explicit recovery.\n')
        DROPIN.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        DROPIN.write_text(TEXT)
        command('systemctl', '--user', 'daemon-reload')
        command('systemctl', '--user', 'disable', '--now', UNIT)
        status = command('systemctl', '--user', 'show', UNIT, '-p', 'ActiveState', '-p', 'SubState', '-p', 'UnitFileState', '-p', 'Conditions')
        if 'ActiveState=active' in status or 'UnitFileState=enabled' in status:
            raise RuntimeError('native bridge still enabled or active')
        result = quiescence()
        result['unitProperties'] = status
        result['hold'] = str(HOLD)
        (ROOT / 'host-paused.json').write_text(json.dumps(result, indent=2) + '\n')
        print(json.dumps({'paused': True, 'writers': 0, 'automaticReturnBlocked': True, 'evidence': str(ROOT / 'host-paused.json')}, indent=2))
        return
    if action == 'resume':
        quiescence()  # Refuse to restart native while an OCI core owns the same HOME.
        baseline = json.loads((ATTEMPT / 'native-baseline.json').read_text())
        config = NATIVE_CONFIG
        if (hashlib.sha256(config.read_bytes()).hexdigest() != baseline['nativeConfigSha256']
                or hashlib.sha256(Path(baseline['binary']).read_bytes()).hexdigest() != baseline['binarySha256']
                or any(hashlib.sha256(Path(path).read_bytes()).hexdigest() != checksum for path, checksum in baseline['files'].items())):
            raise RuntimeError('native config/binary differs from this attempt; review compatibility')
        if DROPIN.exists():
            if DROPIN.read_text() != TEXT:
                raise RuntimeError('F4.0 drop-in changed; preserved')
            DROPIN.unlink()
        HOLD.unlink(missing_ok=True)
        command('systemctl', '--user', 'daemon-reload')
        if 'UnitFileState=enabled' in baseline['properties']:
            command('systemctl', '--user', 'enable', UNIT)
        command('systemctl', '--user', 'reset-failed', UNIT)
        if 'ActiveState=active' in baseline['properties']:
            command('systemctl', '--user', 'start', UNIT)
        print(command('systemctl', '--user', 'show', UNIT, '-p', 'ActiveState', '-p', 'SubState', '-p', 'UnitFileState'))
        return
    raise RuntimeError('usage: host-pause.py pause|resume')


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as error:
        print('F4.0 host operation stopped: ' + str(error), file=sys.stderr)
        sys.exit(1)
