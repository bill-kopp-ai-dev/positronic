#!/usr/bin/env python3
"""Provision and validate the private host files for signed placement attach."""
import argparse
import os
from pathlib import Path
import stat
import subprocess
import sys

def private_directory(path):
    info = path.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise ValueError("placement directory must be private and owned by the operator")

def private_file(path):
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077 or info.st_nlink != 1:
        raise ValueError("placement private key must be a private owner-controlled regular file")

def create(directory):
    private_directory(directory)
    key = directory / "placement-private.pem"
    public = directory / "placement-public.pem"
    if key.exists() or public.exists():
        private_file(key)
        if public.is_symlink() or not public.is_file() or public.lstat().st_uid != os.getuid() or public.lstat().st_mode & 0o077:
            raise ValueError("placement public key is invalid")
        actual = subprocess.run(["/usr/bin/openssl", "pkey", "-pubout"], input=key.read_bytes(), capture_output=True, check=True).stdout
        if actual != public.read_bytes(): raise ValueError("placement key pair does not match")
        return key, public
    private = subprocess.run(["/usr/bin/openssl", "genpkey", "-algorithm", "ED25519"], capture_output=True, check=True).stdout
    public_bytes = subprocess.run(["/usr/bin/openssl", "pkey", "-pubout"], input=private, capture_output=True, check=True).stdout
    for path, value in ((key, private), (public, public_bytes)):
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
        with os.fdopen(fd, "wb") as stream:
            stream.write(value); stream.flush(); os.fsync(stream.fileno())
    return key, public

parser = argparse.ArgumentParser()
parser.add_argument("directory", type=Path)
args = parser.parse_args()
try:
    directory = args.directory.resolve()
    key, public = create(directory)
    ca = directory / "tls-ca.pem"
    cert = directory / "tls-server.pem"
    tls_key = directory / "tls-server-key.pem"
    if not (ca.exists() or cert.exists() or tls_key.exists()):
        subprocess.run(["/usr/bin/openssl", "req", "-x509", "-new", "-nodes", "-subj", "/CN=positronic-placement-ca", "-days", "30", "-keyout", str(directory / "tls-ca-key.pem"), "-out", str(ca)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        subprocess.run(["/usr/bin/openssl", "req", "-new", "-nodes", "-subj", "/CN=agent-server", "-addext", "subjectAltName=DNS:agent-server", "-keyout", str(tls_key), "-out", str(directory / "tls-server.csr")], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        subprocess.run(["/usr/bin/openssl", "x509", "-req", "-days", "30", "-CA", str(ca), "-CAkey", str(directory / "tls-ca-key.pem"), "-CAcreateserial", "-in", str(directory / "tls-server.csr"), "-out", str(cert), "-extfile", "/dev/stdin"], input="subjectAltName=DNS:agent-server\n", text=True, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for path in (directory / "tls-ca-key.pem", tls_key, cert, ca): path.chmod(0o600)
    for path in (ca, cert, tls_key):
        if not path.exists(): raise ValueError("incomplete TLS material")
    print(f"private={key}\npublic={public}\nca={ca}\ncert={cert}\ntls_key={tls_key}")
except (OSError, ValueError, subprocess.CalledProcessError):
    print("placement channel provisioning failed", file=sys.stderr)
    sys.exit(78)
