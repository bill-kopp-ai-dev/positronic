#!/usr/bin/env python3
"""Exercise the installed launcher and placement in dedicated operational test sessions."""
import argparse
import base64
import errno
import fcntl
import hashlib
import json
import os
from pathlib import Path
import pty
import select
import ssl
import struct
import subprocess
import termios
import time
import urllib.request
import urllib.parse


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--deployment', required=True, type=Path)
    parser.add_argument('--launcher', required=True, type=Path)
    parser.add_argument('--project-a', required=True)
    parser.add_argument('--project-b', required=True)
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    root = args.deployment.resolve(strict=True)
    metadata = json.loads((root / 'deployment.json').read_text())
    stack = json.loads((root / 'compose.json').read_text())
    context = ssl.create_default_context(cafile=str(Path(stack['x-positronic-placement-channel']['directory']) / 'tls-ca.pem'))
    password = (root / 'server-password').read_text().strip()
    headers = {'Authorization': 'Basic ' + base64.b64encode(('opencode:' + password).encode()).decode(), 'Content-Type': 'application/json'}

    def api(route, body=None):
        request = urllib.request.Request('https://127.0.0.1:' + str(metadata['port']) + route, headers=headers, data=json.dumps(body).encode() if body is not None else None)
        with urllib.request.urlopen(request, context=context, timeout=30) as response:
            return json.load(response)

    operator = Path(metadata['home']) / 'state.json'
    baseline = hashlib.sha256(operator.read_bytes()).hexdigest()
    query = '?directory=' + urllib.parse.quote(metadata['home'], safe='')
    session = api('/session' + query, {'title': 'Placement TUI regression ' + str(time.time())})
    control = api('/session' + query, {'title': 'Placement global control ' + str(time.time())})
    projects = Path(stack['services']['agent-server']['environment']['POSITRONIC_PROJECTS']) / 'Projects'
    master, slave = pty.openpty()
    fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack('HHHH', 40, 140, 0, 0))
    process = subprocess.Popen([str(args.launcher), '--session', session['id']], cwd=metadata['home'], stdin=slave, stdout=slave, stderr=slave, env={**os.environ, 'TERM': 'xterm-256color'})
    os.close(slave)
    transcript = bytearray()

    def pump(seconds):
        end = time.monotonic() + seconds
        while time.monotonic() < end:
            if select.select([master], [], [], .1)[0]:
                try:
                    chunk = os.read(master, 65536)
                except OSError as error:
                    if error.errno == errno.EIO:
                        return  # Linux PTYs report EIO when the child closes the terminal.
                    raise
                if not chunk:
                    return
                transcript.extend(chunk)

    try:
        pump(10)
        for command, directory in [(f'/project-open {args.project_a}', str(projects / args.project_a)), (f'/project-open {args.project_b}', str(projects / args.project_b)), ('/project-close', metadata['home'])]:
            os.write(master, command.encode())
            pump(1)
            os.write(master, b'\r')
            pump(8)
            if api('/session/' + session['id'])['directory'] != directory:
                os.write(master, b'\r')  # Exact slash commands may first accept autocomplete.
                pump(8)
            assert api('/session/' + session['id'])['directory'] == directory, command
            assert api('/session/' + control['id'])['directory'] == metadata['home'], 'Control session moved'
            assert hashlib.sha256(operator.read_bytes()).hexdigest() == baseline, 'Operator selection changed'
            print('PASS', command, '->', directory, flush=True)
        os.write(master, b'\x03')
        pump(.5)
        if process.poll() is None:
            os.write(master, b'\x03')
            pump(2)
        process.wait(timeout=10)
        assert process.returncode == 0
    finally:
        args.output.mkdir(parents=True, exist_ok=True, mode=0o700)
        (args.output / 'tui.ansi').write_bytes(transcript)
        if process.poll() is None:
            process.kill()
            process.wait()
        os.close(master)


if __name__ == '__main__':
    main()
