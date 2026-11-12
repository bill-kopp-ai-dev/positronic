#!/usr/bin/env python3
"""Verify the OCI authority launcher passes a private descriptor to exec."""
import os
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "positronic/runtime/deployment-authority-launch.c"

with tempfile.TemporaryDirectory(prefix="positronic-authority-launch-") as temporary:
    directory = Path(temporary)
    launcher = directory / "launcher"
    witness = directory / "witness"
    key = directory / "private.pem"
    witness_source = directory / "witness.c"
    witness_source.write_text(r'''#define _GNU_SOURCE
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>
int main(void) {
  const char *owner = getenv("POSITRONIC_DEPLOYMENT_AUTHORITY_PID");
  const char *value = getenv("POSITRONIC_DEPLOYMENT_AUTHORITY_FD");
  if (!owner || !value || atoi(owner) != getpid() ||
      getenv("POSITRONIC_DEPLOYMENT_AUTHORITY_KEY_FILE")) return 1;
  int fd = atoi(value);
  struct stat info;
  if (fstat(fd, &info) || !S_ISREG(info.st_mode) || info.st_size < 1) return 2;
  char bytes[4096];
  ssize_t size = read(fd, bytes, sizeof(bytes));
  if (size <= 0 || !memmem(bytes, (size_t)size, "PRIVATE KEY", 11)) return 3;
  puts("PASS descriptor, PID binding and environment cleanup");
  return 0;
}''')
    subprocess.run(["gcc", "-std=c11", "-O2", "-Wall", "-Wextra", "-Werror", str(SOURCE), "-o", str(launcher)], check=True)
    subprocess.run(["gcc", "-std=c11", "-O2", "-Wall", "-Wextra", "-Werror", str(witness_source), "-o", str(witness)], check=True)
    subprocess.run(["openssl", "genpkey", "-algorithm", "ED25519", "-out", str(key)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    key.chmod(0o600)
    result = subprocess.run([launcher, "--key", key, "--", witness], check=True, capture_output=True, text=True)
    if result.stdout.strip() != "PASS descriptor, PID binding and environment cleanup":
        raise AssertionError(result.stdout)
    insecure = directory / "insecure.pem"
    insecure.write_bytes(key.read_bytes())
    insecure.chmod(0o644)
    denied = subprocess.run([launcher, "--key", insecure, "--", witness], capture_output=True, text=True)
    if denied.returncode != 78 or "private owner-controlled" not in denied.stderr:
        raise AssertionError("insecure key permissions were not rejected")
    alias = directory / "key-link"
    alias.symlink_to(key)
    denied_link = subprocess.run([launcher, "--key", alias, "--", witness], capture_output=True, text=True)
    if denied_link.returncode != 78 or "cannot open authority key" not in denied_link.stderr:
        raise AssertionError("symlink authority path was not rejected")
    print(result.stdout.strip())
    print("PASS insecure key and symlink rejected")
