#!/usr/bin/env python3
"""Build a pinned native bridge from audited sources; never deploy implicitly."""
import argparse
import gzip
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys

sys.dont_write_bytecode = True

from positronic_native_package import digest, inventory

ROOT = Path(__file__).resolve().parents[2]
BUN_VERSION = "1.4.2"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bun", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--allow-dirty", action="store_true", help="produce an uninstallable development artifact")
    args = parser.parse_args()
    if platform.system() != "Linux" or platform.machine() != "x86_64":
        raise SystemExit("This release targets Linux x86_64 with glibc")
    if "avx2" not in Path("/proc/cpuinfo").read_text().split():
        raise SystemExit("The x64 release requires AVX2")
    dirty = bool(subprocess.check_output(["git", "status", "--porcelain"], cwd=ROOT))
    if dirty and not args.allow_dirty:
        raise SystemExit("Commit changes before building a qualification release")
    bun = args.bun.resolve(strict=True)
    if subprocess.check_output([bun, "--version"], text=True).strip() != BUN_VERSION:
        raise SystemExit(f"Bun {BUN_VERSION} required")
    output = args.output.resolve()
    if output.is_relative_to(ROOT) or output.exists():
        raise SystemExit("Use a new output directory outside the checkout")
    output.mkdir(parents=True, mode=0o700)
    names = subprocess.check_output(["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z"], cwd=ROOT).decode().split("\0")
    inputs = [{"path": name, "sha256": digest(ROOT / name)}
              for name in sorted(set(filter(None, names))) if (ROOT / name).is_file() and not (ROOT / name).is_symlink()]
    source = hashlib.sha256(json.dumps(inputs, sort_keys=True).encode()).hexdigest()
    commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    version = f"0.1.0-native.{commit[:12]}.{'dirty.' if dirty else ''}{source[:12]}"
    tools = output / "tools"
    tools.mkdir()
    (tools / "bun").symlink_to(bun)
    models = output / "models.dev.json"
    models.write_bytes(gzip.decompress((ROOT / "positronic/build/models.dev.json.gz").read_bytes()))
    environment = dict(os.environ, PATH=str(tools) + ":" + os.environ["PATH"], OPENCODE_VERSION=version,
                       OPENCODE_CHANNEL="positronic-oci", MODELS_DEV_API_JSON=str(models))
    with (output / "build.log").open("w") as log:
        subprocess.run([bun, "install", "--frozen-lockfile"], cwd=ROOT, env=environment,
                       stdout=log, stderr=subprocess.STDOUT, check=True)
        result = subprocess.run([bun, "run", "script/build.ts", "--single", "--skip-install", "--skip-embed-web-ui"],
                                cwd=ROOT / "packages/opencode", env=environment, stdout=log, stderr=subprocess.STDOUT)
    if result.returncode:
        print((output / "build.log").read_text()[-12000:])
        raise SystemExit(result.returncode)
    release = output / "release"
    release.mkdir()
    shutil.copy2(ROOT / "packages/opencode/dist/opencode-linux-x64/bin/opencode", release / "opencode")
    shutil.copytree(ROOT / "positronic/share", release / "share")
    shutil.copy2(ROOT / "positronic/opencode.example.jsonc", release / "opencode.jsonc")
    for name in ("positronic-serve-native.py", "positronic_native_lock.py", "positronic_native_docker.py",
                 "positronic-policy-authority-launch.py"):
        shutil.copy2(ROOT / "positronic/scripts" / name, release / name)
    shutil.copy2(ROOT / "positronic/systemd/positronic-broker-native.service", release / "positronic-broker-native.service")
    subprocess.run(["cc", "-std=c11", "-O2", "-Wall", "-Wextra", "-Werror", "-o",
                    release / "positronic-seed", ROOT / "positronic/runtime/seed.c", "-lcrypto"], check=True)
    with (output / "build.log").open("a") as log:
        subprocess.run([bun, "build", "--compile", str(ROOT / "positronic/runtime/mcp-reconcile.ts"),
                        "--outfile", str(release / "positronic-mcp-reconcile")],
                       cwd=ROOT, env=environment, stdout=log, stderr=subprocess.STDOUT, check=True)
    if not dirty and (subprocess.check_output(["git", "status", "--porcelain"], cwd=ROOT)
                      or subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip() != commit):
        raise SystemExit("Source changed during build")
    record = {"schema": 1, "channel": "positronic-oci", "architecture": "linux-x86_64", "nativePlacement": "loopback-tls",
              "requirements": {"cpu": "avx2", "libc": "glibc", "python": ">=3.11",
                               "seed": "libcrypto.so.3", "tui": "libopentui.so", "search": "libfff_c.so",
                               "tools": ["python3", "systemctl", "loginctl", "git", "rg", "openssl"]},
              "buildHostLibc": platform.libc_ver(), "lockfileSha256": digest(ROOT / "bun.lock"),
              "files": inventory(release), "commit": commit, "sourceTree": source, "dirty": dirty, "version": version, "bun": BUN_VERSION, "inputs": inputs,
              "sha256": digest(release / "opencode")}
    (output / "build-record.json").write_text(json.dumps(record, indent=2) + "\n")
    (release / "build.json").write_text(json.dumps({key: value for key, value in record.items() if key != "inputs"}, indent=2) + "\n")
    subprocess.run([release / "opencode", "--version"], cwd=output, check=True,
                   env=dict(environment, POSITRONIC_SKILL_ASSETS_DIR=str(release / "share/templates/global-skills")))
    print(json.dumps({key: value for key, value in record.items() if key != "inputs"}, indent=2))


if __name__ == "__main__":
    main()
