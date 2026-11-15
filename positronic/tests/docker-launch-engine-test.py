#!/usr/bin/env python3
"""Verify launcher utility commands select the deployment Engine."""
import json
import os
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / 'positronic/scripts/positronic-docker-launch.py'

with tempfile.TemporaryDirectory(prefix='positronic-docker-launch-engine-') as temporary:
    root = Path(temporary)
    deployment = root / 'deployment'
    deployment.mkdir()
    placement = deployment / 'placement'
    placement.mkdir()
    subprocess.run(['openssl', 'req', '-x509', '-newkey', 'ed25519', '-nodes', '-subj', '/CN=fixture', '-keyout', str(placement / 'ca-key.pem'), '-out', str(placement / 'tls-ca.pem'), '-days', '1'], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    (deployment / 'server-password').write_text('fixture\n')
    (deployment / 'deployment.json').write_text(json.dumps({'home': str(root), 'image': 'sha256:' + 'a' * 64, 'version': 'fixture', 'port': 4196}))
    (deployment / 'compose.json').write_text(json.dumps({
        'services': {'agent-server': {'environment': {'DOCKER_HOST': 'unix:///var/run/docker.sock'}}},
        'x-positronic-placement-channel': {'directory': str(placement)},
    }))
    binary = root / 'bin'
    binary.mkdir()
    args_file = root / 'docker-args.json'
    docker = binary / 'docker'
    docker.write_text('#!/usr/bin/python3\nimport json, os, sys\nopen(os.environ["DOCKER_ARGS_FILE"], "w").write(json.dumps(sys.argv[1:]))\n')
    docker.chmod(0o700)
    environment = {**os.environ, 'PATH': str(binary) + ':' + os.environ['PATH'], 'DOCKER_ARGS_FILE': str(args_file), 'DOCKER_CONTEXT': 'desktop-linux'}
    subprocess.run(['python3', str(SCRIPT), '--deployment', str(deployment), 'attach', '--version'], env=environment, check=True)
    arguments = json.loads(args_file.read_text())
    assert arguments[:4] == ['--host', 'unix:///var/run/docker.sock', 'run', '--rm']
    assert arguments[-2] == 'sha256:' + 'a' * 64 and arguments[-1] == 'version'
    print('PASS --version pins Docker to the deployment endpoint despite a conflicting global context')
