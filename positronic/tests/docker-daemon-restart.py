#!/usr/bin/env python3
"""Run a real Docker restart in a networkless QEMU VM using local inputs only."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import tarfile

ROOT = Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser()
parser.add_argument('--output', required=True, type=Path)
parser.add_argument('--kernel-release', required=True)
parser.add_argument('--keep-vm', action='store_true')
parser.add_argument('--tools-image', default='docker:27.5.1-dind')
parser.add_argument('--client-image', default='positronic:dev-3914d080610a-dirty-9ecbd366da98')
parser.add_argument('--base-image', default='alpine:3')
args = parser.parse_args()
args.output.mkdir(mode=0o700)
root = args.output / 'rootfs'; root.mkdir()


def run(command, **options):
    return subprocess.run([str(x) for x in command], check=True, **options)


def output(command):
    return run(command, stdout=subprocess.PIPE, text=True).stdout.strip()


def digest(path):
    with open(path, 'rb') as file: return hashlib.file_digest(file, 'sha256').hexdigest()


def export(image, target):
    cid = output(['docker', 'create', image])
    try:
        with target.open('wb') as file: run(['docker', 'export', cid], stdout=file)
    finally: run(['docker', 'rm', cid], stdout=subprocess.DEVNULL)


identities = {image: output(['docker', 'image', 'inspect', image, '--format', '{{.Id}}'])
              for image in [args.tools_image, args.client_image, args.base_image]}
archive = args.output / 'rootfs.tar'
export(identities[args.tools_image], archive)
run(['tar', '--no-same-owner', '-xf', archive, '-C', root])
(root / 'hostlib').mkdir(); (root / 'hostbin').mkdir()
seen = set()


def dependencies(path):
    if path in seen: return
    seen.add(path)
    linked = subprocess.run(['ldd', str(path)], capture_output=True, text=True).stdout
    for value in re.findall(r'(?:=> )?(/[^\s]+)', linked):
        if not Path(value).is_file(): continue
        shutil.copyfile(value, root / 'hostlib' / Path(value).name)
        dependencies(value)


binaries = ['dockerd', 'containerd', 'containerd-shim-runc-v2', 'runc', 'kmod', 'ldconfig']
for name in binaries:
    path = Path(shutil.which(name))
    dependencies(path)
    target = root / 'usr/local/bin' / name
    if target.is_symlink(): target.unlink()
    shutil.copyfile(path, target); target.chmod(0o755)
(root / 'hostlib/ld-linux-x86-64.so.2').chmod(0o755)
loader = root / 'lib64/ld-linux-x86-64.so.2'; loader.parent.mkdir(exist_ok=True)
shutil.copyfile(root / 'hostlib/ld-linux-x86-64.so.2', loader); loader.chmod(0o755)
modprobe = root / 'usr/local/bin/modprobe'
if modprobe.exists() or modprobe.is_symlink(): modprobe.unlink()
modprobe.symlink_to('kmod')
(root / 'etc/ld.so.conf').write_text('/hostlib\n')
modules = Path('/usr/lib/modules') / args.kernel_release
shutil.copytree(modules, root / 'lib/modules' / args.kernel_release)
shutil.copyfile(modules / 'vmlinuz', args.output / 'vmlinuz')
cid = output(['docker', 'create', identities[args.client_image]])
try: run(['docker', 'cp', cid + ':/usr/local/bin/docker', root / 'usr/local/bin/docker'])
finally: run(['docker', 'rm', cid], stdout=subprocess.DEVNULL)
export(identities[args.base_image], root / 'client.tar')
with tarfile.open(root / 'client.tar', 'a') as file:
    file.add(root / 'usr/local/bin/docker', arcname='usr/local/bin/docker')
shutil.copyfile(ROOT / 'positronic/tests/fixtures/docker-access/vm-init.sh', root / 'init')
(root / 'init').chmod(0o755)
metadata = {'images': identities, 'kernel': args.kernel_release,
            'kernelSha256': digest(args.output / 'vmlinuz'), 'initSha256': digest(root / 'init'),
            'binaries': {name: digest(root / 'usr/local/bin' / name) for name in binaries},
            'dockerCliSha256': digest(root / 'usr/local/bin/docker')}
(args.output / 'inputs.json').write_text(json.dumps(metadata, indent=2))
files = subprocess.Popen(['find', '.', '-print0'], cwd=root, stdout=subprocess.PIPE)
with (args.output / 'initramfs').open('wb') as file:
    run(['cpio', '--null', '-o', '--format=newc', '--owner=0:0'], cwd=root, stdin=files.stdout, stdout=file)
assert files.wait() == 0
with (args.output / 'serial.log').open('w') as file:
    run(['qemu-system-x86_64', '-accel', 'tcg,thread=multi', '-smp', '2', '-m', '4096',
         '-kernel', args.output / 'vmlinuz', '-initrd', args.output / 'initramfs',
         '-append', 'console=ttyS0 panic=-1 rdinit=/init', '-nographic', '-no-reboot', '-nic', 'none'], stdout=file, stderr=subprocess.STDOUT, timeout=300)
log = (args.output / 'serial.log').read_text()
assert '\nVM_RESTART_PASS' in log and 'VM_FAIL_' not in log and 'Kernel panic' not in log, f'VM failed: {args.output}/serial.log'
metadata['initramfsSha256'] = digest(args.output / 'initramfs')
metadata['daemonVersion'] = output([shutil.which('dockerd'), '--version'])
(args.output / 'inputs.json').write_text(json.dumps(metadata, indent=2))
if not args.keep_vm:
    shutil.rmtree(root)
    for filename in ['initramfs', 'vmlinuz', 'rootfs.tar']: (args.output / filename).unlink()
print(json.dumps({'passed': True, 'evidence': str(args.output), 'inputs': metadata}))
