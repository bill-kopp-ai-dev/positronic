#!/usr/bin/env python3
"""Exercise the rendered deployment's user unit, server and attach launcher."""
import argparse
import base64
import hashlib
import uuid
import json
import fcntl
import pty
import re
import select
import struct
import termios
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import tempfile
import time

ROOT = Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser()
parser.add_argument('--mcp', action='store_true')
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
        or release.get('imageId') != record.get('imageId') or record.get('dirty') is not False
        or not re.fullmatch(r'sha256:[0-9a-f]{64}', str(release.get('imageId', '')))):
    raise SystemExit('Invalid or dirty release')
deployment = json.loads(args.deployment.read_text())
if not isinstance(deployment.get('name'), str) or not deployment['name'] or deployment.get('services', {}).get('agent-server', {}).get('image') != release['imageId']:
    raise SystemExit('Deployment must identify the exact candidate image and project')
os.environ.pop('DOCKER_CONTEXT', None)
os.environ['DOCKER_HOST'] = 'unix://' + str(args.socket)
name = 'positronic-p2-unit-' + secrets.token_hex(6)
directory = Path(tempfile.mkdtemp(prefix=name + '-'))
directory.chmod(0o700)
source = directory / 'compose.json'
rendered = directory / 'rendered.json'
shared = directory / 'shared'
home = directory / 'process-home'
for path in [shared, home]: path.mkdir(mode=0o700)
placement = directory / 'placement'
placement.mkdir(mode=0o700)
password = directory / 'password'
password.write_text('synthetic-deployment-fixture-only\n'); password.chmod(0o600)
command = ['python3', str(ROOT / 'positronic/scripts/positronic-docker-access.py'), '--socket', str(args.socket), '--expected-engine-id', args.engine, '--compose', str(source), '--output', str(rendered), '--temp', str(shared), '--placement-directory', str(placement)]


def run(values, **options):
    return subprocess.run([str(x) for x in values], check=True, text=True, **options)


def output(values):
    return run(values, stdout=subprocess.PIPE).stdout.strip()


