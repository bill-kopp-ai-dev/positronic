#!/usr/bin/env python3
"""Exercise host Docker access using only uniquely named disposable resources."""
import argparse
import hashlib
import json
import os
import re
from pathlib import Path
import secrets
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / 'positronic/scripts/positronic-docker-access.py'
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--socket', type=Path, required=True)
parser.add_argument('--engine', required=True)
parser.add_argument('--release', type=Path, required=True)
parser.add_argument('--deployment', type=Path, required=True, help='Compose JSON for the candidate; never launched directly')
args = parser.parse_args()
if not args.socket.is_absolute() or not args.engine:
    parser.error('an absolute socket and Engine ID are required')
record_data = (args.release / 'build-record.json').read_bytes()
record = json.loads(record_data)
release = json.loads((args.release / 'release.json').read_text())
if (release.get('buildRecord') != 'sha256:' + hashlib.sha256(record_data).hexdigest()
        or release.get('imageId') != record.get('imageId') or record.get('dirty') is not False):
    raise SystemExit('Invalid or dirty release')
IMAGE = release['imageId']
if not re.fullmatch(r'sha256:[0-9a-f]{64}', IMAGE):
    raise SystemExit('Release image ID is not immutable')
deployment = json.loads(args.deployment.read_text())
if not isinstance(deployment.get('name'), str) or not deployment['name'] or deployment.get('services', {}).get('agent-server', {}).get('image') != release['imageId']:
    raise SystemExit('Deployment must identify the exact candidate image and project')
os.environ.pop('DOCKER_CONTEXT', None)
os.environ['DOCKER_HOST'] = 'unix://' + str(args.socket)
name = 'positronic-p2-' + secrets.token_hex(6)
directory = Path(tempfile.mkdtemp(prefix=name + '-'))
directory.chmod(0o700)
shared = directory / 'shared'
shared.mkdir(mode=0o700)
source = directory / 'source.json'
rendered = directory / 'rendered.json'
base = ['python3', str(SCRIPT), '--socket', str(args.socket), '--expected-engine-id', args.engine, '--compose', str(source), '--temp', str(shared), '--output', str(rendered)]


def run(command, **options):
    return subprocess.run([str(x) for x in command], check=True, text=True, **options)


def output(command, **options):
    return run(command, stdout=subprocess.PIPE, **options).stdout.strip()


def inside(*args, input=None):
    return output(['docker', 'exec', '-i', agent, *args], input=input)


