#!/usr/bin/env python3
"""Build the local OCI candidate and keep its provenance outside the context."""
import argparse
import hashlib
import json
import re
from pathlib import Path
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]


def git(*args, cwd=ROOT):
    return subprocess.check_output(["git", *args], cwd=cwd)


def write_release(output, record):
    if not re.fullmatch(r"sha256:[0-9a-f]{64}", record["imageId"]):
        raise ValueError("Docker image ID must be an immutable sha256 digest")
    manifest = {
        "schemaVersion": 1,
        "version": record["arguments"]["POSITRONIC_VERSION"],
        "imageId": record["imageId"],
        "buildRecord": "sha256:" + hashlib.sha256((output / "build-record.json").read_bytes()).hexdigest(),
        "sourceCommit": record["commit"],
        "sourceTree": record["sourceTree"],
    }
    if record.get("hostExecutor"):
        manifest["hostExecutor"] = record["hostExecutor"]
    (output / "release.json").write_text(json.dumps(manifest, indent=2) + "\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--allow-dirty", action="store_true", help="working build only; records patches and untracked hashes")
    parser.add_argument("--output", type=Path)
    parser.add_argument("--host-executor", type=Path,
                        help="host executable shipped with the candidate; its digest becomes the executor identity")
    args = parser.parse_args()
    output = args.output or Path(tempfile.mkdtemp(prefix="positronic-oci-"))
    output = output.resolve()
    if output.is_relative_to(ROOT):
        raise SystemExit("Build evidence must be outside the build context")
    output.mkdir(parents=True, exist_ok=True)
    if any(output.iterdir()):
        raise SystemExit("Build evidence directory must be empty")
    subprocess.run(["python3", "positronic/scripts/positronic-fork.py", "verify"], cwd=ROOT, check=True)
    origin = json.loads((ROOT / "positronic/build/origin.json").read_text())
    catalog_path = ROOT / "positronic/upstream/patches.json"
    catalog = json.loads(catalog_path.read_text())
    delta = hashlib.sha256(catalog_path.read_bytes()).hexdigest()
    actual = catalog["archivedFork"]
    commit = git("rev-parse", "HEAD").decode().strip()
    root_status = git("status", "--porcelain=v1").decode()
    dirty = bool(root_status)
    if dirty and not args.allow_dirty:
        raise SystemExit("Candidate acceptance requires committed sources and clean worktrees; --allow-dirty makes a working build")
    inputs = []
    for cwd, prefix in [(ROOT, "")]:
        paths = git("ls-files", "--cached", "--others", "--exclude-standard", "-z", cwd=cwd).decode().split("\0")
        for name in sorted(set(filter(None, paths))):
            path = cwd / name
            if not path.is_file() or path.is_symlink():
                continue
            inputs.append({"path": prefix + name, "sha256": hashlib.sha256(path.read_bytes()).hexdigest()})
        label = "superproject" if cwd == ROOT else "fork"
        (output / f"{label}.patch").write_bytes(git("diff", "HEAD", "--binary", cwd=cwd))
        (output / f"{label}-status.txt").write_bytes(git("status", "--short", cwd=cwd))
    tree = hashlib.sha256(json.dumps(inputs, sort_keys=True).encode()).hexdigest()
    version = json.loads((ROOT / "package.json").read_text())["version"] + f"-dev.{commit[:12]}"
    if dirty:
        version += f".dirty.{tree[:12]}"
    tag = f"positronic:dev-{commit[:12]}" + (f"-dirty-{tree[:12]}" if dirty else "")
    arguments = {"POSITRONIC_COMMIT": commit, "POSITRONIC_FORK": actual, "POSITRONIC_VERSION": version, "POSITRONIC_SOURCE_TREE": tree, "POSITRONIC_UPSTREAM": origin["upstreamBase"], "POSITRONIC_PATCH_CATALOG": delta}
    command = ["docker", "buildx", "build", "--platform", "linux/amd64", "--load", "--progress", "plain", "-f", "positronic/Dockerfile", "-t", tag]
    for key, value in arguments.items():
        command += ["--build-arg", f"{key}={value}"]
    command += ["."]
    record = {"commit": commit, "sourceLayout": "monorepo", "archivedFork": actual, "upstream": origin, "patchCatalogSha256": delta, "patches": catalog["patches"], "dirty": dirty, "sourceTree": tree, "tag": tag, "arguments": arguments, "command": command, "inputs": inputs,
              "bun": "1.3.14", "platform": "linux/amd64", "debianSnapshot": (ROOT / "positronic/build/debian-snapshot.txt").read_text().strip(),
              "dockerCliSource": (ROOT / "positronic/Dockerfile").read_text().splitlines()[0].split()[1],
              "dockerTools": {
                  "builder": "docker.io/library/golang:1.27.4-bookworm@sha256:fb7cceb528b47141eccd9b60bf3cbd27d5ef5f8cf5b7d338bec866da495b50dc",
                  "buildx": {"version": "0.39.0", "commit": "360040a78d6113dc84e5d4dcdf0f438e1be7a41f", "goArchive": "v0.3.3", "xNet": "v0.62.0"},
                  "compose": {"version": "5.7.1", "commit": "fb1fd129f86828359335477f82821525201d4a8c", "xNet": "v0.62.0"},
              },
              "buildBase": "oven/bun:1.3.14-debian@sha256:431b37ce1acfed987e4f5b6c86a9f210ff63285a912fc5f21e18aeac0cb067ef",
              "runtimeBase": "oven/bun:1.3.14-slim@sha256:621f249399228db47cf34611ee662585e77e015250ed29d5d0932b2d3282f0b0"}
    (output / "build-record.json").write_text(json.dumps(record, indent=2) + "\n")
    if args.host_executor:
        executor = args.host_executor.resolve(strict=True)
        if not executor.is_file():
            raise SystemExit("Host executor must be a regular file")
        shutil.copyfile(executor, output / "executor")
        (output / "executor").chmod(0o700)
        record["hostExecutor"] = {
            "digest": "sha256:" + hashlib.sha256((output / "executor").read_bytes()).hexdigest(),
            "version": version,
        }
        (output / "build-record.json").write_text(json.dumps(record, indent=2) + "\n")
    print(f"Building {tag}; evidence: {output}", flush=True)
    with (output / "build.log").open("w") as log:
        result = subprocess.run(command, cwd=ROOT, stdout=log, stderr=subprocess.STDOUT)
    if result.returncode:
        print((output / "build.log").read_text()[-12000:])
        raise SystemExit(result.returncode)
    if not dirty:
        if git("rev-parse", "HEAD").decode().strip() != commit or git("status", "--porcelain=v1").strip():
            raise SystemExit("Sources changed during build; candidate evidence is not accepted")
        if any(hashlib.sha256((ROOT / item["path"]).read_bytes()).hexdigest() != item["sha256"] for item in inputs):
            raise SystemExit("Source content changed during build; candidate evidence is not accepted")
    inspect = subprocess.check_output(["docker", "image", "inspect", tag])
    (output / "image-inspect.json").write_bytes(inspect)
    record["imageId"] = json.loads(inspect)[0]["Id"]
    (output / "build-record.json").write_text(json.dumps(record, indent=2) + "\n")
    write_release(output, record)
    print(f"Built {tag}: {record['imageId']}")


if __name__ == "__main__":
    main()
