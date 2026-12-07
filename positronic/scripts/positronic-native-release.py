#!/usr/bin/env python3
"""Assemble and verify the native release rehearsal from smoke-tested archives."""

import argparse
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

sys.dont_write_bytecode = True

from positronic_native_package import digest

REPOSITORY = "p-bean-labs/positronic"
WORKFLOW = ".github/workflows/native-release.yml"
REF = "refs/heads/main"
MANIFEST = "native-release.json"
SUFFIXES = {"linux-x86_64": ".tar.gz", "macos-arm64": ".pkg", "windows-x64": ".zip"}


def identity(version, commit):
    if not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", version) or not re.fullmatch(r"[a-f0-9]{40}", commit):
        raise ValueError("Expected a public version and full lowercase commit SHA")
    return {"schema": 1, "status": "rehearsal", "repository": REPOSITORY, "workflow": WORKFLOW,
            "ref": REF, "tag": f"v{version}", "version": version, "commit": commit}


def asset_name(version, target):
    return f"positronic-{version}-{target}{SUFFIXES[target]}"


def verify_assets(directory, manifest, expected):
    if any(manifest[key] != value for key, value in expected.items()):
        raise ValueError("Manifest identity differs from the expected rehearsal")
    for field in ("runId", "runAttempt"):
        if type(manifest[field]) is not int or manifest[field] < 1:
            raise ValueError(f"Invalid manifest {field}")
    assets = manifest["assets"]
    names = {target: asset_name(expected["version"], target) for target in SUFFIXES}
    if len(assets) != len(names) or {asset["target"]: asset["name"] for asset in assets} != names:
        raise ValueError("Manifest must list exactly one archive per target")
    if {path.name for path in directory.iterdir()} != {MANIFEST, *names.values()}:
        raise ValueError("Distribution directory differs from manifest")
    for asset in assets:
        path = directory / asset["name"]
        if path.is_symlink() or not path.is_file() or digest(path) != asset["sha256"]:
            raise ValueError(f"Archive SHA-256 differs for {path.name}")


def assemble(args, expected):
    output = args.output.resolve()
    if output.exists() or output.is_relative_to(args.candidates.resolve()):
        raise ValueError("Use a new output directory outside the candidates")
    assets = []
    with tempfile.TemporaryDirectory(prefix=".native-release-", dir=output.parent) as temporary:
        stage = Path(temporary)
        for target in SUFFIXES:
            candidate = args.candidates / f"native-candidate-{target}-{args.attempt}"
            record = json.loads((candidate / "package-record.json").read_bytes())
            smoke = json.loads((candidate / "smoke-record.json").read_bytes())
            name = asset_name(args.version, target)
            if (record["architecture"], record["version"], record["commit"], record["asset"]) != (
                target, args.version, args.commit, name
            ) or record != smoke["package"] or smoke["reportedVersion"] != args.version:
                raise ValueError(f"Package and smoke identity differ for {target}")
            shutil.copyfile(candidate / name, stage / name)
            assets.append({"target": target, "name": name, "sha256": record["sha256"],
                           "missingDistributionFiles": record["missingDistributionFiles"]})
        manifest = dict(expected, runId=args.run_id, runAttempt=args.attempt, assets=assets)
        (stage / MANIFEST).write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
        verify_assets(stage, manifest, expected)
        stage.rename(output)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    collect = commands.add_parser("assemble")
    collect.add_argument("--candidates", type=Path, required=True)
    collect.add_argument("--output", type=Path, required=True)
    collect.add_argument("--run-id", type=int, required=True)
    collect.add_argument("--attempt", type=int, required=True)
    check = commands.add_parser("verify")
    check.add_argument("--directory", type=Path, required=True)
    for command in (collect, check):
        command.add_argument("--version", required=True)
        command.add_argument("--commit", required=True)
    args = parser.parse_args()
    expected = identity(args.version, args.commit)
    if args.command == "assemble":
        assemble(args, expected)
        return
    path = args.directory / MANIFEST
    if path.is_symlink() or not path.is_file():
        raise ValueError("Expected a regular manifest file")
    subprocess.run(["gh", "attestation", "verify", str(path), "--repo", REPOSITORY,
                    "--signer-workflow", f"{REPOSITORY}/{WORKFLOW}",
                    "--source-ref", REF, "--source-digest", args.commit,
                    "--deny-self-hosted-runners"], check=True)
    verify_assets(args.directory, json.loads(path.read_bytes()), expected)
    print("Verified the manifest and all native archive hashes")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError) as error:
        sys.exit(f"Positronic native release: {error}")
