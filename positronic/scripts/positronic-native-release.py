#!/usr/bin/env python3
"""Assemble native rehearsals and verify or publish attested release assets."""

import argparse
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

sys.dont_write_bytecode = True

from positronic_native_package import digest, extract, verify

REPOSITORY = "p-bean-labs/positronic"
WORKFLOW = ".github/workflows/native-release.yml"
REF = "refs/heads/main"
MANIFEST = "native-release.json"
SUFFIXES = {"linux-x86_64": ".tar.gz", "macos-arm64": ".pkg", "windows-x64": ".zip"}
SCRIPTS = {"install", "install.ps1", "uninstall", "uninstall.ps1"}


def identity(version, commit, status="rehearsal"):
    if not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", version) or not re.fullmatch(r"[a-f0-9]{40}", commit):
        raise ValueError("Expected a public version and full lowercase commit SHA")
    return {"schema": 1, "status": status, "repository": REPOSITORY, "workflow": WORKFLOW,
            "ref": REF, "tag": f"v{version}", "version": version, "commit": commit}


def asset_name(version, target):
    return f"positronic-{version}-{target}{SUFFIXES[target]}"


def verify_assets(directory, manifest, expected, *, require_complete=False):
    if any(manifest[key] != value for key, value in expected.items()):
        raise ValueError(f"Manifest identity differs from the expected {expected['status']}")
    for field in ("runId", "runAttempt"):
        if type(manifest[field]) is not int or manifest[field] < 1:
            raise ValueError(f"Invalid manifest {field}")
    assets = manifest["assets"]
    names = {asset_name(expected["version"], target): target for target in SUFFIXES}
    if expected["status"] == "release":
        names.update(dict.fromkeys(SCRIPTS))
    if require_complete or expected["status"] == "release":
        for asset in assets:
            if asset.get("target") is not None and asset["missingDistributionFiles"] != []:
                raise ValueError(f"Incomplete archive: {asset['name']}")
            if asset.get("target") is not None and not re.fullmatch(r"[a-f0-9]{64}", asset.get("inventorySha256", "")):
                raise ValueError(f"Missing inventory identity: {asset['name']}")
    if len(assets) != len(names) or {asset["name"]: asset.get("target") for asset in assets} != names:
        raise ValueError("Manifest asset list differs from the expected distribution")
    if {path.name for path in directory.iterdir()} != {MANIFEST, *names}:
        raise ValueError("Distribution directory differs from manifest")
    for asset in assets:
        path = directory / asset["name"]
        if path.is_symlink() or not path.is_file() or digest(path) != asset["sha256"]:
            raise ValueError(f"Asset SHA-256 differs for {path.name}")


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
                           "inventorySha256": record["inventorySha256"],
                           "missingDistributionFiles": record["missingDistributionFiles"]})
        manifest = dict(expected, runId=args.run_id, runAttempt=args.attempt, assets=assets)
        (stage / MANIFEST).write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
        verify_assets(stage, manifest, expected, require_complete=args.require_complete)
        stage.rename(output)


def gh_api(endpoint, *options):
    return json.loads(subprocess.check_output(["gh", "api", "--hostname", "github.com",
                                              endpoint, *options]))


def verify_distribution(args, expected):
    path = args.directory / MANIFEST
    if path.is_symlink() or not path.is_file():
        raise ValueError("Expected a regular manifest file")
    subprocess.run(["gh", "attestation", "verify", str(path), "--repo", REPOSITORY,
                    "--signer-workflow", f"{REPOSITORY}/{WORKFLOW}",
                    "--source-ref", REF, "--source-digest", args.commit,
                    "--deny-self-hosted-runners"], check=True)
    manifest = json.loads(path.read_bytes())
    verify_assets(args.directory, manifest, expected,
                  require_complete=getattr(args, "extract_target", None) is not None)
    if expected["status"] == "release":
        if manifest["runId"] != args.run_id:
            raise ValueError("Manifest run ID differs from the selected run")
        run = gh_api(f"repos/{REPOSITORY}/actions/runs/{args.run_id}/attempts/{manifest['runAttempt']}")
        if (run["conclusion"], run["head_branch"], run["head_sha"], run["path"], run["event"]) != (
            "success", REF.removeprefix("refs/heads/"), args.commit, WORKFLOW, "workflow_dispatch"
        ):
            raise ValueError("Expected a successful native release workflow from main")
    print("Verified the manifest and all native distribution hashes", flush=True)
    return manifest