try:
    engine = output(['docker', 'info', '--format', '{{.ID}}'])
    if engine != args.engine:
        raise RuntimeError('Selected Engine ID does not match expected Engine')
    source.write_text(json.dumps({'name': name, 'services': {'agent-server': {
        'image': IMAGE, 'pull_policy': 'never', 'user': f'{os.getuid()}:{os.getgid()}',
        'read_only': True, 'cap_drop': ['ALL'], 'security_opt': ['no-new-privileges:true'],
        'entrypoint': ['/bin/sleep'], 'command': ['600'], 'environment': {'HOME': str(shared)},
    }}}))
    run([*base, 'render'])
    run([*base, 'run', 'up', '-d'])
    agent = output(['docker', 'compose', '-f', rendered, 'ps', '-q', 'agent-server'])
    assert inside('docker', 'info', '--format', '{{.ID}}') == engine
    print('engine', engine, 'agent', agent, flush=True)
    assert inside('id', '-u') == str(os.getuid())
    assert output(['docker', 'inspect', '--format', '{{.HostConfig.ReadonlyRootfs}}', agent]) == 'true'
    assert inside('docker', 'buildx', 'inspect', 'default').find('docker') >= 0
    base_tag = name + ':base'
    inside('docker', 'tag', IMAGE, base_tag)
    assert inside('docker', 'image', 'inspect', base_tag, '--format', '{{.Id}}') == IMAGE
    (shared / 'Dockerfile').write_text(f'FROM {base_tag}\nLABEL io.positronic.fixture={name}\nRUN printf fixture > /tmp/positronic-p2\n')
    tag = name + ':fixture'
    inside('docker', 'buildx', 'build', '--builder', 'default', '--load', '-t', tag, str(shared))
    assert inside('docker', 'image', 'inspect', tag, '--format', '{{.Id}}')
    (shared / 'host.txt').write_text('host-to-agent')
    (shared / 'server.ts').write_text('Bun.serve({ hostname: "0.0.0.0", port: 8765, fetch: () => new Response(Bun.file("/data/host.txt")) })\n')
    assert inside('cat', shared / 'host.txt') == 'host-to-agent'
    inside('sh', '-c', f'printf agent-to-host > {shared}/agent.txt')
    assert (shared / 'agent.txt').read_text() == 'agent-to-host'
    network = name + '-network'
    volume = name + '-volume'
    inside('docker', 'network', 'create', '--label', f'fixture={name}', network)
    inside('docker', 'volume', 'create', '--label', f'fixture={name}', volume)
    inside('docker', 'run', '--label', f'fixture={name}', '--rm', '--user', '0:0', '--mount', f'type=volume,src={volume},dst=/volume', '--entrypoint', 'sh', tag, '-c', f'chown {os.getuid()}:{os.getgid()} /volume')
    cid = inside('docker', 'run', '-d', '--memory', '128m', '--cpus', '0.5', '--pids-limit', '64', '--user', f'{os.getuid()}:{os.getgid()}', '--label', f'fixture={name}', '--network', network,
                 '--network-alias', 'web', '--mount', f'type=bind,src={shared},dst=/data',
                 '--mount', f'type=volume,src={volume},dst=/volume', '--entrypoint', 'bun', tag,
                 '/data/server.ts')
    assert inside('docker', 'inspect', '--format', '{{.Id}}', cid) == cid
    host_config = json.loads(inside('docker', 'inspect', '--format', '{{json .HostConfig}}', cid))
    assert host_config['Memory'] == 128 * 1024 * 1024 and host_config['PidsLimit'] == 64 and host_config['NanoCpus'] == 500000000
    assert not host_config['Privileged']
    assert all(mount['Destination'] != '/var/run/docker.sock' for mount in json.loads(inside('docker', 'inspect', '--format', '{{json .Mounts}}', cid)))
    inside('docker', 'exec', cid, 'sh', '-c', 'printf volume-ok > /volume/proof')
    assert inside('docker', 'run', '--label', f'fixture={name}', '--rm', '--mount', f'type=volume,src={volume},dst=/volume', '--entrypoint', 'cat', tag, '/volume/proof') == 'volume-ok'
    inside('docker', 'exec', cid, 'sh', '-c', 'printf sibling > /data/sibling.txt')
    assert (shared / 'sibling.txt').read_text() == 'sibling'
    assert inside('docker', 'run', '--label', f'fixture={name}', '--rm', '-i', '--network', network, '--entrypoint', 'sh', tag,
                  '-c', 'cat; bun -e \'const response=await fetch("http://web:8765/host.txt"); process.stdout.write(await response.text())\'', input='stdin-ok\n') == 'stdin-ok\nhost-to-agent'
    inside('docker', 'logs', cid)
    compose = shared / 'workload.json'
    compose.write_text(json.dumps({'services': {'check': {'image': tag, 'entrypoint': ['sh', '-c', 'printf compose-ok']}}}))
    assert 'compose-ok' in inside('docker', 'compose', '-p', name + 'inner', '-f', compose, 'run', '--rm', 'check')
    inside('docker', 'compose', '-p', name + 'inner', '-f', compose, 'down', '--remove-orphans')
    inside('docker', 'stop', cid)
    inside('docker', 'rm', cid)
    inside('docker', 'volume', 'rm', volume)
    inside('docker', 'network', 'rm', network)
    label = output(['docker', 'image', 'inspect', tag, '--format', '{{index .Config.Labels "io.positronic.fixture"}}'])
    assert label == name
    inside('docker', 'image', 'rm', tag)
    previous = agent
    run([*base, 'run', 'up', '-d', '--force-recreate'])
    agent = output(['docker', 'compose', '-f', rendered, 'ps', '-q', 'agent-server'])
    assert agent != previous and inside('docker', 'info', '--format', '{{.ID}}') == engine
    assert not (directory / 'absent').exists()
    missing = subprocess.run([*base, '--socket', str(directory / 'absent'), 'render'], capture_output=True, text=True)
    assert missing.returncode != 0 and not (directory / 'absent').exists()
    regular = directory / 'regular'
    regular.touch()
    wrong_type = subprocess.run([*base, '--socket', str(regular), 'render'], env={**os.environ, 'DOCKER_HOST': 'unix://' + str(regular)}, capture_output=True, text=True)
    assert wrong_type.returncode != 0 and 'not a Unix socket' in wrong_type.stderr
    conflict = subprocess.run([*base, 'render'], env={**os.environ, 'DOCKER_CONTEXT': 'wrong'}, capture_output=True, text=True)
    assert conflict.returncode != 0 and 'Conflicting Docker endpoint' in conflict.stderr
    print('PASS build/run/inspect/logs/exec/stop/rm, Buildx, Compose, HTTP/stdin and binds', flush=True)
finally:
    # Refuse cleanup against any other Engine, even after a failed test.
    if 'engine' not in globals() or engine != args.engine or output(['docker', 'info', '--format', '{{.ID}}']) != args.engine:
        raise RuntimeError('Engine identity unavailable or changed; fixture evidence retained at ' + str(directory))
    if (shared / 'workload.json').exists():
        subprocess.run(['docker', 'compose', '-p', name + 'inner', '-f', str(shared / 'workload.json'), 'down', '--remove-orphans'], check=True, stdout=subprocess.DEVNULL)
    # Only the unique fixture project and resources labelled with this run are eligible.
    if source.exists():
        subprocess.run(['docker', 'compose', '-f', str(source), 'down', '--remove-orphans'], check=True, stdout=subprocess.DEVNULL)
    for kind in ['container', 'network', 'volume']:
        ids = subprocess.run(['docker', kind, 'ls', '-q', '--filter', f'label=fixture={name}'], text=True, capture_output=True, check=True).stdout.split()
        if ids:
            subprocess.run(['docker', kind, 'rm', *(['-f'] if kind == 'container' else []), *ids], check=True)
    image = subprocess.run(['docker', 'image', 'inspect', name + ':fixture', '--format', '{{index .Config.Labels "io.positronic.fixture"}}'], text=True, capture_output=True)
    if image.returncode == 0 and image.stdout.strip() == name:
        subprocess.run(['docker', 'image', 'rm', name + ':fixture'], check=True, stdout=subprocess.DEVNULL)
    base = subprocess.run(['docker', 'image', 'inspect', name + ':base', '--format', '{{.Id}}'], text=True, capture_output=True)
    if base.returncode == 0 and base.stdout.strip() == IMAGE:
        subprocess.run(['docker', 'image', 'rm', name + ':base'], check=True, stdout=subprocess.DEVNULL)
    assert output(['docker', 'info', '--format', '{{.ID}}']) == engine
    for kind in ['container', 'network', 'volume']:
        assert not output(['docker', kind, 'ls', '-q', '--filter', f'label=fixture={name}'])
        assert not output(['docker', kind, 'ls', '-q', '--filter', f'label=com.docker.compose.project={name}'])
        assert not output(['docker', kind, 'ls', '-q', '--filter', f'label=com.docker.compose.project={name}inner'])
    shutil.rmtree(directory)
