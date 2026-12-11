#!/usr/bin/env python3
"""Build a pinned native bridge from audited sources; never deploy implicitly."""
import argparse
import gzip
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import shlex
import shutil
import stat
import subprocess
import sys

sys.dont_write_bytecode = True

from positronic_native_package import BINARIES, INSTALLERS, UNINSTALLERS, digest, inventory

ROOT = Path(__file__).resolve().parents[2]
BUN_VERSION = "1.4.2"
COMPILE_TARGETS = {"linux-x86_64": "linux-x64", "macos-arm64": "darwin-arm64", "windows-x64": "windows-x64-baseline"}
HOST_TARGETS = {("Linux", "x86_64"): "linux-x86_64", ("Darwin", "arm64"): "macos-arm64",
                ("Windows", "amd64"): "windows-x64"}
REQUIREMENTS = {
    "linux-x86_64": {"cpu": "avx2", "libc": "glibc", "python": ">=3.11", "seed": "libcrypto.so.3",
                     "tui": "libopentui.so", "search": "libfff_c.so",
                     "tools": ["python3", "systemctl", "loginctl", "git", "rg", "openssl"]},
    "macos-arm64": {"os": "macOS 15", "cpu": "arm64", "tui": "libopentui.dylib", "search": "libfff_c.dylib",
                    "python": ">=3.11", "tools": ["python3", "pkgutil", "launchctl", "git", "rg"]},
    "windows-x64": {"os": "Windows 11", "cpu": "x64", "tui": "opentui.dll", "search": "fff_c.dll",
                    "python": ">=3.11", "tools": ["py", "PowerShell", "Task Scheduler", "git", "rg"]},
}


