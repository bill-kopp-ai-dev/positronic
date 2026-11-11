#!/usr/bin/env python3
"""Pass a private deployment authority descriptor to a trusted server process."""
import argparse
import os
from pathlib import Path
import subprocess
import stat
import sys


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--key", type=Path)
    source.add_argument("--key-directory", type=Path,
                        help="private directory; provision an Ed25519 pair on first launch")
    parser.add_argument("command", nargs=argparse.REMAINDER)
    args = parser.parse_args()
    command = args.command[1:] if args.command[:1] == ["--"] else args.command
    if not command:
        parser.error("supply the trusted server command after --")
    key = args.key if args.key else provision(args.key_directory)
    if not key.is_absolute() or key.resolve() != key:
        parser.error("authority key must have a canonical absolute path")
    fd = os.open(key, os.O_RDONLY | os.O_NOFOLLOW)
    info = os.fstat(fd)
    if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077 or not 0 < info.st_size <= 4096:
        os.close(fd)
        parser.error("authority key must be a private owned regular file")
    environment = dict(os.environ)
    environment["POSITRONIC_DEPLOYMENT_AUTHORITY_PID"] = str(os.getpid())
    environment["POSITRONIC_DEPLOYMENT_AUTHORITY_FD"] = str(fd)
    os.set_inheritable(fd, True)
    os.execvpe(command[0], command, environment)


def provision(directory):
    if not directory.is_absolute() or directory.resolve() != directory:
        raise ValueError("authority directory must be canonical and absolute")
    info = directory.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise ValueError("authority directory must be private and owner-controlled")
    private = directory / "deployment-private.pem"
    public = directory / "deployment-public.pem"
    if private.exists() or public.exists():
        if not private.is_file() or not public.is_file():
            raise ValueError("incomplete deployment authority key pair")
        if private.is_symlink() or public.is_symlink():
            raise ValueError("deployment authority keys must not be symlinks")
        for path in (private, public):
            key_info = path.lstat()
            if (not stat.S_ISREG(key_info.st_mode) or key_info.st_uid != os.getuid()
                    or key_info.st_mode & 0o077 or key_info.st_nlink != 1):
                raise ValueError("deployment authority keys must be private owner-controlled files")
        openssl = Path("/usr/bin/openssl")
        if not openssl.is_file():
            raise ValueError("/usr/bin/openssl is required to verify deployment authority")
        private_bytes = private.read_bytes()
        expected = subprocess.run([str(openssl), "pkey", "-pubout"], input=private_bytes,
                                  check=True, capture_output=True).stdout
        if expected != public.read_bytes():
            raise ValueError("deployment authority key pair does not match")
        return private
    openssl = Path("/usr/bin/openssl")
    if not openssl.is_file():
        raise ValueError("/usr/bin/openssl is required to provision deployment authority")
    secret = subprocess.run([str(openssl), "genpkey", "-algorithm", "ED25519"],
                            check=True, capture_output=True).stdout
    public_bytes = subprocess.run([str(openssl), "pkey", "-pubout"], input=secret,
                                  check=True, capture_output=True).stdout
    created = []
    try:
        for path, contents in ((private, secret), (public, public_bytes)):
            fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
            created.append(path)
            with os.fdopen(fd, "wb") as stream:
                stream.write(contents)
                stream.flush()
                os.fsync(stream.fileno())
        directory_fd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(directory_fd)
        finally:
            os.close(directory_fd)
    except BaseException:
        for path in created:
            path.unlink(missing_ok=True)
        raise
    return private


if __name__ == "__main__":
    try:
        sys.exit(main())
    except OSError:
        print("deployment authority launch failed; inspect private host configuration", file=sys.stderr)
        sys.exit(78)
