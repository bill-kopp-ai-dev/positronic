#!/usr/bin/env python3
"""Pass the host policy signing authority to a trusted server, without a shared secret mount."""
import argparse
import os
from pathlib import Path
import stat
import struct
import subprocess
import sys


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--key", type=Path, required=True, help="private Ed25519 PEM outside agent HOME/projects/mounts")
    parser.add_argument("--stdin", action="store_true", help="send key on stdin; for OCI also set POSITRONIC_RUNTIME_POLICY_AUTHORITY_FD=0 inside container")
    parser.add_argument("command", nargs=argparse.REMAINDER)
    args = parser.parse_args()
    command = args.command[1:] if args.command[:1] == ["--"] else args.command
    if not command:
        parser.error("supply the trusted server launch command after --")
    if not args.key.is_absolute() or args.key.resolve() != args.key:
        parser.error("signing authority requires a canonical absolute key path")
    fd = os.open(args.key, os.O_RDONLY | os.O_NOFOLLOW)
    info = os.fstat(fd)
    if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077 or info.st_size > 4096:
        os.close(fd)
        parser.error("signing authority requires a private regular owned key")
    environment = dict(os.environ)
    if not args.stdin:
        environment["POSITRONIC_RUNTIME_POLICY_AUTHORITY_PID"] = str(os.getpid())
        environment["POSITRONIC_RUNTIME_POLICY_AUTHORITY_FD"] = str(fd)
        os.set_inheritable(fd, True)
        os.execvpe(command[0], command, environment)
    key = bytearray(os.read(fd, 4097))
    os.close(fd)
    environment["POSITRONIC_RUNTIME_POLICY_AUTHORITY_FD"] = "0"
    child = subprocess.Popen(["/bin/sh", "-c",
        'export POSITRONIC_RUNTIME_POLICY_AUTHORITY_PID=$$; exec "$@"',
        "policy-authority", *command], env=environment, stdin=subprocess.PIPE)
    try:
        child.stdin.write(struct.pack(">I", len(key)))
        child.stdin.write(key)
        child.stdin.flush()
    finally:
        key[:] = b"\0" * len(key)
        child.stdin.close()
    return child.wait()


if __name__ == "__main__":
    try:
        sys.exit(main())
    except OSError:
        print("policy authority launch failed; inspect private host configuration", file=sys.stderr)
        sys.exit(78)
