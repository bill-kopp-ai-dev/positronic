#!/usr/bin/env python3
"""Exercise the installed launcher and placement in dedicated operational test sessions."""
import argparse
import base64
import errno
import fcntl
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


class Screen:
    """Small VT screen model for assertions over the visible TUI frame."""

    def __init__(self, rows, columns):
        self.rows = rows
        self.columns = columns
        self.cells = [[' '] * columns for _ in range(rows)]
        self.row = 0
        self.column = 0
        self.saved = (0, 0)
        self.escape = ''

    def write(self, data):
        for char in data.decode(errors='replace'):
            if self.escape:
                self.escape += char
                if self.escape == '\x1b[':
                    continue
                if self.escape.startswith('\x1b[') and (char.isalpha() or char in '@`~'):
                    self.control(self.escape[2:-1], char)
                    self.escape = ''
                elif self.escape.startswith('\x1b]'):
                    if char == '\a' or self.escape.endswith('\x1b\\'):
                        self.escape = ''
                elif not self.escape.startswith('\x1b[') and not self.escape.startswith('\x1b]'):
                    self.escape = ''
                continue
            if char == '\x1b':
                self.escape = char
            elif char == '\r':
                self.column = 0
            elif char == '\n':
                self.row = min(self.rows - 1, self.row + 1)
            elif char == '\b':
                self.column = max(0, self.column - 1)
            elif char >= ' ':
                if self.row < self.rows and self.column < self.columns:
                    self.cells[self.row][self.column] = char
                self.column = min(self.columns - 1, self.column + 1)

    def control(self, parameters, final):
        values = [int(value) if value.isdigit() else 1 for value in parameters.lstrip('?').split(';')]
        if final in 'ABCD':
            amount = values[0] if values else 1
            if final == 'A': self.row = max(0, self.row - amount)
            if final == 'B': self.row = min(self.rows - 1, self.row + amount)
            if final == 'C': self.column = min(self.columns - 1, self.column + amount)
            if final == 'D': self.column = max(0, self.column - amount)
            return
        if final in 'Hf':
            self.row = max(0, min(self.rows - 1, (values[0] if values else 1) - 1))
            self.column = max(0, min(self.columns - 1, (values[1] if len(values) > 1 else 1) - 1))
            return
        if final == 'J' and (not values or values[0] in (0, 2)):
            self.cells = [[' '] * self.columns for _ in range(self.rows)]
            if values and values[0] == 2: self.row, self.column = 0, 0
            return
        if final == 'K':
            self.cells[self.row][self.column:] = [' '] * (self.columns - self.column)
            return
        if final == 's': self.saved = (self.row, self.column)
        if final == 'u': self.row, self.column = self.saved

    def frame(self):
        return '\n'.join(''.join(row).rstrip() for row in self.cells).rstrip() + '\n'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--deployment', required=True, type=Path)
    parser.add_argument('--launcher', required=True, type=Path)
    parser.add_argument('--native-release', type=Path, help='Run an uninstalled native release through the deployment TUI service')
    parser.add_argument('--rows', type=int, default=40)
    parser.add_argument('--columns', type=int, default=140)
    parser.add_argument('--allow-clipped', action='store_true', help='Record narrow layout without requiring both sidebar indicators')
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
    query = '?directory=' + urllib.parse.quote(metadata['home'], safe='')
    session = api('/session' + query, {'title': 'Placement TUI regression ' + str(time.time())})
    control = api('/session' + query, {'title': 'Placement global control ' + str(time.time())})
    projects = Path(stack['services']['agent-server']['environment']['POSITRONIC_PROJECTS']) / 'Projects'
    rows, columns = args.rows, args.columns
    master, slave = pty.openpty()
    fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack('HHHH', rows, columns, 0, 0))
    command = [str(args.launcher), '--session', session['id']]
    if args.native_release:
        release = args.native_release.resolve(strict=True)
        command = ['docker', 'compose', '-f', str(root / 'compose.json'), 'run', '--rm', '--no-deps', '-v', str(release) + ':/run/positronic-p8.6:ro', '--entrypoint', 'sh', 'tui',
                   '-c', 'export OPENCODE_SERVER_PASSWORD="$(cat \"$POSITRONIC_SERVER_PASSWORD_FILE\")"; exec "$@"', 'positronic-p8.6',
                   '/run/positronic-p8.6/opencode', 'attach', 'https://agent-server:4096', '--dir', metadata['home'], '--session', session['id']]
    process = subprocess.Popen(command, cwd=metadata['home'], stdin=slave, stdout=slave, stderr=slave, env={**os.environ, 'TERM': 'xterm-256color'})
    os.close(slave)
    transcript = bytearray()
    screen = Screen(rows, columns)
    frames = {}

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
                screen.write(chunk)

    try:
        pump(10)
        os.write(master, b'/projects-navigator')
        pump(1)
        os.write(master, b'\r')
        pump(8)
        navigator = screen.frame()
        frames['navigator.frame'] = navigator
        assert 'Projects Navigator' in navigator, navigator
        os.write(master, b'/')
        pump(.5)
        os.write(master, args.project_a.encode())
        pump(1)
        assert args.project_a in screen.frame(), screen.frame()
        os.write(master, b'\r')
        pump(8)
        assert api('/session/' + session['id'])['directory'] == str(projects / args.project_a), 'Navigator select did not transition placement'
        assert json.loads(operator.read_text())['activeProjectPath'] == str(projects / args.project_a), 'Navigator select did not open the operator project'
        selected = screen.frame()
        if not args.allow_clipped:
            assert 'OPERATOR OPEN (1)' in selected and args.project_a in selected, selected
        frames['selected-project-a.frame'] = selected
        os.write(master, b'q')
        pump(5)
        frame = screen.frame()
        print('PASS Navigator select ->', projects / args.project_a, flush=True)
        for command, directory in [(f'/project-open {args.project_b}', str(projects / args.project_b)), ('/project-close', metadata['home'])]:
            os.write(master, command.encode())
            pump(1)
            os.write(master, b'\r')
            pump(8)
            if api('/session/' + session['id'])['directory'] != directory:
                os.write(master, b'\r')  # Exact slash commands may first accept autocomplete.
                pump(8)
            assert api('/session/' + session['id'])['directory'] == directory, command
            assert api('/session/' + control['id'])['directory'] == metadata['home'], 'Control session moved'
            assert json.loads(operator.read_text())['activeProjectPath'] == str(projects / args.project_a), 'Session transition changed the operator project'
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
        (args.output / 'tui.frame').write_text(screen.frame())
        for name, frame in frames.items():
            (args.output / name).write_text(frame)
        if process.poll() is None:
            process.kill()
            process.wait()
        os.close(master)


if __name__ == '__main__':
    main()
