#!/usr/bin/env python3
"""Cross-namespace ownership, drift and lock tests against a shared Engine."""
import json
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import tempfile
import time

ROOT = Path(__file__).resolve().parents[2]
IMAGE = 'positronic:dev-3914d080610a-dirty-9ecbd366da98'
HELPER = ROOT / 'tests/integration/mcp-local-image-smoke/oci-owner.ts'
name = 'positronic-p3-' + secrets.token_hex(6)
directory = Path(tempfile.mkdtemp(prefix=name + '-'))
directory.chmod(0o700)
processes = []
containers = []


def output(args):
    return subprocess.check_output([str(x) for x in args], text=True).strip()


def docker(*args):
    return output(['docker', *args])


def candidate(action, home, *extra, interactive=False):
    container = name + '-' + secrets.token_hex(3)
    containers.append(container)
    command = ['docker', 'run', '--rm', '-i', '--name', container, '--label', f'fixture={name}', '--read-only', '--cap-drop', 'ALL',
               '--security-opt', 'no-new-privileges', '--user', f'{os.getuid()}:{os.getgid()}',
               '--group-add', str(Path('/run/docker.sock').stat().st_gid),
               '--mount', 'type=bind,src=/run/docker.sock,dst=/var/run/docker.sock',
               '--mount', f'type=bind,src={ROOT},dst={ROOT},readonly', '--mount', f'type=bind,src={directory},dst={directory}',
               '-e', 'DOCKER_HOST=unix:///var/run/docker.sock', '-e', 'POSITRONIC_MCP_DOCKER_BACKEND=direct',
               '-e', f'HOME={directory}', '-e', f'TMPDIR={directory}', *(['-e', f'PATH={directory}/wrapper:/opt/positronic/bin:/usr/local/bin:/usr/bin:/bin'] if action == 'uncertain' else []), '--workdir', str(ROOT), '--entrypoint', 'bun', IMAGE, str(HELPER), action, str(home), *extra]
    if not interactive:
        return output(command)
    process = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    processes.append(process)
    return process, container


