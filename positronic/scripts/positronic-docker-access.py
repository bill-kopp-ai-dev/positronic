#!/usr/bin/env python3
"""Render a Docker-access deployment and its unit; launch the explicit candidate."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import stat
import subprocess
import sys

ENDPOINT = 'unix:///var/run/docker.sock'
DIRECT_SERVICES = ('agent-server', 'mcp-reconciler')
AUTHORITY_KEY_TARGET = '/run/secrets/deployment_authority'
PLACEMENT_PRIVATE_KEY_TARGET = '/run/positronic-placement/private.pem'
PRIVILEGED_TUI_TARGETS = frozenset(('/var/run/docker.sock', AUTHORITY_KEY_TARGET))
SERVER_TLS_KEY_TARGET = '/run/positronic-placement/server-key.pem'
SERVER_TLS_CERT_TARGET = '/run/positronic-placement/server.pem'
POLICY_AUTHORITY_LABEL = 'io.positronic.policy-authority'
POLICY_AUTHORITY_VALUE = 'ed25519-fd-v1'
PRIVILEGED_TUI_ENVIRONMENT = frozenset((
    'DOCKER_HOST',
    'DOCKER_CONTEXT',
    'POSITRONIC_MCP_DOCKER_BACKEND',
    'POSITRONIC_DEPLOYMENT_AUTHORITY_KEY_FILE',
    'POSITRONIC_RUNTIME_POLICY_AUTHORITY_FD',
    'POSITRONIC_PLACEMENT_PUBLIC_KEY_FILE',
    'POSITRONIC_TLS_CERT_FILE',
    'POSITRONIC_TLS_KEY_FILE',
))


def private_directory(value):
    path = Path(value)
    if not path.is_absolute() or path.resolve(strict=True) != path:
        raise ValueError('update barrier must be an existing canonical absolute path')
    info = path.stat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise ValueError('update barrier must be private and owner-controlled')
    return path


def private_file(value):
    path = Path(value)
    if not path.is_absolute() or path.resolve(strict=True) != path:
        raise ValueError('authority key must be an existing canonical absolute path')
    info = path.stat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077 or info.st_nlink != 1:
        raise ValueError('authority key must be a private owner-controlled regular file')
    return path, info


def placement_files(directory):
    placement = private_directory(directory)
    files = {name: placement / name for name in ('placement-private.pem', 'placement-public.pem', 'tls-ca.pem', 'tls-server.pem', 'tls-server-key.pem')}
    infos = {name: private_file(path)[1] for name, path in files.items()}
    if infos['placement-private.pem'].st_nlink != 1 or infos['placement-public.pem'].st_nlink != 1:
        raise ValueError('Placement keys must not have hard links')
    public = subprocess.run(['/usr/bin/openssl', 'pkey', '-pubout', '-in', str(files['placement-private.pem'])], check=True, capture_output=True).stdout
    expected = files['placement-public.pem'].read_bytes()
    normalized = subprocess.run(['/usr/bin/openssl', 'pkey', '-pubin', '-pubout'], input=expected, check=True, capture_output=True).stdout
    if public != normalized:
        raise ValueError('Placement key pair does not match')
    cert = subprocess.run(['/usr/bin/openssl', 'x509', '-in', str(files['tls-server.pem']), '-noout', '-checkend', '0', '-ext', 'subjectAltName'], check=True, capture_output=True, text=True).stdout
    if 'DNS:agent-server' not in cert:
        raise ValueError('TLS server certificate must contain SAN agent-server')
    cert_public = subprocess.run(['/usr/bin/openssl', 'x509', '-in', str(files['tls-server.pem']), '-pubkey', '-noout'], check=True, capture_output=True).stdout
    key_public = subprocess.run(['/usr/bin/openssl', 'pkey', '-in', str(files['tls-server-key.pem']), '-pubout'], check=True, capture_output=True).stdout
    if cert_public != key_public:
        raise ValueError('TLS server certificate and key do not match')
    return placement, files, infos


def assert_no_broad_mount(service, placement):
    for volume in service.get('volumes', []):
        if not isinstance(volume, dict) or volume.get('type', 'bind') != 'bind' or not volume.get('source'):
            continue
        source = Path(volume['source'])
        try:
            placement.relative_to(source.resolve())
        except ValueError:
            continue
        raise ValueError('Placement directory is covered by a broad service mount')


def socket_info(path):
    info = path.stat()
    if not stat.S_ISSOCK(info.st_mode):
        raise ValueError(f'Docker endpoint is not a Unix socket: {path}')
    if info.st_mode & 0o060 != 0o060:
        raise ValueError(f'Docker socket must allow group read and write: {path}')
    return info


def validate_engine(socket, expected):
    if not expected:
        return
    result = subprocess.run(['docker', '--host', f'unix://{socket}', 'info', '--format', '{{.ID}}'], check=True, capture_output=True, text=True)
    if result.stdout.strip() != expected:
        raise ValueError('Docker Engine ID changed; deployment configuration does not match this Engine')


def assert_tui_boundary(service):
    environment = service.get('environment', {})
    if PRIVILEGED_TUI_ENVIRONMENT.intersection(environment):
        raise ValueError('TUI service crosses the placement trust boundary')
    for volume in service.get('volumes', []):
        if not isinstance(volume, dict):
            continue
        if volume.get('target') in PRIVILEGED_TUI_TARGETS or volume.get('target') == SERVER_TLS_KEY_TARGET:
            raise ValueError('TUI service crosses the placement trust boundary')
        if volume.get('target') == PLACEMENT_PRIVATE_KEY_TARGET and volume.get('read_only') is not True:
            raise ValueError('Placement private key must be read-only in the TUI service')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--socket', default='/var/run/docker.sock')
    parser.add_argument('--expected-engine-id')
    parser.add_argument('--compose', required=True, type=Path)
    parser.add_argument('--temp', required=True, type=Path)
    parser.add_argument('--output', required=True, type=Path)
    parser.add_argument('--service', default='agent-server')
    parser.add_argument('--direct-services')
    parser.add_argument('--update-barrier', type=Path)
    parser.add_argument('--authority-key', type=Path)
    parser.add_argument('--policy-authority-delivery', action='store_true', help='configure one-shot stdin delivery by the host executor; never mounts the private key')
    parser.add_argument('--placement-directory', type=Path)
    parser.add_argument('--placement-only', action='store_true', help='Keep the existing Docker backend while enabling the authenticated TUI channel')
    parser.add_argument('action', choices=['render', 'run', 'unit', 'attach'])
    parser.add_argument('compose_args', nargs=argparse.REMAINDER)
    args = parser.parse_args()
    socket = Path(args.socket).resolve(strict=True)
    configured = os.environ.get('DOCKER_HOST')
    if os.environ.get('DOCKER_CONTEXT') or (configured and (not configured.startswith('unix://') or Path(configured[7:]).resolve() != socket)):
        raise ValueError('Conflicting Docker endpoint or context in launcher environment')
    info = socket_info(socket)
    validate_engine(socket, args.expected_engine_id)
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
        direct_services = args.direct_services.split(',') if args.direct_services else [name for name in DIRECT_SERVICES if name in stack['services']]
        if len(direct_services) != len(set(direct_services)) or any(name not in stack['services'] for name in direct_services):
            raise ValueError('Direct Docker services must name unique services in the Compose source')
        if not args.placement_only:
            for name in direct_services:
                direct = stack['services'][name]
                direct_environment = direct.setdefault('environment', {})
                if direct_environment.get('DOCKER_CONTEXT') or direct_environment.get('DOCKER_HOST', ENDPOINT) != ENDPOINT:
                    raise ValueError(f'Conflicting Docker endpoint or context in service {name}')
                direct_environment.update({'DOCKER_HOST': ENDPOINT, 'TMPDIR': str(temp), 'POSITRONIC_MCP_DOCKER_BACKEND': 'direct'})
                groups = direct.setdefault('group_add', [])
                if str(info.st_gid) not in [str(group) for group in groups]:
                    groups.append(str(info.st_gid))
                direct_volumes = direct.setdefault('volumes', [])
                for target, source in (('/var/run/docker.sock', str(socket)), (str(temp), str(temp))):
                    existing = [item for item in direct_volumes if isinstance(item, dict) and item.get('target') == target]
                    if existing:
                        if len(existing) != 1 or existing[0].get('type') != 'bind' or existing[0].get('source') != source:
                            raise ValueError(f'Conflicting mount target in service {name}: {target}')
                        existing[0].setdefault('bind', {})['create_host_path'] = False
                        continue
                    direct_volumes.append({'type': 'bind', 'source': source, 'target': target, 'bind': {'create_host_path': False}})
        volumes = service.setdefault('volumes', [])
        for target, source in ([] if args.placement_only else [('/var/run/docker.sock', str(socket)), (str(temp), str(temp))]):
            existing = [item for item in volumes if isinstance(item, dict) and item.get('target') == target]
            if existing:
                if len(existing) != 1 or existing[0].get('type') != 'bind' or existing[0].get('source') != source:
                    raise ValueError(f'Conflicting mount target: {target}')
                continue
            volumes.append({'type': 'bind', 'source': source, 'target': target, 'bind': {'create_host_path': False}})
        if args.update_barrier:
            barrier = private_directory(args.update_barrier)
            for name, entry in stack['services'].items():
                barrier_environment = entry.setdefault('environment', {})
                if barrier_environment.get('POSITRONIC_UPDATE_BARRIER_DIR') not in (None, str(barrier)):
                    raise ValueError(f'Conflicting update barrier in service {name}')
                barrier_volumes = entry.setdefault('volumes', [])
                if any(isinstance(item, dict) and item.get('target') == str(barrier) for item in barrier_volumes):
                    raise ValueError(f'Update barrier mount already exists in service {name}')
                barrier_environment['POSITRONIC_UPDATE_BARRIER_DIR'] = str(barrier)
                barrier_volumes.append({'type': 'bind', 'source': str(barrier), 'target': str(barrier),
                                        'bind': {'create_host_path': False}})
            stack['x-positronic-update-barrier'] = {'path': str(barrier), 'device': barrier.stat().st_dev,
                                                    'inode': barrier.stat().st_ino}
        if args.authority_key:
            key, key_info = private_file(args.authority_key)
            authority_environment = service.setdefault('environment', {})
            if authority_environment.get('POSITRONIC_DEPLOYMENT_AUTHORITY_KEY_FILE') not in (None, AUTHORITY_KEY_TARGET):
                raise ValueError('Conflicting deployment authority key path')
            if any(isinstance(item, dict) and item.get('target') == AUTHORITY_KEY_TARGET for item in volumes):
                raise ValueError('Deployment authority mount already exists')
            authority_environment['POSITRONIC_DEPLOYMENT_AUTHORITY_KEY_FILE'] = AUTHORITY_KEY_TARGET
            volumes.append({'type': 'bind', 'source': str(key), 'target': AUTHORITY_KEY_TARGET, 'read_only': True,
                            'bind': {'create_host_path': False}})
            stack['x-positronic-deployment-authority'] = {'source': str(key), 'device': key_info.st_dev,
                                                           'inode': key_info.st_ino}
        if args.policy_authority_delivery:
            if not isinstance(stack.get('name'), str) or not stack['name']:
                raise ValueError('Compose project name is required for policy authority delivery')
            policy_environment = service.setdefault('environment', {})
            if policy_environment.get('POSITRONIC_RUNTIME_POLICY_AUTHORITY_FD') not in (None, '0'):
                raise ValueError('Conflicting runtime policy authority descriptor')
            policy_environment['POSITRONIC_RUNTIME_POLICY_AUTHORITY_FD'] = '0'
            service['stdin_open'] = True
            service['tty'] = False
            labels = service.setdefault('labels', {})
            if not isinstance(labels, dict) or labels.get(POLICY_AUTHORITY_LABEL) not in (None, POLICY_AUTHORITY_VALUE):
                raise ValueError('Conflicting runtime policy authority image label')
            labels[POLICY_AUTHORITY_LABEL] = POLICY_AUTHORITY_VALUE
            stack['x-positronic-policy-authority'] = {
                'service': args.service,
                'container': f"{stack['name']}-{args.service}-1",
                'delivery': 'host-executor-attach-once',
                'privateKeyMount': False,
            }
        elif 'x-positronic-policy-authority' in stack:
            raise ValueError('Policy authority delivery flag required for this rendered deployment')
        if args.placement_directory:
            placement, files, file_infos = placement_files(args.placement_directory)
            assert_no_broad_mount(service, placement)
            targets = {
                'placement-public.pem': '/run/positronic-placement/public.pem',
                'tls-server.pem': '/run/positronic-placement/server.pem',
                'tls-server-key.pem': '/run/positronic-placement/server-key.pem',
                'tls-ca.pem': '/run/positronic-placement/ca.pem',
            }
            cert_der = subprocess.run(['/usr/bin/openssl', 'x509', '-in', str(files['tls-server.pem']), '-outform', 'DER'], check=True, capture_output=True).stdout
            cert_pin = hashlib.sha256(cert_der).hexdigest()
            for name, target in targets.items():
                volumes.append({'type': 'bind', 'source': str(files[name]), 'target': target, 'read_only': True, 'bind': {'create_host_path': False}})
            environment.update({
                'POSITRONIC_PLACEMENT_PUBLIC_KEY_FILE': targets['placement-public.pem'],
                'POSITRONIC_TLS_CERT_FILE': targets['tls-server.pem'],
                'POSITRONIC_TLS_KEY_FILE': targets['tls-server-key.pem'],
                'POSITRONIC_TLS_CA_FILE': targets['tls-ca.pem'],
                'POSITRONIC_TLS_SERVER_NAME': 'agent-server',
                'POSITRONIC_TLS_SERVER_CERT_SHA256': cert_pin,
            })
            tui = {**service, 'environment': dict(environment), 'labels': dict(service.get('labels', {})), 'volumes': [volume for volume in volumes if volume.get('target') not in ('/var/run/docker.sock', str(temp), AUTHORITY_KEY_TARGET, SERVER_TLS_KEY_TARGET)]}
            tui['environment'].pop('DOCKER_HOST', None)
            # Removing a Compose override leaves the image's TMPDIR in effect.
            # Keep TUI scratch data on its own writable container filesystem.
            tui['environment']['TMPDIR'] = '/tmp'
            tui['tmpfs'] = ['/tmp:rw,exec,nosuid,nodev,size=256m,mode=1777']
            tui['environment'].pop('POSITRONIC_MCP_DOCKER_BACKEND', None)
            tui['environment'].pop('POSITRONIC_DEPLOYMENT_AUTHORITY_KEY_FILE', None)
            tui['environment'].pop('POSITRONIC_RUNTIME_POLICY_AUTHORITY_FD', None)
            tui['environment'].pop('POSITRONIC_PLACEMENT_PUBLIC_KEY_FILE', None)
            tui['environment'].pop('POSITRONIC_TLS_CERT_FILE', None)
            tui['environment'].pop('POSITRONIC_TLS_KEY_FILE', None)
            tui['environment']['POSITRONIC_PLACEMENT_PRIVATE_KEY_FILE'] = '/run/positronic-placement/private.pem'
            tui['environment']['NODE_EXTRA_CA_CERTS'] = targets['tls-ca.pem']
            tui['environment']['POSITRONIC_TLS_CA_FILE'] = targets['tls-ca.pem']
            tui['environment']['POSITRONIC_TLS_SERVER_NAME'] = 'agent-server'
            tui['environment']['POSITRONIC_TLS_SERVER_CERT_SHA256'] = cert_pin
            tui['environment']['POSITRONIC_TLS_SERVER_CERT_FILE'] = targets['tls-server.pem']
            tui['profiles'] = ['interactive']
            tui['stdin_open'] = True
            tui['tty'] = False
            tui_labels = tui.get('labels')
            if isinstance(tui_labels, dict):
                tui_labels.pop(POLICY_AUTHORITY_LABEL, None)
            tui['healthcheck'] = {'disable': True}
            tui['command'] = ['attach', 'https://agent-server:' + environment.get('POSITRONIC_SERVER_PORT', '4096')]
            tui.pop('ports', None)
            tui.pop('hostname', None)
            tui.pop('depends_on', None)
            tui['volumes'] = [volume for volume in tui['volumes'] if volume.get('target') not in (targets['tls-ca.pem'], targets['tls-server.pem'])]
            tui['volumes'].extend([
                {'type': 'bind', 'source': str(files['placement-private.pem']), 'target': '/run/positronic-placement/private.pem', 'read_only': True, 'bind': {'create_host_path': False}},
                {'type': 'bind', 'source': str(files['tls-ca.pem']), 'target': targets['tls-ca.pem'], 'read_only': True, 'bind': {'create_host_path': False}},
                {'type': 'bind', 'source': str(files['tls-server.pem']), 'target': targets['tls-server.pem'], 'read_only': True, 'bind': {'create_host_path': False}},
            ])
            stack['services']['tui'] = tui
            for name, companion in stack['services'].items():
                if name in (args.service, 'tui'):
                    continue
                companion_env = companion.setdefault('environment', {})
                if companion_env.get('POSITRONIC_AGENT_URL', '').startswith('http://' + args.service + ':'):
                    companion_env['POSITRONIC_AGENT_URL'] = companion_env['POSITRONIC_AGENT_URL'].replace('http://', 'https://', 1)
                    companion_env['NODE_EXTRA_CA_CERTS'] = targets['tls-ca.pem']
                    companion.setdefault('volumes', []).append({'type': 'bind', 'source': str(files['tls-ca.pem']), 'target': targets['tls-ca.pem'], 'read_only': True, 'bind': {'create_host_path': False}})
            assert_no_broad_mount(tui, placement)
            assert_tui_boundary(tui)
            stack['x-positronic-placement-channel'] = {
                'directory': str(placement), 'device': placement.stat().st_dev, 'inode': placement.stat().st_ino,
                'files': {name: {'device': info.st_dev, 'inode': info.st_ino} for name, info in file_infos.items()},
                'server_cert_sha256': cert_pin,
            }
        if args.output.resolve() == args.compose.resolve():
            raise ValueError('Output must differ from the source deployment')
        stack['x-positronic-docker-socket'] = {'device': info.st_dev, 'inode': info.st_ino}
        if args.expected_engine_id:
            stack['x-positronic-docker-engine'] = {'id': args.expected_engine_id}
        descriptor = os.open(args.output, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | os.O_NOFOLLOW, 0o600)
        os.fchmod(descriptor, 0o600)
        with os.fdopen(descriptor, 'w') as file:
            file.write(json.dumps(stack, indent=2) + '\n')
        return
    stack = json.loads(args.output.read_text())
    service = stack['services'][args.service]
    mounts = service['volumes']
    mount = next((item for item in mounts if isinstance(item, dict) and item.get('target') == '/var/run/docker.sock'), None)
    identity = stack['x-positronic-docker-socket']
    if not args.placement_only and (identity != {'device': info.st_dev, 'inode': info.st_ino} or not mount or mount['source'] != str(socket) or str(info.st_gid) not in [str(group) for group in service['group_add']]):
        raise ValueError('Socket or GID changed; render again and recreate the agent')
    expected_engine = stack.get('x-positronic-docker-engine', {}).get('id')
    if expected_engine != args.expected_engine_id:
        raise ValueError('Expected Docker Engine ID changed; render again')
    if not args.placement_only and (service['environment']['DOCKER_HOST'] != ENDPOINT or service['environment'].get('DOCKER_CONTEXT')):
        raise ValueError('Conflicting Docker endpoint or context in rendered service')
    if not args.placement_only:
        direct_services = args.direct_services.split(',') if args.direct_services else [name for name in DIRECT_SERVICES if name in stack['services']]
        for name in direct_services:
            direct = stack['services'].get(name)
            if not direct or direct.get('environment', {}).get('DOCKER_HOST') != ENDPOINT or direct.get('environment', {}).get('DOCKER_CONTEXT'):
                raise ValueError(f'Direct Docker configuration changed in service {name}; render again')
            if direct['environment'].get('POSITRONIC_MCP_DOCKER_BACKEND') != 'direct' or direct['environment'].get('TMPDIR') != str(temp):
                raise ValueError(f'Direct Docker backend or staging changed in service {name}; render again')
            if str(info.st_gid) not in [str(group) for group in direct.get('group_add', [])]:
                raise ValueError(f'Docker socket group changed in service {name}; render again')
            if not any(isinstance(item, dict) and item.get('source') == str(socket) and item.get('target') == '/var/run/docker.sock' for item in direct.get('volumes', [])):
                raise ValueError(f'Docker socket mount changed in service {name}; render again')
            if not any(isinstance(item, dict) and item.get('source') == str(temp) and item.get('target') == str(temp) for item in direct.get('volumes', [])):
                raise ValueError(f'Shared temporary path changed in service {name}; render again')
    if not args.placement_only and not any(isinstance(item, dict) and item.get('source') == str(temp) and item.get('target') == str(temp) for item in mounts):
        raise ValueError('Shared temporary path changed; render again')
    if args.update_barrier:
        barrier = private_directory(args.update_barrier)
        identity = stack.get('x-positronic-update-barrier')
        if identity != {'path': str(barrier), 'device': barrier.stat().st_dev, 'inode': barrier.stat().st_ino}:
            raise ValueError('Update barrier changed; render again')
        for service_name, entry in stack['services'].items():
            if entry.get('environment', {}).get('POSITRONIC_UPDATE_BARRIER_DIR') != str(barrier) or not any(
                isinstance(item, dict) and item.get('source') == str(barrier) and item.get('target') == str(barrier)
                for item in entry.get('volumes', [])
            ):
                raise ValueError(f'Update barrier binding changed in service {service_name}; render again')
    elif 'x-positronic-update-barrier' in stack:
        raise ValueError('Update barrier parameters required to launch this rendered deployment')
    if args.authority_key:
        key, key_info = private_file(args.authority_key)
        identity = stack.get('x-positronic-deployment-authority')
        if identity != {'source': str(key), 'device': key_info.st_dev, 'inode': key_info.st_ino}:
            raise ValueError('Deployment authority key changed; render again')
        if service['environment'].get('POSITRONIC_DEPLOYMENT_AUTHORITY_KEY_FILE') != AUTHORITY_KEY_TARGET or not any(
            isinstance(item, dict) and item.get('source') == str(key) and item.get('target') == AUTHORITY_KEY_TARGET
            and item.get('read_only') is True for item in mounts
        ):
            raise ValueError('Deployment authority binding changed; render again')
    elif 'x-positronic-deployment-authority' in stack:
        raise ValueError('Authority key parameter required to launch this rendered deployment')
    policy_delivery = stack.get('x-positronic-policy-authority')
    if args.policy_authority_delivery:
        expected = {
            'service': args.service,
            'container': f"{stack.get('name')}-{args.service}-1",
            'delivery': 'host-executor-attach-once',
            'privateKeyMount': False,
        }
        if policy_delivery != expected or service.get('stdin_open') is not True or service.get('tty') is not False or service.get('environment', {}).get('POSITRONIC_RUNTIME_POLICY_AUTHORITY_FD') != '0' or service.get('labels', {}).get(POLICY_AUTHORITY_LABEL) != POLICY_AUTHORITY_VALUE:
            raise ValueError('Runtime policy authority delivery changed; render again')
        if any(isinstance(item, dict) and item.get('target') in ('/run/secrets/runtime_policy_authority', '/run/secrets/policy_authority') for item in mounts):
            raise ValueError('Runtime policy private key must not be mounted in the agent')
    elif policy_delivery:
        raise ValueError('Policy authority delivery parameters required for this rendered deployment')
    placement_identity = stack.get('x-positronic-placement-channel')
    if args.placement_directory:
        placement, files, file_infos = placement_files(args.placement_directory)
        if not placement_identity or placement_identity.get('directory') != str(placement) or placement_identity.get('device') != placement.stat().st_dev or placement_identity.get('inode') != placement.stat().st_ino:
            raise ValueError('Placement directory changed; render again')
        expected_files = placement_identity.get('files', {})
        if any(expected_files.get(name) != {'device': info.st_dev, 'inode': info.st_ino} for name, info in file_infos.items()):
            raise ValueError('Placement material changed; render again')
        cert_der = subprocess.run(['/usr/bin/openssl', 'x509', '-in', str(files['tls-server.pem']), '-outform', 'DER'], check=True, capture_output=True).stdout
        if placement_identity.get('server_cert_sha256') != hashlib.sha256(cert_der).hexdigest():
            raise ValueError('Placement certificate changed; render again')
        assert_no_broad_mount(service, placement)
    elif placement_identity:
        raise ValueError('Placement parameters required to launch this rendered deployment')
    if args.action == 'unit':
        command = [sys.executable, str(Path(__file__).resolve()), '--compose', str(args.compose.resolve()), '--temp', str(temp),
                   '--output', str(args.output.resolve()), '--socket', str(socket), '--service', args.service]
        if args.expected_engine_id:
            command.extend(['--expected-engine-id', args.expected_engine_id])
        if args.direct_services:
            command.extend(['--direct-services', ','.join(args.direct_services.split(','))])
        if args.update_barrier:
            command.extend(['--update-barrier', str(private_directory(args.update_barrier))])
        if args.authority_key:
            command.extend(['--authority-key', str(private_file(args.authority_key)[0])])
        if args.policy_authority_delivery:
            command.append('--policy-authority-delivery')
        if args.placement_directory:
            command.extend(['--placement-directory', str(private_directory(args.placement_directory))])
        if args.placement_only:
            command.append('--placement-only')
        command.append('run')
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
        if 'tui' in stack['services']:
            assert_tui_boundary(stack['services']['tui'])
        port = service['environment'].get('POSITRONIC_SERVER_PORT', '4096')
        # An attach is a short-lived client, not the server process.  Do not
        # inherit the server healthcheck into this one-off container: its
        # localhost probe cannot reach the server in the sibling service and
        # would report a healthy session as unhealthy.
        command = [
            'run', '--rm', '--no-deps',
            '-e', 'TERM=' + os.environ.get('TERM', 'xterm-256color'),
            'tui' if 'tui' in json.loads(args.output.read_text())['services'] else args.service,
            'attach', f'https://{args.service}:{port}', *command,
        ]
    os.execvpe('docker', ['docker', 'compose', '-f', str(args.output), *command], env)


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, KeyError, StopIteration) as error:
        print(f'positronic-docker-access: {error}', file=sys.stderr)
        sys.exit(1)
