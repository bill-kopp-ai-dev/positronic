#!/usr/bin/env python3
"""Render a Docker-access deployment and its unit; launch the explicit candidate."""
import argparse
import json
import os
from pathlib import Path
import stat
import sys

ENDPOINT = 'unix:///var/run/docker.sock'


def socket_info(path):
    info = path.stat()
    if not stat.S_ISSOCK(info.st_mode):
        raise ValueError(f'Docker endpoint is not a Unix socket: {path}')
    if info.st_mode & 0o060 != 0o060:
        raise ValueError(f'Docker socket must allow group read and write: {path}')
    return info


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--socket', default='/var/run/docker.sock')
    parser.add_argument('--compose', required=True, type=Path)
    parser.add_argument('--temp', required=True, type=Path)
    parser.add_argument('--output', required=True, type=Path)
    parser.add_argument('--service', default='agent-server')
    parser.add_argument('action', choices=['render', 'run', 'unit', 'attach'])
    parser.add_argument('compose_args', nargs=argparse.REMAINDER)
    args = parser.parse_args()
    socket = Path(args.socket).resolve(strict=True)
    configured = os.environ.get('DOCKER_HOST')
    if os.environ.get('DOCKER_CONTEXT') or (configured and (not configured.startswith('unix://') or Path(configured[7:]).resolve() != socket)):
        raise ValueError('Conflicting Docker endpoint or context in launcher environment')
    info = socket_info(socket)
    temp = args.temp.resolve(strict=True)
    temp_info = temp.stat()
    if not temp.is_dir() or temp_info.st_uid != os.getuid() or stat.S_IMODE(temp_info.st_mode) & 0o077:
        raise ValueError('Shared temporary directory must be owned by the caller and private (0700)')
    if args.action == 'render':
        stack = json.loads(args.compose.read_text())
        service = stack['services'][args.service]
        environment = service.setdefault('environment', {})
        if environment.get('DOCKER_CONTEXT') or environment.get('DOCKER_HOST', ENDPOINT) != ENDPOINT:
            raise ValueError('Conflicting Docker endpoint or context in service')
        environment.update({'DOCKER_HOST': ENDPOINT, 'TMPDIR': str(temp), 'POSITRONIC_MCP_DOCKER_BACKEND': 'direct'})
        groups = service.setdefault('group_add', [])
        if str(info.st_gid) not in [str(group) for group in groups]:
            groups.append(str(info.st_gid))
        volumes = service.setdefault('volumes', [])
        for target in [str(temp), '/var/run/docker.sock']:
            if any(isinstance(item, dict) and item.get('target') == target for item in volumes):
                raise ValueError(f'Mount target already exists: {target}')
        volumes.extend([
            {'type': 'bind', 'source': str(socket), 'target': '/var/run/docker.sock', 'bind': {'create_host_path': False}},
            {'type': 'bind', 'source': str(temp), 'target': str(temp), 'bind': {'create_host_path': False}},
        ])
        if args.output.resolve() == args.compose.resolve():
            raise ValueError('Output must differ from the source deployment')
        stack['x-positronic-docker-socket'] = {'device': info.st_dev, 'inode': info.st_ino}
        descriptor = os.open(args.output, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | os.O_NOFOLLOW, 0o600)
        os.fchmod(descriptor, 0o600)
        with os.fdopen(descriptor, 'w') as file:
            file.write(json.dumps(stack, indent=2) + '\n')
        return
    stack = json.loads(args.output.read_text())
    service = stack['services'][args.service]
    mounts = service['volumes']
    mount = next(item for item in mounts if isinstance(item, dict) and item.get('target') == '/var/run/docker.sock')
    identity = stack['x-positronic-docker-socket']
    if identity != {'device': info.st_dev, 'inode': info.st_ino} or mount['source'] != str(socket) or str(info.st_gid) not in [str(group) for group in service['group_add']]:
        raise ValueError('Socket or GID changed; render again and recreate the agent')
    if service['environment']['DOCKER_HOST'] != ENDPOINT or service['environment'].get('DOCKER_CONTEXT'):
        raise ValueError('Conflicting Docker endpoint or context in rendered service')
    if not any(isinstance(item, dict) and item.get('source') == str(temp) and item.get('target') == str(temp) for item in mounts):
        raise ValueError('Shared temporary path changed; render again')
    if args.action == 'unit':
        command = [sys.executable, str(Path(__file__).resolve()), '--compose', str(args.compose.resolve()), '--temp', str(temp),
                   '--output', str(args.output.resolve()), '--socket', str(socket), '--service', args.service, 'run']
        quoted = ' '.join(json.dumps(value.replace('%', '%%').replace('$', '$$')) for value in command)
        print('[Unit]\nDescription=Positronic Docker deployment\nAfter=docker.service\n'
              '[Service]\nType=oneshot\nRemainAfterExit=yes\nUMask=0077\n'
              f'ExecStart={quoted} up -d --wait --wait-timeout 180\n'
              f'ExecStop={quoted} stop --timeout 60\nTimeoutStartSec=240\nTimeoutStopSec=90\n'
              '[Install]\nWantedBy=default.target')
        return
    env = os.environ.copy()
    env.pop('DOCKER_CONTEXT', None)
    env['DOCKER_HOST'] = f'unix://{socket}'
    command = args.compose_args
    if args.action == 'attach':
        port = service['environment'].get('POSITRONIC_SERVER_PORT', '4096')
        command = ['run', '--rm', '--no-deps', '-e', 'TERM=' + os.environ.get('TERM', 'xterm-256color'), args.service, 'attach', f'http://{args.service}:{port}', *command]
    os.execvpe('docker', ['docker', 'compose', '-f', str(args.output), *command], env)


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, KeyError, StopIteration) as error:
        print(f'positronic-docker-access: {error}', file=sys.stderr)
        sys.exit(1)
