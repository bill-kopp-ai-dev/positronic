#!/usr/bin/env python3
"""Prepare a single controller-backed deployment request; perform no deployment effects."""
import argparse
import importlib.util
import json
import os
from pathlib import Path
import re
import stat
import sys

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('qualification', Path(__file__).with_name('positronic-docker-qualification.py'))
qualification = importlib.util.module_from_spec(spec)
spec.loader.exec_module(qualification)


def prepare(config_path, release_path, previous_path, socket_path, engine, target):
    info = config_path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077 or info.st_nlink != 1:
        raise ValueError('controller configuration must be a private owner-controlled regular file')
    config = json.loads(config_path.read_text())
    if Path(config['candidateDirectory']).resolve() != release_path.resolve() or config['socket'] != str(socket_path):
        raise ValueError('candidate directory or socket differs from controller configuration')
    if config.get('target') != target or not engine.strip():
        raise ValueError('target or Engine ID is invalid')
    image = qualification.check_release(release_path)
    manifest = json.loads((release_path / 'release.json').read_text())
    previous = json.loads(previous_path.read_text())
    if not isinstance(previous, dict) or set(previous) != {'release', 'config'} or any(
        not isinstance(previous.get(key), str) or not re.fullmatch(r'sha256:[0-9a-f]{64}', previous[key])
        for key in ('release', 'config')
    ):
        raise ValueError('previous identity must contain release and config digests')
    candidate = {key: manifest[key] for key in ('imageId', 'buildRecord', 'version')}
    if manifest.get('hostExecutor'):
        candidate['hostExecutor'] = manifest['hostExecutor']
    if target == 'executor' and 'hostExecutor' not in candidate:
        raise ValueError('executor target needs a host executor artifact')
    request = {'target': target, 'candidate': candidate, 'previous': previous}
    prompt = ('Call deployment_submit exactly once with this JSON input, then report its request ID. '
              'Do not retry, reconcile, restore, or perform another effect if the response is uncertain: '
              + json.dumps(request, sort_keys=True, separators=(',', ':')))
    return {'scope': 'prepared only', 'engine': engine, 'socket': str(socket_path), 'imageId': image,
            'request': request, 'prompt': prompt,
            'next': 'Verify controller configuration, Engine, release and snapshot, then submit once in a new session. Reconcile uncertain effects using the original request ID.'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--config', required=True, type=Path)
    parser.add_argument('--release', required=True, type=Path)
    parser.add_argument('--previous', required=True, type=Path)
    parser.add_argument('--socket', required=True, type=Path)
    parser.add_argument('--engine', required=True)
    parser.add_argument('--target', choices=['agent', 'executor'], required=True)
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    if not all(p.is_absolute() for p in (args.config, args.release, args.previous, args.socket, args.output)):
        parser.error('all paths must be absolute')
    try:
        plan = prepare(args.config, args.release, args.previous, args.socket, args.engine, args.target)
        fd = os.open(args.output, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
        with os.fdopen(fd, 'w') as file:
            json.dump(plan, file, indent=2)
            file.write('\n')
            file.flush()
            os.fsync(file.fileno())
    except (OSError, ValueError, KeyError, TypeError) as error:
        print(f'cutover plan failed: {type(error).__name__}: {error}', file=sys.stderr)
        return 1
    print('Prepared private cutover plan; no deployment was started.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
