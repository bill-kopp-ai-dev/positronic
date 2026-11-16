#!/usr/bin/env python3
"""Verify launcher utility commands select the deployment Engine."""
import json
import os
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import ssl
import subprocess
import tempfile
import threading

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / 'positronic/scripts/positronic-docker-launch.py'

with tempfile.TemporaryDirectory(prefix='positronic-docker-launch-engine-') as temporary:
    root = Path(temporary)
    deployment = root / 'deployment'
    deployment.mkdir()
    placement = deployment / 'placement'
    placement.mkdir()
    subprocess.run(['openssl', 'req', '-x509', '-newkey', 'ed25519', '-nodes', '-subj', '/CN=fixture', '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign,cRLSign', '-keyout', str(placement / 'ca-key.pem'), '-out', str(placement / 'tls-ca.pem'), '-days', '1'], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    subprocess.run(['openssl', 'req', '-new', '-newkey', 'ed25519', '-nodes', '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1', '-keyout', str(placement / 'server-key.pem'), '-out', str(placement / 'server.csr')], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    subprocess.run(['openssl', 'x509', '-req', '-days', '1', '-CA', str(placement / 'tls-ca.pem'), '-CAkey', str(placement / 'ca-key.pem'), '-CAcreateserial', '-in', str(placement / 'server.csr'), '-out', str(placement / 'server.pem'), '-extfile', '/dev/stdin'], input='subjectAltName=IP:127.0.0.1\n', text=True, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    (deployment / 'server-password').write_text('fixture\n')
    class Health(BaseHTTPRequestHandler):
        def do_GET(self):
            body = json.dumps({'healthy': True, 'version': 'fixture'}).encode()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, format, *args):
            pass

    server = ThreadingHTTPServer(('127.0.0.1', 0), Health)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(placement / 'server.pem', placement / 'server-key.pem')
    server.socket = context.wrap_socket(server.socket, server_side=True)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    (deployment / 'deployment.json').write_text(json.dumps({'home': str(root), 'image': 'sha256:' + 'a' * 64, 'version': 'stale-fixture', 'port': server.server_port}))
    (deployment / 'compose.json').write_text(json.dumps({
        'services': {'agent-server': {'image': 'sha256:' + 'b' * 64, 'environment': {'DOCKER_HOST': 'unix:///var/run/docker.sock', 'POSITRONIC_PROJECTS': str(root)}}},
        'x-positronic-placement-channel': {'directory': str(placement)},
    }))
    binary = root / 'bin'
    binary.mkdir()
    args_file = root / 'docker-args.json'
    docker = binary / 'docker'
    docker.write_text('#!/usr/bin/python3\nimport json, os, sys\nargs = sys.argv[1:]\nopen(os.environ["DOCKER_ARGS_FILE"], "w").write(json.dumps(args))\nif args[2:4] == ["image", "inspect"]: print("fixture")\n')
    docker.chmod(0o700)
    access = deployment / 'positronic-docker-access.py'
    access.write_text('#!/usr/bin/python3\nimport json, os, sys\nname = "RENDER_ARGS_FILE" if sys.argv[-1] == "render" else "ACCESS_ARGS_FILE"\nopen(os.environ[name], "w").write(json.dumps({"argv": sys.argv[1:], "dockerContext": os.environ.get("DOCKER_CONTEXT"), "dockerHost": os.environ.get("DOCKER_HOST")}))\n')
    access.chmod(0o700)
    projects = root / 'Projects'
    project = projects / 'fixture'
    project.mkdir(parents=True)
    compose_source = {'services': {'agent-server': {'environment': {'POSITRONIC_PROJECTS': str(root)}}}}
    (deployment / 'compose-source.json').write_text(json.dumps(compose_source))
    render_file = root / 'render-args.json'
    environment = {**os.environ, 'PATH': str(binary) + ':' + os.environ['PATH'], 'DOCKER_ARGS_FILE': str(args_file),
                   'RENDER_ARGS_FILE': str(render_file), 'DOCKER_CONTEXT': 'desktop-linux'}
    subprocess.run(['python3', str(SCRIPT), '--deployment', str(deployment), 'attach', '--version'], env=environment, check=True)
    arguments = json.loads(args_file.read_text())
    assert arguments[:4] == ['--host', 'unix:///var/run/docker.sock', 'run', '--rm']
    assert arguments[-2] == 'sha256:' + 'b' * 64 and arguments[-1] == 'version'
    attach_file = root / 'attach-args.json'
    subprocess.run(['python3', str(SCRIPT), '--deployment', str(deployment), 'attach', str(project), '--session', 'ses_fixture'], env={**environment, 'ACCESS_ARGS_FILE': str(attach_file)}, check=True)
    attach = json.loads(attach_file.read_text())
    assert attach['argv'] == ['--compose', str(deployment / 'compose-source.json'), '--output', str(deployment / 'compose.json'),
                      '--temp', str(root / 'runtime/tmp'), '--placement-only', '--placement-directory', str(placement),
                      'attach', '--dir', str(project), '--session', 'ses_fixture'], attach
    assert attach['dockerContext'] is None and attach['dockerHost'] == 'unix:///var/run/docker.sock'
    render = json.loads(render_file.read_text())
    assert render['argv'] == ['--compose', str(deployment / 'compose-source.json'), '--output', str(deployment / 'compose.json'),
                              '--temp', str(root / 'runtime/tmp'), '--placement-only', '--placement-directory', str(placement), 'render']
    assert render['dockerContext'] is None and render['dockerHost'] == 'unix:///var/run/docker.sock'
    metadata = json.loads((deployment / 'deployment.json').read_text())
    metadata['dockerAccess'] = {
        'socket': '/run/docker.sock',
        'engineId': 'fixture-engine',
        'directServices': ['agent-server', 'mcp-reconciler'],
        'updateBarrier': '/tmp/fixture-barrier',
        'deploymentAuthorityKey': '/tmp/deployment-private.pem',
        'policyAuthorityDelivery': True,
    }
    (deployment / 'deployment.json').write_text(json.dumps(metadata))
    configured_file = root / 'configured-attach-args.json'
    subprocess.run(['python3', str(SCRIPT), '--deployment', str(deployment), 'attach', str(project), '--session', 'ses_fixture'],
                   env={**environment, 'ACCESS_ARGS_FILE': str(configured_file)}, check=True)
    configured = json.loads(configured_file.read_text())
    assert configured['argv'] == [
        '--compose', str(deployment / 'compose-source.json'), '--output', str(deployment / 'compose.json'),
        '--temp', str(root / 'runtime/tmp'), '--socket', '/run/docker.sock', '--expected-engine-id', 'fixture-engine',
        '--direct-services', 'agent-server,mcp-reconciler', '--update-barrier', '/tmp/fixture-barrier',
        '--authority-key', '/tmp/deployment-private.pem',
        '--policy-authority-delivery', '--placement-only', '--placement-directory', str(placement),
        'attach', '--dir', str(project), '--session', 'ses_fixture',
    ], configured
    assert configured['dockerContext'] is None and configured['dockerHost'] == 'unix:///var/run/docker.sock'
    configured_render = json.loads(render_file.read_text())
    assert configured_render['argv'] == [
        '--compose', str(deployment / 'compose-source.json'), '--output', str(deployment / 'compose.json'),
        '--temp', str(root / 'runtime/tmp'), '--socket', '/run/docker.sock', '--expected-engine-id', 'fixture-engine',
        '--direct-services', 'agent-server,mcp-reconciler', '--update-barrier', '/tmp/fixture-barrier',
        '--authority-key', '/tmp/deployment-private.pem',
        '--policy-authority-delivery', '--placement-only', '--placement-directory', str(placement), 'render',
    ], configured_render
    server.shutdown()
    thread.join()
    print('PASS --version pins Docker and the Compose image despite stale deployment metadata')
    print('PASS attach matches health against the selected image label and forwards the project through placement')
    print('PASS attach preserves the configured Engine, direct services, update barrier and host policy delivery')
