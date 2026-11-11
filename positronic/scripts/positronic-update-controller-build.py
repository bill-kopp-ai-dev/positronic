#!/usr/bin/env python3
"""Bundle the independent update controller using the OCI-pinned Bun."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[2]
BUN_VERSION = "1.3.14"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bun", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    bun = args.bun.resolve(strict=True)
    if subprocess.check_output([bun, "--version"], text=True).strip() != BUN_VERSION:
        raise ValueError(f"Bun {BUN_VERSION} required")
    output = args.output.resolve()
    if output.is_relative_to(ROOT) or output.exists():
        raise ValueError("Use a new output directory outside the checkout")
    output.mkdir(mode=0o700, parents=True)
    helper = output / "controller.js"
    subprocess.run([bun, "build", "src/update-controller-main.ts", "--target=bun", "--outfile", helper],
                   cwd=ROOT / "packages/positronic-mcp-docker", check=True)
    record = {"schemaVersion": 1, "bunVersion": BUN_VERSION,
              "bunSha256": hashlib.sha256(bun.read_bytes()).hexdigest(),
              "helperSha256": hashlib.sha256(helper.read_bytes()).hexdigest(),
              "commit": subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip(),
              "dirty": bool(subprocess.check_output(["git", "status", "--porcelain"], cwd=ROOT))}
    (output / "build.json").write_text(json.dumps(record, indent=2) + "\n")
    print(json.dumps(record, indent=2))


if __name__ == "__main__":
    main()