try:
    baseline = json.loads(docker('inspect', *docker('ps', '-q').split()))
    engine = docker('info', '--format', '{{.ID}}')
    tag = name + ':server'
    docker('build', '--pull=false', '--build-arg', 'FIXTURE_BASE=alpine:3', '-t', tag, str(ROOT / 'tests/integration/mcp-local-image-smoke'))
    image = docker('image', 'inspect', tag, '--format', '{{.Id}}')
    home = directory / 'home'
    holder, instance = candidate('hold', home, image, interactive=True)
    execution = json.loads(holder.stdout.readline())
    record_path = home / 'mcp/executions' / execution['run'] / 'owner.json'
    record = json.loads(record_path.read_text())
    assert record['version'] == 2 and record['instance']['kind'] == 'oci'
    assert record['instance']['container'] == docker('inspect', '--format', '{{.Id}}', instance)
    assert record['engine'] == engine
    assert record['namespace'] != os.readlink('/proc/self/ns/pid')
    # A different OCI namespace must preserve the holder and refuse acquisition.
    assert json.loads(candidate('recover', home))[0]['status'] == 'ambiguous'
    holder.stdin.write('observe\n'); holder.stdin.flush()
    deadline = time.monotonic() + 20
    while holder.stdout.readline().strip() != 'running':
        assert time.monotonic() < deadline
        holder.stdin.write('observe\n'); holder.stdin.flush()
        time.sleep(0.1)
    # Direct Docker drift is detected while the owning process remains alive.
    docker('rm', '-f', execution['container'])
    holder.stdin.write('observe\n'); holder.stdin.flush()
    assert holder.stdout.readline().strip() == 'container-not-running'
    holder.stdin.write('close\n'); holder.stdin.flush(); holder.wait(timeout=20)
    assert not record_path.exists()
    # A process/container SIGKILL releases flock across namespaces; another
    # instance recovers its sibling without comparing its PID to local /proc.
    holder, instance = candidate('hold', home, image, interactive=True)
    execution = json.loads(holder.stdout.readline())
    record_path = home / 'mcp/executions' / execution['run'] / 'owner.json'
    record = json.loads(record_path.read_text())
    docker('kill', instance); holder.wait(timeout=20)
    for changed in [{'pid': os.getpid(), 'namespace': os.readlink('/proc/self/ns/pid')}, {'engine': 'foreign-engine'}, {'home': 'another-home'}]:
        record_path.write_text(json.dumps({**record, **changed}))
        if 'pid' in changed:
            # A forged/reused numeric PID cannot make an unlocked lease live.
            # Do not cleanup yet; additionally make the instance identity invalid.
            record_path.write_text(json.dumps({**record, **changed, 'instance': {'kind': 'oci', 'container': 'unknown'}}))
        assert json.loads(candidate('recover', home))[0]['status'] == 'ambiguous'
        assert record_path.exists()
    record_path.write_text(json.dumps(record))
    assert json.loads(candidate('recover', home))[0]['status'] == 'recovered'
    assert not record_path.exists()
    # Delay only the CLI's create response after the real daemon accepted it.
    # The runtime deadline must retain ownership and recover without replay.
    wrapper = directory / 'wrapper'; wrapper.mkdir()
    shim = wrapper / 'docker'
    shim.write_text('#!/bin/sh\ncase " $* " in *" create "*) /usr/local/bin/docker "$@" > "$TMPDIR/create-reply"; sleep 20; cat "$TMPDIR/create-reply";; *) exec /usr/local/bin/docker "$@";; esac\n')
    shim.chmod(0o755)
    try:
        candidate('uncertain', home, image)
        raise AssertionError('create response deadline did not fail')
    except subprocess.CalledProcessError:
        pending = list((home / 'mcp/executions').glob('*/owner.json'))
        assert len(pending) == 1 and json.loads(pending[0].read_text())['state'] == 'cleanup-pending'
    assert json.loads(candidate('recover', home))[0]['status'] == 'recovered'
    assert not list((home / 'mcp/executions').glob('*/owner.json'))
    # Same inode, held in OCI, excludes a host process and a second OCI process.
    lock_path = directory / 'shared.flock'
    locker, instance = candidate('lock', lock_path, interactive=True)
    assert locker.stdout.readline().strip() == 'locked'
    inode = lock_path.stat().st_ino
    script = directory / 'try-lock.ts'
    script.write_text('import { fileLock } from ' + json.dumps(str(ROOT / 'packages/positronic-mcp-docker/src/file-lock.ts')) + '; const lock=await fileLock(process.argv[2],0); await lock.close();')
    denied = subprocess.run(['bun', str(script), str(lock_path)], capture_output=True, text=True)
    assert denied.returncode != 0 and 'busy' in denied.stderr
    docker('kill', instance); locker.wait(timeout=20)
    subprocess.run(['bun', str(script), str(lock_path)], check=True)
    assert lock_path.stat().st_ino == inode
    for original in baseline:
        current = json.loads(docker('inspect', original['Id']))[0]
        assert current['State']['StartedAt'] == original['State']['StartedAt']
    print(json.dumps({'passed': True, 'engine': engine, 'fixture': name, 'scenarios': ['OCI instance/namespace', 'live owner preserved', 'direct drift', 'SIGKILL recovery', 'uncertain create recovered without replay', 'foreign HOME/Engine preserved', 'host/OCI flock', 'unrelated containers preserved']}))
finally:
    if 'engine' in globals(): assert docker('info', '--format', '{{.ID}}') == engine
    for container in containers:
        result = subprocess.run(['docker', 'inspect', '--format', '{{index .Config.Labels "fixture"}}', container], capture_output=True, text=True)
        if result.returncode == 0 and result.stdout.strip() == name:
            docker('rm', '-f', container)
    for process in processes:
        if process.poll() is None: process.wait(timeout=20)
    # Recovery is responsible for siblings; retain evidence if any survived.
    if 'home' in globals():
        remaining = docker('ps', '-a', '-q', '--filter', 'label=io.positronic.home=' + __import__('hashlib').sha256(str(home).encode()).hexdigest())
        assert not remaining, f'Retain fixture {directory}: owned sibling remains'
    if 'tag' in globals(): subprocess.run(['docker', 'image', 'rm', tag], check=True, stdout=subprocess.DEVNULL)
    shutil.rmtree(directory)