success = False
try:
    run(['openssl', 'genpkey', '-algorithm', 'ED25519', '-out', placement / 'placement-private.pem'])
    run(['openssl', 'pkey', '-in', placement / 'placement-private.pem', '-pubout', '-out', placement / 'placement-public.pem'])
    run(['openssl', 'req', '-x509', '-new', '-nodes', '-subj', '/CN=positronic-q4-fixture-ca', '-days', '1',
         '-keyout', placement / 'ca-key.pem', '-out', placement / 'tls-ca.pem'])
    run(['openssl', 'req', '-new', '-nodes', '-subj', '/CN=agent-server', '-addext', 'subjectAltName=DNS:agent-server',
         '-keyout', placement / 'tls-server-key.pem', '-out', placement / 'server.csr'])
    run(['openssl', 'x509', '-req', '-days', '1', '-CA', placement / 'tls-ca.pem', '-CAkey', placement / 'ca-key.pem',
         '-CAcreateserial', '-in', placement / 'server.csr', '-out', placement / 'tls-server.pem', '-extfile', '/dev/stdin'],
        input='subjectAltName=DNS:agent-server\n')
    for path in placement.iterdir(): path.chmod(0o600)
    engine = output(['docker', 'info', '--format', '{{.ID}}'])
    if engine != args.engine:
        raise RuntimeError('Selected Engine ID does not match expected Engine')
    service = {'image': release['imageId'], 'pull_policy': 'never', 'init': True, 'command': ['server'], 'user': f'{os.getuid()}:{os.getgid()}',
               'read_only': True, 'cap_drop': ['ALL'], 'security_opt': ['no-new-privileges:true'], 'working_dir': str(home),
               'environment': {'HOME': str(home), 'POSITRONIC_HOME': str(home / '.positronic'), 'POSITRONIC_PROJECTS': str(home),
                               'POSITRONIC_SERVER_PORT': '4096', 'POSITRONIC_SERVER_PASSWORD_FILE': '/run/secrets/server_password',
                               'OPENCODE_DISABLE_MODELS_FETCH': 'true'},
               'volumes': [{'type': 'bind', 'source': str(home), 'target': str(home), 'bind': {'create_host_path': False}},
                           {'type': 'bind', 'source': str(password), 'target': '/run/secrets/server_password', 'read_only': True, 'bind': {'create_host_path': False}}],
               'healthcheck': {'interval': '2s', 'timeout': '5s', 'start_period': '5s', 'retries': 30}}
    services = {'agent-server': service}
    if args.mcp:
        sibling_tag = name + ':mcp'
        run(['docker', 'build', '--pull=false', '--build-arg', 'FIXTURE_BASE=alpine:3', '--label', 'io.positronic.fixture=' + name, '-t', sibling_tag, ROOT / 'tests/integration/mcp-local-image-smoke'])
        sibling_image = output(['docker', 'image', 'inspect', sibling_tag, '--format', '{{.Id}}'])
        companion = {**service, 'entrypoint': ['bun', '/opt/positronic/runtime/mcp-reconcile.ts'], 'command': [],
                     'environment': {**service['environment'], 'POSITRONIC_AGENT_URL': 'http://agent-server:4096'},
                     'healthcheck': {'disable': True}, 'depends_on': {'agent-server': {'condition': 'service_healthy'}}}
        services['mcp-reconciler'] = companion
    source.write_text(json.dumps({'name': name, 'services': services}))
    run([*command, 'render'])
    if args.mcp:
        def cli(*values):
            return output([*command, 'run', 'run', '--rm', '--no-deps', 'agent-server', 'mcp', 'server', *values])
        cli('authorize-local', sibling_image, '0')

    unit = output([*command, 'unit'])
    unit_file = directory / (name + '.service'); unit_file.write_text(unit)
    run(['systemd-analyze', '--user', 'verify', unit_file])
    stop = next(line.removeprefix('ExecStop=') for line in unit.splitlines() if line.startswith('ExecStop='))
    run(['systemd-run', '--user', '--unit', name, '--property=Type=oneshot', '--property=RemainAfterExit=yes',
         '--property=TimeoutStartSec=240', '--property=ExecStop=' + stop, *command, 'run', 'up', '-d', '--wait', '--wait-timeout', '180'])
    deadline = time.monotonic() + 190
    while output(['systemctl', '--user', 'show', name, '-p', 'ActiveState', '--value']) != 'active':
        assert time.monotonic() < deadline
        time.sleep(1)
    cid = output(['docker', 'compose', '-f', rendered, 'ps', '-q', 'agent-server'])
    assert output(['docker', 'exec', cid, 'docker', 'info', '--format', '{{.ID}}']) == output(['docker', 'info', '--format', '{{.ID}}'])
    proof = '''import {readdir,readFile} from "node:fs/promises";
      const processes=await readdir("/proc");
      for(const pid of processes.filter(p=>/^\\d+$/.test(p))){
        const cmd=await readFile(`/proc/${pid}/cmdline`,"utf8").catch(()=>"");
        if(!cmd.includes("opencode")||!cmd.includes("serve"))continue;
        const env=await readFile(`/proc/${pid}/environ`,"utf8");
        if(!env.split("\\0").includes("TMPDIR="+process.env.TMPDIR))throw new Error("TMPDIR overridden");
        console.log("server-shared-tmp-ok");process.exit(0);
      } throw new Error("server process missing");'''
    assert 'server-shared-tmp-ok' in output(['docker', 'exec', cid, 'bun', '-e', proof])
    if args.mcp:
        def api(payload, route='managed/command'):
            script = """const auth='Basic '+Buffer.from('opencode:'+(await Bun.file('/run/secrets/server_password').text()).trim()).toString('base64');
              const file=Bun.file(process.env.POSITRONIC_HOME+'/mcp/operator.token');
              const url='https://agent-server:4096/experimental/positronic/mcp/PATH?directory='+encodeURIComponent(process.env.POSITRONIC_HOME);
              const send=(token)=>fetch(url,{method:'POST',headers:{Authorization:auth,'x-positronic-operator':token,'content-type':'application/json'},body:JSON.stringify(PAYLOAD)});
              const first=await send(await file.exists()?(await file.text()).trim():'fixture-bootstrap');
              const response=first.status===401?await send((await Bun.file(file.name).text()).trim()):first;
              if(!response.ok)throw new Error('HTTP '+response.status+' '+await response.text());console.log(await response.text());""".replace('PAYLOAD', json.dumps(payload)).replace('mcp/PATH?', 'mcp/' + route + '?')
            return json.loads(output(['docker', 'exec', '-e', 'NODE_EXTRA_CA_CERTS=/run/positronic-placement/ca.pem', cid, 'bun', '-e', script]))
        installed = api({'action': 'install', 'id': 'fixture', 'displayName': 'Fixture', 'description': '', 'version': '1',
                         'scope': 'global', 'source': {'type': 'local-image', 'imageId': sibling_image}})
        api({'action': 'save-config', 'id': 'fixture', 'network': 'none', 'mounts': [], 'allowedTools': ['ping'], 'revision': 0,
             'env': {'POSITRONIC_FIXTURE_TOOL': 'ping'}})
        active = api({'action': 'activate', 'id': 'fixture', 'activated': True, 'revision': installed['revision']})
        observe = """const auth='Basic '+Buffer.from('opencode:'+(await Bun.file('/run/secrets/server_password').text()).trim()).toString('base64');
          const token=(await Bun.file(process.env.POSITRONIC_HOME+'/mcp/operator.token').text()).trim();
          const r=await fetch('https://agent-server:4096/experimental/positronic/mcp/installed?directory='+encodeURIComponent(process.env.POSITRONIC_HOME),{headers:{Authorization:auth,'x-positronic-operator':token}});
          if(!r.ok)throw new Error('MCP inventory failed'); console.log(JSON.stringify(await r.json()));"""
        deadline = time.monotonic() + 90
        while True:
            inventory = json.loads(output(['docker', 'exec', '-e', 'NODE_EXTRA_CA_CERTS=/run/positronic-placement/ca.pem', cid, 'bun', '-e', observe]))
            if inventory['runtime'].get('fixture', {}).get('status') == 'ready': break
            assert time.monotonic() < deadline, inventory
            time.sleep(1)
        records = list((home / '.positronic/mcp/executions').glob('*/owner.json'))
        assert len(records) == 1
        owner = json.loads(records[0].read_text())
        assert owner['version'] == 2 and owner['engine'] == output(['docker', 'info', '--format', '{{.ID}}'])
        assert owner['instance']['container'] == cid
        api({'action': 'save-config', 'id': 'fixture', 'network': 'none', 'mounts': [], 'allowedTools': ['ping'], 'revision': 1,
             'env': {'POSITRONIC_FIXTURE_MODE': 'list-error', 'POSITRONIC_FIXTURE_TOOL': 'ping'}})
        api({'action': 'reconnect', 'id': 'fixture'})
        failure_started = time.time()
        failure_observation = """const auth='Basic '+Buffer.from('opencode:'+(await Bun.file('/run/secrets/server_password').text()).trim()).toString('base64');
          const token=(await Bun.file(process.env.POSITRONIC_HOME+'/mcp/operator.token').text()).trim();
          const r=await fetch('https://agent-server:4096/experimental/positronic/mcp/installed?directory='+encodeURIComponent(process.env.POSITRONIC_HOME),{headers:{Authorization:auth,'x-positronic-operator':token}});
          if(!r.ok)throw new Error('MCP inventory failed'); console.log(JSON.stringify((await r.json()).runtime.fixture));"""
        failure_status = json.loads(output(['docker', 'exec', '-e', 'NODE_EXTRA_CA_CERTS=/run/positronic-placement/ca.pem', cid, 'bun', '-e', failure_observation]))
        assert failure_status['status'] != 'ready', failure_status
        failure_deadline = time.monotonic() + 50
        observations = 0
        while time.monotonic() < failure_deadline:
            failure_status = json.loads(output(['docker', 'exec', '-e', 'NODE_EXTRA_CA_CERTS=/run/positronic-placement/ca.pem', cid, 'bun', '-e', failure_observation]))
            assert failure_status['status'] != 'ready', failure_status
            observations += 1
            time.sleep(5)
        home_identity = hashlib.sha256(str(home / '.positronic').encode()).hexdigest()
        failures = output(['docker', 'events', '--since', str(int(failure_started)), '--until', str(int(time.time())),
                           '--filter', 'type=container', '--filter', 'event=create', '--filter', 'label=io.positronic.managed=mcp',
                           '--filter', 'label=io.positronic.server-name=fixture', '--filter', 'label=io.positronic.home=' + home_identity,
                           '--format', '{{.Action}}']).splitlines()
        assert observations >= 8 and len(failures) <= 4, {'observations': observations, 'acquisitions': len(failures), 'status': failure_status}
        print(json.dumps({'persistentFailure': failure_status['status'], 'readOnlyObservations': observations,
                          'explicitReconnects': 1, 'automaticRetryLimit': 3, 'acquisitions': len(failures),
                          'windowSeconds': round(time.time() - failure_started)}), flush=True)
        api({'action': 'save-config', 'id': 'fixture', 'network': 'none', 'mounts': [], 'allowedTools': ['ping'], 'revision': 2,
             'env': {'POSITRONIC_FIXTURE_TOOL': 'ping'}})
        api({'action': 'reconnect', 'id': 'fixture'})
        deadline = time.monotonic() + 90
        while True:
            inventory = json.loads(output(['docker', 'exec', '-e', 'NODE_EXTRA_CA_CERTS=/run/positronic-placement/ca.pem', cid, 'bun', '-e', observe]))
            if inventory['runtime'].get('fixture', {}).get('status') == 'ready': break
            assert time.monotonic() < deadline, inventory
            time.sleep(1)
        # Confirm that the candidate recorded its direct acquisition ownership.
        master, slave = pty.openpty()
        fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack('HHHH', 40, 140, 0, 0))
        tui = subprocess.Popen([*command, 'attach', '--dir', str(home / '.positronic')], stdin=slave, stdout=slave, stderr=slave,
                               env={**os.environ, 'TERM': 'xterm-256color'})
        os.close(slave)
        transcript = bytearray()
        def wait_for(text, timeout=45):
            deadline = time.monotonic() + timeout
            while text.encode().lower() not in re.sub(rb'\x1b\[[0-?]*[ -/]*[@-~]', b'', transcript).lower():
                assert tui.poll() is None, transcript[-1500:]
                assert time.monotonic() < deadline, (text, transcript[-1500:])
                if select.select([master], [], [], 0.25)[0]: transcript.extend(os.read(master, 65536))
        try:
            wait_for('Ask anything')
            os.write(master, b'/mcp-navigator\r')
            time.sleep(1)
            os.write(master, b'\r')
            wait_for('Installed')
            wait_for('fixture')
            os.write(master, b'\x03\x03')
            tui.wait(timeout=15)
            assert tui.returncode == 0
            Path('/tmp/' + name + '-mcp.ansi').write_bytes(transcript)
            print('PASS attached TUI /mcp-navigator renders the configured fixture', flush=True)
        finally:
            Path('/tmp/' + name + '-mcp.ansi').write_bytes(transcript)
            os.close(master)
            if tui.poll() is None:
                tui.kill(); tui.wait(timeout=5)
        project = json.loads(output(['docker', 'exec', cid, 'positronic', 'projects', 'create', 'local-fixture', '--skip-bootstrap', '--skip-git', '--format', 'json']))
        key = base64.urlsafe_b64encode(hashlib.sha256(project['projectRoot'].encode()).digest()).decode().rstrip('=')
        preview = api({'id': 'fixture', 'targetScope': 'local', 'expectedServerRevision': active['revision'], 'projectKeys': [key],
                       'mountDecisions': {key: 'reuse'}, 'activateWhenReady': True}, 'preview-scope-transition')
        assert not preview['blockers'], preview['blockers']
        api({'proposal': preview['proposal'], 'previewToken': preview['previewToken'], 'idempotencyKey': str(uuid.uuid4()), 'confirmationId': 'fixture'}, 'apply-scope-transition')
        observe = observe.replace('encodeURIComponent(process.env.POSITRONIC_HOME)', 'encodeURIComponent(' + json.dumps(project['projectRoot']) + ')')
        deadline = time.monotonic() + 90
        while True:
            inventory = json.loads(output(['docker', 'exec', '-e', 'NODE_EXTRA_CA_CERTS=/run/positronic-placement/ca.pem', cid, 'bun', '-e', observe]))
            if inventory['runtime'].get('fixture', {}).get('status') == 'ready': break
            assert time.monotonic() < deadline, inventory
            time.sleep(1)
        records = list((home / '.positronic/mcp/executions').glob('*/owner.json'))
        assert len(records) == 1
        print('PASS compiled OCI manager: Global to Local and headless project reconciliation', flush=True)
        run(['docker', 'kill', cid])
        run([*command, 'run', 'up', '-d', '--wait', '--wait-timeout', '180'])
        deadline = time.monotonic() + 90
        while True:
            inventory = json.loads(output(['docker', 'exec', '-e', 'NODE_EXTRA_CA_CERTS=/run/positronic-placement/ca.pem', cid, 'bun', '-e', observe]))
            if inventory['runtime'].get('fixture', {}).get('status') == 'ready': break
            assert time.monotonic() < deadline, inventory
            time.sleep(1)
        assert not records[0].exists()
        previous = cid
        run([*command, 'run', 'up', '-d', '--force-recreate', '--wait', '--wait-timeout', '180', 'agent-server'])
        cid = output(['docker', 'compose', '-f', rendered, 'ps', '-q', 'agent-server'])
        assert cid != previous
        deadline = time.monotonic() + 90
        while True:
            inventory = json.loads(output(['docker', 'exec', '-e', 'NODE_EXTRA_CA_CERTS=/run/positronic-placement/ca.pem', cid, 'bun', '-e', observe]))
            if inventory['runtime'].get('fixture', {}).get('status') == 'ready': break
            assert time.monotonic() < deadline, inventory
            time.sleep(1)
        current_records = list((home / '.positronic/mcp/executions').glob('*/owner.json'))
        assert len(current_records) == 1 and json.loads(current_records[0].read_text())['instance']['container'] == cid
        print('PASS compiled OCI manager: headless reconcile, same Engine, SIGKILL/restart and graceful recreate with fresh ownership', flush=True)
    help_text = run([*command, 'attach', '--help'], stdout=subprocess.PIPE, stderr=subprocess.STDOUT).stdout
    assert 'attach' in help_text
    run(['systemctl', '--user', 'stop', name])
    assert output(['docker', 'inspect', '--format', '{{.State.Running}}', cid]) == 'false'
    success = True
    print(json.dumps({'passed': True, 'project': name, 'checks': ['unit template verified', 'systemd start', 'server healthy', 'shared TMPDIR effective', 'attach launcher', 'systemd stop']}))
