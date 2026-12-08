#!/usr/bin/env python3
"""Assemble native rehearsals and verify or publish attested release assets."""

import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import zlib

sys.dont_write_bytecode = True

from positronic_native_package import digest, extract, verify

REPOSITORY = "p-bean-labs/positronic"
WORKFLOW = ".github/workflows/native-release.yml"
REF = "refs/heads/main"
MANIFEST = "native-release.json"
SUFFIXES = {"linux-x86_64": ".tar.gz", "macos-arm64": ".pkg", "windows-x64": ".zip"}
SCRIPT_TARGETS = {"": ("linux-x86_64", "macos-arm64"), ".ps1": ("windows-x64",)}
OPERATIONS = ("install", "uninstall")


def identity(version, commit, status="rehearsal", schema=2):
    if not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", version) or not re.fullmatch(r"[a-f0-9]{40}", commit):
        raise ValueError("Expected a public version and full lowercase commit SHA")
    return {"schema": schema, "status": status, "repository": REPOSITORY, "workflow": WORKFLOW,
            "ref": REF, "tag": f"v{version}", "version": version, "commit": commit}


def asset_name(version, target):
    return f"positronic-{version}-{target}{SUFFIXES[target]}"


def verify_manifest(manifest, expected, *, require_complete=False):
    if any(manifest[key] != value for key, value in expected.items()):
        raise ValueError(f"Manifest identity differs from the expected {expected['status']}")
    for field in ("runId", "runAttempt"):
        if type(manifest[field]) is not int or manifest[field] < 1:
            raise ValueError(f"Invalid manifest {field}")
    assets = manifest["assets"]
    names = {asset_name(expected["version"], target): target for target in SUFFIXES}
    if expected["schema"] == 2:
        names.update(dict.fromkeys(operation + suffix for operation in OPERATIONS for suffix in SCRIPT_TARGETS))
    if len(assets) != len(names) or {asset["name"]: asset.get("target") for asset in assets} != names:
        raise ValueError("Manifest asset list differs from the expected distribution")
    for asset in assets:
        if not re.fullmatch(r"[a-f0-9]{64}", asset["sha256"]):
            raise ValueError(f"Invalid asset SHA-256: {asset['name']}")
    if require_complete or expected["schema"] == 2:
        for asset in assets:
            if asset.get("target") is not None and asset["missingDistributionFiles"] != []:
                raise ValueError(f"Incomplete archive: {asset['name']}")
            if asset.get("target") is not None and not re.fullmatch(r"[a-f0-9]{64}", asset.get("inventorySha256", "")):
                raise ValueError(f"Missing inventory identity: {asset['name']}")


def verify_assets(directory, manifest, expected, *, require_complete=False):
    verify_manifest(manifest, expected, require_complete=require_complete)
    names = {asset["name"] for asset in manifest["assets"]}
    if {path.name for path in directory.iterdir()} != {MANIFEST, *names}:
        raise ValueError("Distribution directory differs from manifest")
    for asset in manifest["assets"]:
        verify_asset(directory / asset["name"], asset["sha256"])


def verify_asset(path, sha256):
    if path.is_symlink() or not path.is_file() or digest(path) != sha256:
        raise ValueError(f"Asset SHA-256 differs for {path.name}")


