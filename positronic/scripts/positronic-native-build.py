#!/usr/bin/env python3
"""Build a pinned native bridge from audited sources; never deploy implicitly."""
import argparse
import gzip
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess

ROOT = Path(__file__).resolve().parents[2]
BUN_VERSION = "1.4.2"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bun", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    bun = args.bun.resolve(strict=True)
    if subprocess.check_output([bun, "--version"], text=True).strip() != BUN_VERSION:
        raise SystemExit(f"Bun {BUN_VERSION} required")
    output = args.output.resolve()
    if output.is_relative_to(ROOT) or output.exists():
        raise SystemExit("Use a new output directory outside the checkout")
    output.mkdir(parents=True, mode=0o700)
    names = subprocess.check_output(["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z"], cwd=ROOT).decode().split("\0")
    inputs = [{"path": name, "sha256": hashlib.sha256((ROOT / name).read_bytes()).hexdigest()}
              for name in sorted(set(filter(None, names))) if (ROOT / name).is_file() and not (ROOT / name).is_symlink()]
    source = hashlib.sha256(json.dumps(inputs, sort_keys=True).encode()).hexdigest()
    commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    dirty = bool(subprocess.check_output(["git", "status", "--porcelain"], cwd=ROOT))
    version = f"0.1.0-native.{commit[:12]}.{'dirty.' if dirty else ''}{source[:12]}"
    tools = output / "tools"
    tools.mkdir()
    (tools / "bun").symlink_to(bun)
    models = output / "models.dev.json"
    models.write_bytes(gzip.decompress((ROOT / "positronic/build/models.dev.json.gz").read_bytes()))
    environment = dict(os.environ, PATH=str(tools) + ":" + os.environ["PATH"], OPENCODE_VERSION=version,
                       OPENCODE_CHANNEL="positronic-oci", MODELS_DEV_API_JSON=str(models))
    with (output / "build.log").open("w") as log:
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
    shutil.copy2(ROOT / "positronic/scripts/positronic-serve-native.py", release / "positronic-serve-native.py")
    shutil.copy2(ROOT / "positronic/systemd/positronic-broker-native.service", release / "positronic-broker-native.service")
    record = {"commit": commit, "sourceTree": source, "dirty": dirty, "version": version, "bun": BUN_VERSION, "inputs": inputs,
              "sha256": hashlib.sha256((release / "opencode").read_bytes()).hexdigest()}
    (output / "build-record.json").write_text(json.dumps(record, indent=2) + "\n")
    (release / "build.json").write_text(json.dumps({key: value for key, value in record.items() if key != "inputs"}, indent=2) + "\n")
    subprocess.run([release / "opencode", "--version"], cwd=output, check=True)
    print(json.dumps({key: value for key, value in record.items() if key != "inputs"}, indent=2))


if __name__ == "__main__":
    main()
