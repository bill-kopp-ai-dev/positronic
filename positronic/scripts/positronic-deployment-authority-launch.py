#!/usr/bin/env python3
"""Pass a private deployment authority descriptor to a trusted server process."""
import argparse
import os
from pathlib import Path
import stat
import sys


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--key", type=Path, required=True)
    parser.add_argument("command", nargs=argparse.REMAINDER)
    args = parser.parse_args()
    command = args.command[1:] if args.command[:1] == ["--"] else args.command
    if not command:
        parser.error("supply the trusted server command after --")
    if not args.key.is_absolute() or args.key.resolve() != args.key:
        parser.error("authority key must have a canonical absolute path")
    fd = os.open(args.key, os.O_RDONLY | os.O_NOFOLLOW)
    info = os.fstat(fd)
    if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077 or not 0 < info.st_size <= 4096:
        os.close(fd)
        parser.error("authority key must be a private owned regular file")
    environment = dict(os.environ)
    environment["POSITRONIC_DEPLOYMENT_AUTHORITY_PID"] = str(os.getpid())
    environment["POSITRONIC_DEPLOYMENT_AUTHORITY_FD"] = str(fd)
    os.set_inheritable(fd, True)
    os.execvpe(command[0], command, environment)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except OSError:
        print("deployment authority launch failed; inspect private host configuration", file=sys.stderr)
        sys.exit(78)