def worktree_difference(root):
    """Describe the first difference between the checkout and HEAD.

    ``git status --porcelain`` stays empty when core.autocrlf rewrites a file
    or when a skip-worktree or assume-unchanged path is edited. The release
    copies those worktree bytes, so the blob hash has to match as well.
    """
    status = subprocess.check_output(["git", "status", "--porcelain=v1", "--untracked-files=all"], cwd=root)
    if status:
        return f"Git status reports {os.fsdecode(status.splitlines()[0])!r}"
    algorithm = subprocess.check_output(["git", "rev-parse", "--show-object-format"], cwd=root, text=True).strip()
    if algorithm not in hashlib.algorithms_available:
        return f"Unsupported Git object hash {algorithm!r}"
    filemode = subprocess.check_output(
        ["git", "config", "--get", "--default", "true", "core.filemode"], cwd=root, text=True).strip() != "false"
    symlinks = subprocess.check_output(
        ["git", "config", "--type=bool", "--get", "--default", "true", "core.symlinks"], cwd=root,
        text=True).strip() != "false"
    listed = subprocess.check_output(["git", "ls-files", "-z", "--stage"], cwd=root)
    for entry in listed.split(b"\0"):
        if not entry:
            continue
        meta, relative = entry.split(b"\t", 1)
        mode, blob, stage = meta.split()
        name = os.fsdecode(relative)
        if stage != b"0":
            return f"Unmerged index entry {name!r}"
        path = root / name
        try:
            info = path.lstat()
        except OSError:
            return f"Cannot stat tracked path {name!r}"
        if mode == b"120000":
            if stat.S_ISLNK(info.st_mode):
                payload = os.fsencode(os.readlink(path))
            elif not symlinks and stat.S_ISREG(info.st_mode):
                # Git stores the literal target as a regular file when symlinks are disabled.
                payload = path.read_bytes()
            else:
                return f"Expected a symbolic link at {name!r}"
        elif mode in (b"100644", b"100755"):
            if not stat.S_ISREG(info.st_mode):
                return f"Expected a regular file at {name!r}"
            if filemode and bool(info.st_mode & 0o111) != (mode == b"100755"):
                return f"Execute bits differ at {name!r}"
            payload = path.read_bytes()
        else:
            return f"Unsupported index mode {mode.decode()!r} at {name!r}"
        header = f"blob {len(payload)}\0".encode()
        if hashlib.new(algorithm, header + payload).hexdigest() != blob.decode():
            return f"Checkout bytes differ from the Git blob at {name!r}"
    return None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bun", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--target", choices=COMPILE_TARGETS, default="linux-x86_64")
    parser.add_argument("--version", help="set an explicit public version (major.minor.patch) on a clean checkout")
    parser.add_argument("--allow-dirty", action="store_true", help="produce a development artifact that cannot be installed")
    args = parser.parse_args()
    target = args.target
    host = HOST_TARGETS.get((platform.system(), platform.machine().lower()))
    if target == "linux-x86_64":
        if host != target or platform.libc_ver()[0] != "glibc":
            raise SystemExit("The Linux build requires Linux x86_64 with glibc")
        if "avx2" not in Path("/proc/cpuinfo").read_text().split():
            raise SystemExit("The Linux build requires AVX2")
    if args.version is not None and not re.fullmatch(r"(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2}", args.version):
        raise SystemExit("Use an explicit version in major.minor.patch form")
    difference = worktree_difference(ROOT)
    dirty = difference is not None
    if dirty and (not args.allow_dirty or args.version is not None):
        raise SystemExit(f"Commit changes before building a qualification release. {difference}")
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
    version = args.version or f"0.1.0-native.{commit[:12]}.{'dirty.' if dirty else ''}{source[:12]}"
    models = output / "models.dev.json"
    models.write_bytes(gzip.decompress((ROOT / "positronic/build/models.dev.json.gz").read_bytes()))
    environment = dict(os.environ, PATH=os.pathsep.join((str(bun.parent), os.environ["PATH"])), OPENCODE_VERSION=version,
                       OPENCODE_CHANNEL="positronic-oci", MODELS_DEV_API_JSON=str(models))
    environment.pop("OPENCODE_RELEASE", None)
    dist = output / "dist"
    compile_target = COMPILE_TARGETS[target]
    with (output / "build.log").open("w") as log:
        dependencies = [] if target == host else ["--os=*", "--cpu=*"]
        result = subprocess.run([bun, "install", "--frozen-lockfile", "--ignore-scripts", *dependencies], cwd=ROOT,
                                env=environment, stdout=log, stderr=subprocess.STDOUT)
        if not result.returncode:
            result = subprocess.run([bun, "run", "script/build.ts", f"--target={compile_target}", f"--outdir={dist}",
                                     "--skip-install", "--skip-embed-web-ui"], cwd=ROOT / "packages/opencode",
                                    env=environment, stdout=log, stderr=subprocess.STDOUT)
    if result.returncode:
        print((output / "build.log").read_text()[-12000:])
        raise SystemExit(result.returncode)
    release = output / "release"
    release.mkdir()
    binary = release / BINARIES[target]
    built = "opencode.exe" if target == "windows-x64" else "opencode"
    shutil.copy2(dist / f"opencode-{compile_target}" / "bin" / built, binary)
    shutil.copytree(ROOT / "positronic/share", release / "share")
    shutil.copy2(ROOT / "LICENSE", release / "LICENSE")
    shutil.copy2(ROOT / "vendor/opencode/LICENSE", release / "LICENSE.OpenCode")
    shutil.copy2(ROOT / "positronic/opencode.example.jsonc", release / "opencode.jsonc")
    for name in (INSTALLERS[target], UNINSTALLERS[target]):
        script = ROOT / "positronic/scripts" / name
        if script.is_file():
            shutil.copy2(script, release / name)
    for name in ("positronic_native_diagnostics.py", "positronic_native_choices.py",
                 "positronic_native_activation.py", "positronic_native_inventory.py",
                 "positronic_native_quiesce.py", "positronic_native_purge.py"):
        shutil.copy2(ROOT / "positronic/scripts" / name, release)
    if target == "linux-x86_64":
        build_linux(release, bun, environment, output)
    else:
        for name in ("positronic-native-portable.py", "positronic_native_package.py", "positronic_native_lock.py"):
            shutil.copy2(ROOT / "positronic/scripts" / name, release / name)
    if not dirty:
        difference = worktree_difference(ROOT)
        if difference is not None:
            raise SystemExit(f"Source changed during build. {difference}")
        if subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip() != commit:
            raise SystemExit("Source changed during build. HEAD moved")
    record = {"schema": 1, "channel": "positronic-oci", "architecture": target,
              **({"nativePlacement": "loopback-tls"} if target == "linux-x86_64" else {}),
              "requirements": REQUIREMENTS[target],
              "buildHostLibc": platform.libc_ver(), "lockfileSha256": digest(ROOT / "bun.lock"),
              "files": inventory(release, target), "commit": commit, "sourceTree": source, "dirty": dirty,
              "version": version, "bun": BUN_VERSION, "inputs": inputs, "sha256": digest(binary)}
    (output / "build-record.json").write_text(json.dumps(record, indent=2) + "\n")
    (release / "build.json").write_text(json.dumps({key: value for key, value in record.items() if key != "inputs"}, indent=2) + "\n")
    if target == host:
        home = output / "smoke-home"
        home.mkdir(mode=0o700)
        smoke_env = dict(environment, HOME=str(home), USERPROFILE=str(home), APPDATA=str(home / "appdata"),
                         LOCALAPPDATA=str(home / "localappdata"), POSITRONIC_HOME=str(home / "positronic"),
                         POSITRONIC_SKILL_ASSETS_DIR=str(release / "share/templates/global-skills"))
        smoke_env.update({f"XDG_{part.upper()}_HOME": str(home / part) for part in ("data", "config", "state", "cache")})
        reported = subprocess.check_output([binary, "--version"], text=True, cwd=home, env=smoke_env).strip()
        if reported != version:
            raise SystemExit(f"Expected version {version}, got {reported}")
    print(json.dumps({key: value for key, value in record.items() if key != "inputs"}, indent=2))


def build_linux(release, bun, environment, output):
    for name in ("positronic-serve-native.py", "positronic_native_lock.py", "positronic_native_docker.py",
                 "positronic-policy-authority-launch.py", "positronic_native_package.py",
                 "positronic-native-uninstall.py"):
        shutil.copy2(ROOT / "positronic/scripts" / name, release / name)
    shutil.copy2(ROOT / "positronic/systemd/positronic-broker-native.service", release / "positronic-broker-native.service")
    crypto = subprocess.run(["pkg-config", "--cflags", "--libs", "libcrypto >= 3", "libcrypto < 4"],
                            env=environment, capture_output=True, text=True)
    if crypto.returncode:
        raise SystemExit("OpenSSL 3 development files are required; select their pkgconfig directory with PKG_CONFIG_PATH")
    crypto_flags = ["-l:libcrypto.so.3" if flag == "-lcrypto" else flag for flag in shlex.split(crypto.stdout)]
    subprocess.run(["cc", "-std=c11", "-O2", "-Wall", "-Wextra", "-Werror", "-o",
                    release / "positronic-seed", ROOT / "positronic/runtime/seed.c", *crypto_flags], check=True)
    with (output / "build.log").open("a") as log:
        subprocess.run([bun, "build", "--compile", str(ROOT / "positronic/runtime/mcp-reconcile.ts"),
                        "--outfile", str(release / "positronic-mcp-reconcile")],
                       cwd=ROOT, env=environment, stdout=log, stderr=subprocess.STDOUT, check=True)


if __name__ == "__main__":
    main()
