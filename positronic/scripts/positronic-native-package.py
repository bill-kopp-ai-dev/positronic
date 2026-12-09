#!/usr/bin/env python3
"""Create and verify native distribution candidates without publishing them."""

import argparse
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import zipfile

sys.dont_write_bytecode = True

from positronic_native_package import BINARIES, INSTALLERS, UNINSTALLERS, digest, verify

ARCHIVE_SUFFIXES = {"linux-x86_64": ".tar.gz", "macos-arm64": ".pkg", "windows-x64": ".zip"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    package = commands.add_parser("pack", help="archive an inventoried release directory")
    package.add_argument("--release", type=Path, required=True)
    package.add_argument("--output", type=Path, required=True, help="new directory for the candidate and its record")
    package.add_argument("--require-complete", action="store_true", help="require both native lifecycle entries")
    check = commands.add_parser("verify", help="verify the extracted inventory and expected identity")
    check.add_argument("--release", type=Path, required=True)
    check.add_argument("--target", choices=BINARIES, required=True)
    check.add_argument("--version", required=True)
    check.add_argument("--commit", required=True)
    checksum = commands.add_parser("sha256", help="hash the current bytes of a final artifact")
    checksum.add_argument("artifact", type=Path)
    checksum.add_argument("--expect", help="refuse a digest other than this trusted SHA-256")
    args = parser.parse_args()

    if args.command == "sha256":
        actual = digest(args.artifact)
        if args.expect is not None and actual != args.expect.lower():
            raise ValueError("Archive SHA-256 differs")
        print(actual)
        return
    if args.command == "verify":
        record, identity = verify(args.release, architecture=args.target)
        if (record["version"], record["commit"]) != (args.version, args.commit):
            raise ValueError("Unexpected native release version or commit")
        print(json.dumps({"architecture": args.target, "version": args.version, "commit": args.commit,
                          "executableSha256": record["sha256"], "inventorySha256": identity}, indent=2))
        return
    pack(args.release, args.output, args.require_complete)


def pack(release, output, require_complete):
    record, identity = verify(release)
    target = record["architecture"]
    version = record["version"]
    commit = record["commit"]
    if not isinstance(version, str) or not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+(?:-native\.[a-f0-9]{12}\.[a-f0-9]{12})?", version):
        raise ValueError("Invalid native package version")
    if not isinstance(commit, str) or not re.fullmatch(r"[a-f0-9]{40}", commit):
        raise ValueError("Invalid native package commit")
    required = {"LICENSE", "positronic_native_diagnostics.py", "positronic_native_choices.py",
                "positronic_native_lock.py", "positronic_native_activation.py", "positronic_native_inventory.py",
                "positronic_native_quiesce.py", "positronic_native_purge.py",
                INSTALLERS[target], UNINSTALLERS[target]}
    if target == "linux-x86_64":
        required.update({"positronic_native_package.py", "positronic_native_docker.py",
                         "positronic-policy-authority-launch.py", "positronic-mcp-reconcile",
                         "positronic-native-uninstall.py"})
    else:
        required.update({"positronic-native-portable.py", "positronic_native_package.py"})
    missing = sorted(required - record["files"].keys())
    if require_complete and missing:
        raise ValueError(f"Release is missing required files: {', '.join(missing)}")
    output = output.resolve()
    if output.exists() or output.is_relative_to(release.resolve()):
        raise ValueError("Use a new package output directory outside the release directory")
    if target == "macos-arm64" and not shutil.which("pkgbuild"):
        raise ValueError("Packaging macOS requires pkgbuild on a macOS runner")

    name = f"positronic-{version}-{target}{ARCHIVE_SUFFIXES[target]}"
    with tempfile.TemporaryDirectory(prefix=".positronic-package-", dir=output.parent) as temporary:
        work = Path(temporary)
        payload = work / "payload"
        staged = payload / "release"
        shutil.copytree(release, staged, symlinks=True)
        if verify(staged, architecture=target)[1] != identity:
            raise ValueError("Release changed while staging the archive")
        destination = work / "candidate"
        destination.mkdir(mode=0o700)
        artifact = destination / name
        if target == "linux-x86_64":
            with tarfile.open(artifact, "w:gz") as archive:
                archive.add(staged, arcname="release")
        if target == "windows-x64":
            with zipfile.ZipFile(artifact, "w", compression=zipfile.ZIP_DEFLATED) as archive:
                for path in sorted(staged.rglob("*")):
                    if path.is_file():
                        archive.write(path, path.relative_to(payload).as_posix())
        if target == "macos-arm64":
            subprocess.run(["pkgbuild", "--root", payload, "--identifier", "com.positronicbean.positronic.payload",
                            "--version", version.split("-", 1)[0], "--install-location",
                            f"/Library/Application Support/Positronic/Packages/{version}", artifact], check=True)

        package = {"status": "candidate", "architecture": target, "version": version, "commit": commit,
                   "asset": name, "sha256": digest(artifact), "executableSha256": record["sha256"],
                   "inventorySha256": identity, "missingDistributionFiles": missing}
        (destination / "package-record.json").write_text(json.dumps(package, indent=2) + "\n")
        destination.rename(output)
    print(json.dumps(package, indent=2))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, subprocess.SubprocessError) as error:
        sys.exit(f"Positronic native package: {error}")