finally:
    if 'engine' not in globals() or engine != args.engine or output(['docker', 'info', '--format', '{{.ID}}']) != args.engine:
        raise RuntimeError('Engine identity unavailable or changed; fixture evidence retained at ' + str(directory))
    subprocess.run(['systemctl', '--user', 'stop', name], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    subprocess.run(['systemctl', '--user', 'reset-failed', name], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if source.exists(): run(['docker', 'compose', '-f', str(source), 'down', '--remove-orphans'])
    assert not output(['docker', 'ps', '-a', '-q', '--filter', 'label=com.docker.compose.project=' + name])
    assert not output(['docker', 'network', 'ls', '-q', '--filter', 'label=com.docker.compose.project=' + name])
    if args.mcp:
        identity = hashlib.sha256(str(home / '.positronic').encode()).hexdigest()
        assert not output(['docker', 'ps', '-a', '-q', '--filter', 'label=io.positronic.home=' + identity])
        assert not list((home / '.positronic/mcp/executions').glob('*/owner.json'))
    if args.mcp and 'sibling_tag' in globals():
        image = subprocess.run(['docker', 'image', 'inspect', sibling_tag, '--format', '{{index .Config.Labels "io.positronic.fixture"}}'], text=True, capture_output=True)
        if image.returncode == 0 and image.stdout.strip() == name:
            run(['docker', 'image', 'rm', sibling_tag])
    if success: shutil.rmtree(directory)
    else: print('Retained private fixture evidence: ' + str(directory), flush=True)