def add_bootstraps(directory, manifest):
    scripts = Path(__file__).resolve().parent
    inventory_source = (scripts / "positronic_native_package.py").read_text(encoding="utf-8")
    diagnostics_source = (scripts / "positronic_native_diagnostics.py").read_text(encoding="utf-8")
    runtime = (scripts / "positronic_native_bootstrap.py").read_text(encoding="utf-8")
    modules = ("positronic_native_choices", "positronic_native_docker", "positronic_native_guided")
    embedded = "\n".join(
        f'module = ModuleType({name!r})\n'
        f'exec(compile({(scripts / (name + ".py")).read_text(encoding="utf-8")!r}, {name + ".py"!r}, "exec"), module.__dict__)\n'
        f'sys.modules[module.__name__] = module'
        for name in modules
    )
    identity = {key: manifest[key] for key in ("repository", "workflow", "ref", "tag", "version", "commit")}
    packages = {asset["target"]: asset for asset in manifest["assets"]}
    for operation, suffix in ((op, ext) for op in OPERATIONS for ext in SCRIPT_TARGETS):
        name = operation + suffix
        targets = SCRIPT_TARGETS[suffix]
        selected = {target: packages[target] for target in targets}
        source = f'''import sys
from types import ModuleType

if sys.version_info < (3, 11):
    sys.exit("[Positronic] [Preflight] ERROR Install Python 3.11 or newer and rerun this script.")

module = ModuleType("positronic_native_diagnostics")
exec(compile({diagnostics_source!r}, "positronic_native_diagnostics.py", "exec"), module.__dict__)
sys.modules[module.__name__] = module

module = ModuleType("positronic_native_package")
exec(compile({inventory_source!r}, "positronic_native_package.py", "exec"), module.__dict__)
sys.modules[module.__name__] = module

{embedded}

{runtime}
sys.exit(bootstrap({identity!r}, {selected!r}, {operation!r}))
'''
        path = directory / name
        template = (scripts / (f"{name}.in" if suffix else "install.in")).read_text(encoding="utf-8")
        if suffix:
            encoded = base64.b64encode(zlib.compress(source.encode())).decode()
            source = f'import base64, zlib; exec(zlib.decompress(base64.b64decode({encoded!r})))'
        path.write_text(template.replace("@BOOTSTRAP@", source), encoding="utf-8", newline="\n")
        if not suffix:
            path.chmod(0o755)
        manifest["assets"].append({"name": name, "sha256": digest(path)})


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
        manifest = dict(expected, schema=1, status="rehearsal", runId=args.run_id, runAttempt=args.attempt, assets=assets)
        path = stage / MANIFEST
        path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8", newline="\n")
        complete = args.require_complete or expected["status"] == "release"
        verify_assets(stage, manifest, dict(expected, schema=1, status="rehearsal"), require_complete=complete)
        if complete:
            add_bootstraps(stage, manifest)
            manifest["schema"] = expected["schema"]
            manifest["status"] = expected["status"]
            path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8", newline="\n")
            verify_assets(stage, manifest, expected)
        stage.rename(output)


def gh_api(endpoint, *options):
    return json.loads(subprocess.check_output(["gh", "api", "--hostname", "github.com",
                                              endpoint, *options]))


def verify_attestation(path, commit):
    if path.is_symlink() or not path.is_file():
        raise ValueError("Expected a regular manifest file")
    # Use the same bytes for attestation verification and subsequent parsing.
    data = path.read_bytes()
    with tempfile.TemporaryDirectory(prefix="positronic-attestation-") as work:
        copy = Path(work) / MANIFEST
        copy.write_bytes(data)
        subprocess.run(["gh", "attestation", "verify", str(copy), "--hostname", "github.com", "--repo", REPOSITORY,
                        "--signer-workflow", f"{REPOSITORY}/{WORKFLOW}",
                        "--source-ref", REF, "--source-digest", commit,
                        "--deny-self-hosted-runners"], check=True)
    return json.loads(data), hashlib.sha256(data).hexdigest()


def verify_distribution(args, expected):
    manifest, _ = verify_attestation(args.directory / MANIFEST, args.commit)
    if manifest["schema"] == 1 and expected["status"] == "rehearsal":
        expected = dict(expected, schema=1)
    verify_assets(args.directory, manifest, expected,
                  require_complete=getattr(args, "extract_target", None) is not None)
    if args.run_id is not None:
        if manifest["runId"] != args.run_id:
            raise ValueError("Manifest run ID differs from the selected run")
        run = gh_api(f"repos/{REPOSITORY}/actions/runs/{args.run_id}/attempts/{manifest['runAttempt']}")
        if (run["conclusion"], run["head_branch"], run["head_sha"], run["path"], run["event"]) != (
            "success", REF.removeprefix("refs/heads/"), args.commit, WORKFLOW, "workflow_dispatch"
        ):
            raise ValueError("Expected a successful native release workflow from main")
    print("Verified the manifest and all native distribution hashes", flush=True)
    return manifest


