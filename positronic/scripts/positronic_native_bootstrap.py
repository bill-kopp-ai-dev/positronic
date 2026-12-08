"""Runtime embedded in the two versioned native installation assets."""

import argparse
import platform
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from urllib.request import urlopen

from positronic_native_package import INSTALLERS, digest, extract, verify


def bootstrap(release_identity, packages, operation="install"):
    removing = operation == "uninstall"
    parser = argparse.ArgumentParser(description=f"{operation.capitalize()} a verified Positronic native release.",
                                     allow_abbrev=False)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--describe", action="store_true", help="show the selected package without downloading it")
    mode.add_argument("--verify-only", action="store_true", help="verify the archive and extracted payload")
    parser.add_argument("--archive", type=Path, help="verify a local copy instead of downloading it")
    if removing:
        parser.add_argument("--purge", action="store_true", help="permanently delete verified managed data")
    else:
        parser.add_argument("installer_options", nargs=argparse.REMAINDER, help="pass installer flags after --")
    args = parser.parse_args()
    options = [] if removing else args.installer_options
    if options and (options[0] != "--" or args.describe or args.verify_only):
        parser.error("Pass installer flags after -- only when installing")
    if removing and args.purge and (args.describe or args.verify_only):
        parser.error("--purge requires removal mode")

    target = {("linux", "x86_64"): "linux-x86_64", ("darwin", "arm64"): "macos-arm64",
              ("win32", "amd64"): "windows-x64"}.get((sys.platform, platform.machine().lower()))
    if target not in packages:
        raise ValueError(f"Unsupported platform. This installer contains: {', '.join(packages)}")
    package = packages[target]
    version = release_identity["version"]
    commit = release_identity["commit"]
    tag = release_identity["tag"]
    repository = release_identity["repository"]
    url = f"https://github.com/{repository}/releases/download/{tag}/{package['name']}"
    print(f"Positronic {version} ({tag})\nRepository: {repository}\nCommit: {commit}\n"
          f"Target: {target}\nPackage: {package['name']}\nSHA-256: {package['sha256']}\n"
          f"Inventory SHA-256: {package['inventorySha256']}\nURL: {url}", file=sys.stderr, flush=True)
    if args.describe:
        return
    if not removing and target == "linux-x86_64" and not args.verify_only and not options[1:]:
        parser.error("Pass Linux installer options after --, including --home and the selected profile for a new installation")

    # Windows TEMP can use an 8.3 alias. The installer requires canonical paths.
    temp_root = Path(tempfile.gettempdir()).resolve(strict=True)
    with tempfile.TemporaryDirectory(prefix="positronic-install-", dir=temp_root) as work:
        # Verify and extract the same privately staged bytes, including for a local archive.
        archive = Path(work) / package["name"]
        if args.archive:
            shutil.copyfile(args.archive, archive)
        else:
            print(f"Downloading {package['name']}...", file=sys.stderr, flush=True)
            with urlopen(url, timeout=60) as response, archive.open("wb") as output:
                shutil.copyfileobj(response, output)
        if digest(archive) != package["sha256"]:
            raise ValueError("Package SHA-256 differs from the pinned release")
        payload = extract(archive, Path(work) / "extracted", target)
        record, inventory_sha256 = verify(payload, architecture=target)
        if (record["version"], record["commit"], inventory_sha256) != (version, commit, package["inventorySha256"]):
            raise ValueError("Extracted version, commit or inventory differs from the pinned release")
        print(f"Verified {target} package and inventory", file=sys.stderr, flush=True)
        if args.verify_only:
            return

        # Keep the packaged installer's sibling imports and ignore Python environment overrides.
        python = [sys.executable, "-E", "-s", "-B"]
        if removing:
            command = ([payload / "positronic-native-uninstall.py"] if target == "linux-x86_64"
                       else [payload / "positronic-native-portable.py", "uninstall"])
            return subprocess.run([*python, *command, *(["--purge"] if args.purge else [])]).returncode
        if target == "linux-x86_64":
            command = [payload / INSTALLERS[target]]
            identity = ["--release", payload]
        else:
            command = [payload / "positronic-native-portable.py", "install"]
            identity = ["--release", payload, "--version", version, "--commit", commit,
                        "--archive-sha256", package["sha256"], "--inventory-sha256", inventory_sha256]
        return subprocess.run([*python, *command, *options[1:], *identity]).returncode
