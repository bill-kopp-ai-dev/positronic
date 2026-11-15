#!/usr/bin/env python3
"""Enable the placement channel on an existing, idle local Docker deployment."""
import argparse
import base64
import datetime
import json
import os
from pathlib import Path
import shutil
import shlex
import subprocess
import urllib.request


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--deployment', type=Path, required=True)
    args = parser.parse_args()
    os.umask(0o077)
    root = args.deployment.resolve(strict=True)
    metadata = json.loads((root / 'deployment.json').read_text())
    stack = json.loads((root / 'compose.json').read_text())
    service_environment = stack['services']['agent-server'].get('environment', {})
    docker_host = service_environment.get('DOCKER_HOST')
    if not docker_host or not docker_host.startswith('unix:///') or service_environment.get('DOCKER_CONTEXT'):
        raise ValueError('Deployment must configure one absolute Unix Docker endpoint')
    docker = ['/usr/bin/docker', '--host', docker_host]
    unit = Path.home() / '.config/systemd/user/positronic-docker.service'
    text = unit.read_text()
    old = 'ExecStartPost=/usr/bin/python3 ' + str(root / 'operate.py') + ' bootcheck ' + str(root)
    if old not in text:
        raise ValueError('Unexpected unit bootcheck; inspect existing deployment before installation')
    if 'x-positronic-placement-channel' in json.loads((root / 'compose.json').read_text()):
        raise ValueError('Placement already installed; preserve existing keys and use the installed launcher')
    unit_lines = text.splitlines()
    unit_lines = [line.replace('/usr/bin/docker info', '/usr/bin/docker --host ' + docker_host + ' info')
                  .replace('/usr/bin/docker compose', '/usr/bin/docker --host ' + docker_host + ' compose')
                  for line in unit_lines]
    if not any(line.startswith('ExecStartPre=/usr/bin/docker --host ' + docker_host + ' info') for line in unit_lines):
        raise ValueError('Docker info preflight not found in service unit')
    if not any(line.startswith('ExecStart=/usr/bin/docker --host ' + docker_host + ' compose') for line in unit_lines):
        raise ValueError('Docker Compose start not found in service unit')
    if not any(line.startswith('ExecStop=/usr/bin/docker --host ' + docker_host + ' compose') for line in unit_lines):
        raise ValueError('Docker Compose stop not found in service unit')
    text = '\n'.join(unit_lines) + '\n'
    password = (root / 'server-password').read_text().strip()
    headers = {'Authorization': 'Basic ' + base64.b64encode(('opencode:' + password).encode()).decode()}
    for route, expected in [('/api/session/active', {'data': {}}), ('/session/status', {})]:
        with urllib.request.urlopen(urllib.request.Request('http://127.0.0.1:' + str(metadata['port']) + route, headers=headers), timeout=30) as response:
            if json.load(response) != expected:
                raise ValueError('A session is working; installation cannot restart the server')
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    backup = Path.home() / '.local/state/positronic/backups' / ('placement-' + stamp)
    backup.mkdir(mode=0o700)
    shutil.copytree(root, backup / 'deployment', symlinks=True, ignore=shutil.ignore_patterns('*.sock'))
    shutil.copy2(Path.home() / '.local/bin/positronic', backup / 'launcher')
    shutil.copytree(Path.home() / '.config/systemd/user', backup / 'units', symlinks=True)
    source = Path(__file__).resolve().parents[1]
    for name in ['positronic-docker-access.py', 'positronic-docker-launch.py']:
        shutil.copy2(source / 'scripts' / name, root / name)
    shutil.copy2(root / 'compose.json', root / 'compose-source.json')
    placement = root / 'placement'
    placement.mkdir(mode=0o700)

    def openssl(*values, input=None):
        subprocess.run(['openssl', *map(str, values)], input=input, check=True, capture_output=True, text=True)

    openssl('genpkey', '-algorithm', 'ED25519', '-out', placement / 'placement-private.pem')
    openssl('pkey', '-in', placement / 'placement-private.pem', '-pubout', '-out', placement / 'placement-public.pem')
    openssl('req', '-x509', '-new', '-nodes', '-subj', '/CN=Positronic local placement CA', '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign,cRLSign', '-days', '365', '-keyout', placement / 'ca-key.pem', '-out', placement / 'tls-ca.pem')
    openssl('req', '-new', '-nodes', '-subj', '/CN=agent-server', '-keyout', placement / 'tls-server-key.pem', '-out', placement / 'server.csr')
    openssl('x509', '-req', '-days', '365', '-CA', placement / 'tls-ca.pem', '-CAkey', placement / 'ca-key.pem', '-CAcreateserial', '-in', placement / 'server.csr', '-out', placement / 'tls-server.pem', '-extfile', '/dev/stdin', input='subjectAltName=DNS:agent-server,IP:127.0.0.1\nextendedKeyUsage=serverAuth\n')
    for file in placement.iterdir():
        file.chmod(0o600)
    shutil.copy2(source / 'runtime/healthcheck.ts', root / 'healthcheck.ts')
    stack = json.loads((root / 'compose-source.json').read_text())
    stack['services']['agent-server']['volumes'].append({'type': 'bind', 'source': str(root / 'healthcheck.ts'), 'target': '/opt/positronic/runtime/healthcheck.ts', 'read_only': True, 'bind': {'create_host_path': False}})
    (root / 'compose-source.json').write_text(json.dumps(stack, indent=2) + '\n')
    subprocess.run(['python3', str(root / 'positronic-docker-access.py'), '--compose', str(root / 'compose-source.json'), '--output', str(root / 'compose.json'), '--temp', metadata['home'] + '/runtime/tmp', '--placement-only', '--placement-directory', str(placement), 'render'], check=True)
    subprocess.run([*docker, 'compose', '-f', str(root / 'compose.json'), 'config', '--quiet'], check=True)
    subprocess.run(['systemctl', '--user', 'stop', 'positronic-docker.service'], check=True)
    shutil.copytree(metadata['home'], backup / 'home', symlinks=True, ignore=shutil.ignore_patterns('cache', 'tmp', '*.sock'))
    launcher = Path.home() / '.local/bin/positronic'
    launcher.write_text('#!/bin/sh\nset -eu\nexec /usr/bin/python3 ' + shlex.quote(str(root / 'positronic-docker-launch.py')) + ' --deployment ' + shlex.quote(str(root)) + ' attach "$@"\n')
    unit.write_text(text.replace(old, 'ExecStartPost=/usr/bin/python3 ' + str(root / 'positronic-docker-launch.py') + ' --deployment ' + str(root) + ' bootcheck'))
    subprocess.run(['systemctl', '--user', 'daemon-reload'], check=True)
    result = subprocess.run(['systemctl', '--user', 'start', 'positronic-docker.service'])
    if result.returncode:
        subprocess.run(['systemctl', '--user', 'stop', 'positronic-docker.service'], check=True)
        shutil.copy2(backup / 'deployment/compose.json', root / 'compose.json')
        shutil.copy2(backup / 'launcher', launcher)
        shutil.copy2(backup / 'units/positronic-docker.service', unit)
        subprocess.run(['systemctl', '--user', 'daemon-reload'], check=True)
        subprocess.run(['systemctl', '--user', 'start', 'positronic-docker.service'], check=True)
        raise RuntimeError('Placement startup failed; previous configuration restored without restoring session history. Backup: ' + str(backup))
    print('Installed placement; backup: ' + str(backup))


if __name__ == '__main__':
    main()
