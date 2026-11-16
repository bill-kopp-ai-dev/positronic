#!/usr/bin/env python3
"""Launch the installed Docker TUI through its validated placement channel."""
import argparse
import base64
import json
import os
from pathlib import Path
import ssl
import subprocess
import sys
import time
import urllib.request


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--deployment', required=True, type=Path)
    parser.add_argument('action', choices=['attach', 'bootcheck'])
    parser.add_argument('arguments', nargs=argparse.REMAINDER)
    args = parser.parse_args()
    root = args.deployment.resolve(strict=True)
    metadata = json.loads((root / 'deployment.json').read_text())
    stack = json.loads((root / 'compose.json').read_text())
    service = stack['services']['agent-server']
    environment = service['environment']
    image = service['image']
    docker_host = environment.get('DOCKER_HOST')
    if not docker_host or not docker_host.startswith('unix:///') or environment.get('DOCKER_CONTEXT'):
        raise ValueError('Deployment must configure one absolute Unix Docker endpoint')
    channel = stack['x-positronic-placement-channel']
    context = ssl.create_default_context(cafile=str(Path(channel['directory']) / 'tls-ca.pem'))
    password = (root / 'server-password').read_text().strip()
    headers = {'Authorization': 'Basic ' + base64.b64encode(('opencode:' + password).encode()).decode()}

    def read(route):
        request = urllib.request.Request('https://127.0.0.1:' + str(metadata['port']) + route, headers=headers)
        with urllib.request.urlopen(request, context=context, timeout=30) as response:
            return json.load(response)

    if args.arguments == ['--version']:
        os.execvp('docker', ['docker', '--host', docker_host, 'run', '--rm', '--network', 'none', image, 'version'])
    image_version = subprocess.check_output(
        ['docker', '--host', docker_host, 'image', 'inspect', '--format', '{{ index .Config.Labels "org.opencontainers.image.version" }}', image],
        text=True,
    ).strip()
    if not image_version:
        raise ValueError('Deployment image has no version label')
    health = read('/global/health')
    if not health.get('healthy') or health.get('version') != image_version:
        raise ValueError('Installed server identity/version is not healthy')
    if args.action == 'bootcheck':
        for attempt in range(90):
            installed = read('/experimental/positronic/mcp/installed')
            servers = [server for server in installed['servers'] if server['activated']]
            if servers and all(installed['runtime'].get(server['id'], {}).get('status') == 'ready' for server in servers):
                break
            if attempt == 89:
                raise ValueError('Enabled MCP runtime is not ready')
            time.sleep(1)
        print(json.dumps({'version': health['version'], 'enabledMcpServers': [server['id'] for server in servers]}))
        return
    arguments = args.arguments
    projects = Path(stack['services']['agent-server']['environment']['POSITRONIC_PROJECTS']) / 'Projects'
    explicit = bool(arguments and Path(arguments[0]).is_dir())
    directory = Path(arguments.pop(0)).resolve() if explicit else Path.cwd().resolve()
    if not explicit and not directory.is_relative_to(projects):
        directory = Path(metadata['home'])
    if not directory.is_dir() or not (directory.is_relative_to(projects) or directory == Path(metadata['home'])):
        raise ValueError('Directory is outside the deployment project mounts')
    renderer = [sys.executable, str(root / 'positronic-docker-access.py'), '--compose', str(root / 'compose-source.json'),
                '--output', str(root / 'compose.json'), '--temp', metadata['home'] + '/runtime/tmp']
    docker_access = metadata.get('dockerAccess')
    if docker_access:
        renderer.extend(['--socket', docker_access['socket'], '--expected-engine-id', docker_access['engineId'],
                         '--direct-services', ','.join(docker_access['directServices']),
                         '--update-barrier', docker_access['updateBarrier']])
        if docker_access.get('deploymentAuthorityKey'):
            renderer.extend(['--authority-key', docker_access['deploymentAuthorityKey']])
        if docker_access.get('policyAuthorityDelivery'):
            renderer.append('--policy-authority-delivery')
    renderer.extend(['--placement-only', '--placement-directory', channel['directory']])
    os.environ.pop('DOCKER_CONTEXT', None)
    os.environ['DOCKER_HOST'] = docker_host
    subprocess.run([*renderer, 'render'], check=True)
    os.execv(sys.executable, [*renderer, 'attach', '--dir', str(directory), *arguments])


if __name__ == '__main__':
    main()