def verify_public(args, expected):
    manifest, manifest_sha256 = verify_attestation(args.manifest, args.commit)
    verify_manifest(manifest, expected)
    tag = expected["tag"]
    release = gh_api(f"repos/{REPOSITORY}/releases/tags/{tag}")
    if (release["tag_name"] != tag or release["draft"] or not release["immutable"] or
            remote_tag(tag) != args.commit):
        raise ValueError("Expected an immutable release with the selected tag and commit")
    if release_assets(release) != distribution_digests(manifest, manifest_sha256):
        raise ValueError("Published asset digests differ from the attested manifest")
    assets = {asset["name"]: asset["sha256"] for asset in manifest["assets"]}
    for path in args.asset:
        if path.name not in assets:
            raise ValueError(f"Asset is not listed in the manifest: {path.name}")
        verify_asset(path, assets[path.name])
        print(f"Verified {path.name} for Positronic {args.version}", flush=True)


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


def publish(directory, manifest, *, draft_only=False):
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
    expected = distribution_digests(manifest, digest(directory / MANIFEST))
    release_endpoint = f"{endpoint}/{release['id']}"
    if draft_only and not release["draft"]:
        raise ValueError("The selected version already has a published release")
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
        if draft_only:
            print(f"Verified draft {release['html_url']}")
            return
        release = gh_api(release_endpoint, "-X", "PATCH", "-F", "draft=false")

    if release["draft"] or not release["immutable"] or release_assets(release) != expected or remote_tag(tag) != commit:
        raise ValueError("Published release identity, immutability, or asset digests differ")
    print(release["html_url"])


def release_assets(release):
    return {asset["name"]: asset["digest"] if asset["state"] == "uploaded" else None
            for asset in release["assets"]}


def distribution_digests(manifest, manifest_sha256):
    digests = {asset["name"]: "sha256:" + asset["sha256"] for asset in manifest["assets"]}
    digests[MANIFEST] = "sha256:" + manifest_sha256
    return digests


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    collect = commands.add_parser("assemble")
    collect.add_argument("--candidates", type=Path, required=True)
    collect.add_argument("--output", type=Path, required=True)
    collect.add_argument("--run-id", type=int, required=True)
    collect.add_argument("--attempt", type=int, required=True)
    collect.add_argument("--require-complete", action="store_true")
    collect.add_argument("--final", action="store_true", help="assemble the complete distribution for promotion")
    check = commands.add_parser("verify")
    check.add_argument("--directory", type=Path, required=True)
    check.add_argument("--release-run", dest="run_id", type=int, help="require a final release from this run")
    check.add_argument("--final", action="store_true", help="verify the final distribution within its producing run")
    check.add_argument("--extract-target", choices=SUFFIXES, help="verify the complete payload on its native host")
    public = commands.add_parser("verify-public", help="verify the release tag, manifest and selected local assets")
    public.add_argument("--manifest", type=Path, required=True)
    public.add_argument("--asset", type=Path, action="append", required=True)
    promote = commands.add_parser("publish")
    promote.add_argument("--directory", type=Path, required=True)
    promote.add_argument("--release-run", dest="run_id", type=int, required=True)
    promote.add_argument("--draft-only", action="store_true", help="upload and verify the assets while keeping the release private")
    for command in (collect, check, public, promote):
        command.add_argument("--version", required=True)
        command.add_argument("--commit", required=True)
    args = parser.parse_args()
    if args.command == "assemble":
        assemble(args, identity(args.version, args.commit, "release" if args.final else "rehearsal"))
        return
    if args.command == "verify-public":
        verify_public(args, identity(args.version, args.commit, "release"))
        return
    final = args.run_id is not None or args.final
    expected = identity(args.version, args.commit, "release" if final else "rehearsal")
    manifest = verify_distribution(args, expected)
    if args.command == "publish":
        publish(args.directory, manifest, draft_only=args.draft_only)
    elif args.extract_target:
        verify_extracted(args.directory, manifest, args.extract_target)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError) as error:
        sys.exit(f"Positronic native release: {error}")