def verify_extracted(directory, manifest, target):
    asset = next(asset for asset in manifest["assets"] if asset.get("target") == target)
    with tempfile.TemporaryDirectory(prefix="positronic-verified-") as work:
        release = extract(directory / asset["name"], Path(work) / "extracted", target)
        record, inventory = verify(release, architecture=target)
        if (record["version"], record["commit"], inventory) != (
            manifest["version"], manifest["commit"], asset["inventorySha256"]
        ):
            raise ValueError(f"Extracted identity differs for {target}")
    print(f"Verified extracted {target} version, commit and inventory {inventory}", flush=True)


def remote_tag(tag):
    ref = f"refs/tags/{tag}"
    refs = subprocess.check_output(["git", "ls-remote", f"https://github.com/{REPOSITORY}.git",
                                    ref, ref + "^{}"], text=True)
    commits = {name: sha for sha, name in (line.split() for line in refs.splitlines())}
    return commits.get(ref + "^{}", commits.get(ref))


def publish(directory, manifest):
    if os.environ.get("NATIVE_RELEASE_IMMUTABILITY_CONFIRMED") != "true":
        raise ValueError("Confirm release immutability in repository settings before publishing")
    tag = manifest["tag"]
    commit = manifest["commit"]
    if remote_tag(tag) not in (None, commit):
        raise ValueError("Existing tag points to a different commit")

    endpoint = f"repos/{REPOSITORY}/releases"
    pages = gh_api(endpoint + "?per_page=100", "--paginate", "--slurp")
    matches = [release for page in pages for release in page if release["tag_name"] == tag]
    if len(matches) > 1:
        raise ValueError("Multiple releases use the selected tag")
    release = matches[0] if matches else gh_api(
        endpoint, "-X", "POST", "-f", f"tag_name={tag}", "-f", f"target_commitish={commit}",
        "-f", f"name=Positronic {manifest['version']}", "-F", "draft=true",
    )
    expected = {asset["name"]: "sha256:" + asset["sha256"] for asset in manifest["assets"]}
    expected[MANIFEST] = "sha256:" + digest(directory / MANIFEST)
    release_endpoint = f"{endpoint}/{release['id']}"
    if release["draft"]:
        if release["target_commitish"] != commit:
            raise ValueError("Existing draft targets a different commit")
        uploaded = release_assets(release)
        if any(expected.get(name) != value for name, value in uploaded.items()):
            raise ValueError("Existing draft contains unexpected or different assets")
        missing = sorted(expected.keys() - uploaded.keys())
        if missing:
            subprocess.run(["gh", "release", "upload", tag, "--repo", REPOSITORY,
                            *(str((directory / name).resolve()) for name in missing)], check=True)
        release = gh_api(release_endpoint)
        if not release["draft"] or release["target_commitish"] != commit or release_assets(release) != expected:
            raise ValueError("Draft identity or uploaded assets changed before publication")
        if remote_tag(tag) not in (None, commit):
            raise ValueError("Tag changed before publication")
        release = gh_api(release_endpoint, "-X", "PATCH", "-F", "draft=false")

    if release["draft"] or not release["immutable"] or release_assets(release) != expected or remote_tag(tag) != commit:
        raise ValueError("Published release identity, immutability, or asset digests differ")
    print(release["html_url"])


def release_assets(release):
    return {asset["name"]: asset["digest"] if asset["state"] == "uploaded" else None
            for asset in release["assets"]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    collect = commands.add_parser("assemble")
    collect.add_argument("--candidates", type=Path, required=True)
    collect.add_argument("--output", type=Path, required=True)
    collect.add_argument("--run-id", type=int, required=True)
    collect.add_argument("--attempt", type=int, required=True)
    collect.add_argument("--require-complete", action="store_true")
    check = commands.add_parser("verify")
    check.add_argument("--directory", type=Path, required=True)
    check.add_argument("--release-run", dest="run_id", type=int, help="require a final release from this run")
    check.add_argument("--extract-target", choices=SUFFIXES, help="verify the complete payload on its native host")
    promote = commands.add_parser("publish")
    promote.add_argument("--directory", type=Path, required=True)
    promote.add_argument("--release-run", dest="run_id", type=int, required=True)
    for command in (collect, check, promote):
        command.add_argument("--version", required=True)
        command.add_argument("--commit", required=True)
    args = parser.parse_args()
    if args.command == "assemble":
        assemble(args, identity(args.version, args.commit))
        return
    expected = identity(args.version, args.commit, "release" if args.run_id is not None else "rehearsal")
    manifest = verify_distribution(args, expected)
    if args.command == "publish":
        publish(args.directory, manifest)
    elif args.extract_target:
        verify_extracted(args.directory, manifest, args.extract_target)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError) as error:
        sys.exit(f"Positronic native release: {error}")
