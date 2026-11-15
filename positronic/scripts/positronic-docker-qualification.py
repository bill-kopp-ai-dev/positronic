#!/usr/bin/env python3
"""Read-only preflight for a Docker-first qualification; never deploys or retries effects."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import subprocess


def check_release(path):
    release = json.loads((path / 'release.json').read_text())
    record_bytes = (path / 'build-record.json').read_bytes()
    record = json.loads(record_bytes)
    digest = 'sha256:' + hashlib.sha256(record_bytes).hexdigest()
    if release.get('buildRecord') != digest:
        raise ValueError('build-record digest mismatch')
    if not re.fullmatch(r'sha256:[0-9a-f]{64}', str(release.get('imageId', ''))):
        raise ValueError('release image ID is not immutable')
    if record.get('dirty') is not False:
        raise ValueError('release is not a clean acceptance build')
    for left, right in [('imageId', 'imageId'), ('sourceCommit', 'commit'), ('sourceTree', 'sourceTree')]:
        if not release.get(left) or release[left] != record.get(right):
            raise ValueError(f'release {left} does not match build record')
    if not release.get('version') or release['version'] != record.get('arguments', {}).get('POSITRONIC_VERSION'):
        raise ValueError('release version does not match build record')
    if release.get('hostExecutor') != record.get('hostExecutor'):
        raise ValueError('host executor identity differs from build record')
    if record.get('hostExecutor'):
        executor = record['hostExecutor']
        if release.get('hostExecutor') != executor or executor.get('digest') != 'sha256:' + hashlib.sha256((path / 'executor').read_bytes()).hexdigest():
            raise ValueError('host executor does not match build record')
    return release['imageId']


def run_preflight(args):
    results = []
    def record(name, status, detail):
        results.append({'check': name, 'status': status, 'detail': detail})
    try:
        mode = args.socket.stat().st_mode
        if not stat.S_ISSOCK(mode):
            raise ValueError('selected endpoint is not a Unix socket')
        env = {k: v for k, v in os.environ.items() if k not in ('DOCKER_HOST', 'DOCKER_CONTEXT')}
        result = subprocess.run(['docker', '--host', 'unix://' + str(args.socket), 'info', '--format', '{{.ID}}'],
                                env=env, capture_output=True, text=True, timeout=args.timeout)
        if result.returncode or not result.stdout.strip():
            raise RuntimeError('Docker Engine unavailable or returned no ID')
        if result.stdout.strip() != args.engine:
            raise ValueError('selected Engine ID differs from expected ID')
        record('engine', 'passed', args.engine)
    except (OSError, subprocess.TimeoutExpired, RuntimeError) as error:
        record('engine', 'blocked', type(error).__name__)
    except ValueError as error:
        record('engine', 'failed', str(error))
    try:
        deployment = json.loads(args.deployment.read_text())
        if not isinstance(deployment.get('name'), str) or not deployment['name'] or 'agent-server' not in deployment.get('services', {}):
            raise ValueError('deployment requires a project name and agent-server')
        record('deployment', 'passed', 'project and agent-server present')
    except OSError as error:
        record('deployment', 'blocked', type(error).__name__)
    except (ValueError, TypeError, AttributeError) as error:
        record('deployment', 'failed', str(error))
    try:
        record('release', 'passed', check_release(args.release))
    except OSError as error:
        record('release', 'blocked', type(error).__name__)
    except (ValueError, TypeError, AttributeError) as error:
        record('release', 'failed', str(error))
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--mode', choices=['fixture', 'installation'], required=True)
    parser.add_argument('--socket', type=Path, required=True)
    parser.add_argument('--engine', required=True, help='expected Docker Engine ID')
    parser.add_argument('--deployment', type=Path, required=True, help='Compose JSON path')
    parser.add_argument('--release', type=Path, required=True, help='directory with release.json and build-record.json')
    parser.add_argument('--timeout', type=float, default=10)
    args = parser.parse_args()
    if args.timeout <= 0 or not args.socket.is_absolute() or not args.engine.strip():
        parser.error('socket must be absolute; engine and positive timeout are required')
    results = run_preflight(args)
    print(json.dumps({'mode': args.mode, 'scope': 'read-only preflight only', 'results': results}, indent=2))
    return 0 if all(item['status'] == 'passed' for item in results) else 1


if __name__ == '__main__':
    raise SystemExit(main())
