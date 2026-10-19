#!/usr/bin/env python3
"""Build the local OCI candidate and keep its provenance outside the context."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]
FORK = ROOT / "source/opencode"


def git(*args, cwd=ROOT):
    return subprocess.check_output(["git", *args], cwd=cwd)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--allow-dirty", action="store_true", help="working build only; records patches and untracked hashes")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    output = args.output or Path(tempfile.mkdtemp(prefix="positronic-oci-"))
    output = output.resolve()
    if output.is_relative_to(ROOT):
        raise SystemExit("Build evidence must be outside the build context")
    output.mkdir(parents=True, exist_ok=True)
    expected = git("ls-tree", "HEAD", "source/opencode").decode().split()[2]
    if not (FORK / ".git").exists():
        subprocess.run(["git", "submodule", "update", "--init", "source/opencode"], cwd=ROOT, check=True)
    actual = git("rev-parse", "HEAD", cwd=FORK).decode().strip()
    if actual != expected:
        raise SystemExit("Fork HEAD differs from superproject gitlink")
    origin = json.loads((ROOT / "positronic/build/origin.json").read_text())
    subprocess.run(["git", "merge-base", "--is-ancestor", origin["upstreamBase"], actual], cwd=FORK, check=True)
    delta = hashlib.sha256(git("diff", "--binary", origin["upstreamBase"], actual, cwd=FORK)).hexdigest()
    commit = git("rev-parse", "HEAD").decode().strip()
    root_status = git("status", "--porcelain=v1").decode()
    fork_status = git("status", "--porcelain=v1", cwd=FORK).decode()
    dirty = bool(root_status or fork_status)
    if dirty and not args.allow_dirty:
        raise SystemExit("Candidate acceptance requires committed sources and clean worktrees; --allow-dirty makes a working build")
    inputs = []
    for cwd, prefix in [(ROOT, ""), (FORK, "source/opencode/")]:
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
    arguments = {"POSITRONIC_COMMIT": commit, "POSITRONIC_FORK": actual, "POSITRONIC_VERSION": version, "POSITRONIC_SOURCE_TREE": tree, "POSITRONIC_UPSTREAM": origin["upstreamBase"]}
    command = ["docker", "buildx", "build", "--platform", "linux/amd64", "--load", "--progress", "plain", "-f", "positronic/Dockerfile", "-t", tag]
    for key, value in arguments.items():
        command += ["--build-arg", f"{key}={value}"]
    command += ["."]
    record = {"commit": commit, "fork": actual, "upstream": origin, "upstreamDeltaSha256": delta, "dirty": dirty, "sourceTree": tree, "tag": tag, "arguments": arguments, "command": command, "inputs": inputs,
              "bun": "1.3.14", "platform": "linux/amd64", "debianSnapshot": "20261018T000000Z",
              "buildBase": "oven/bun:1.3.14-debian@sha256:431b37ce1acfed987e4f5b6c86a9f210ff63285a912fc5f21e18aeac0cb067ef",
              "runtimeBase": "oven/bun:1.3.14-slim@sha256:621f249399228db47cf34611ee662585e77e015250ed29d5d0932b2d3282f0b0"}
    (output / "build-record.json").write_text(json.dumps(record, indent=2) + "\n")
    print(f"Building {tag}; evidence: {output}", flush=True)
    with (output / "build.log").open("w") as log:
        result = subprocess.run(command, cwd=ROOT, stdout=log, stderr=subprocess.STDOUT)
    if result.returncode:
        print((output / "build.log").read_text()[-12000:])
        raise SystemExit(result.returncode)
    inspect = subprocess.check_output(["docker", "image", "inspect", tag])
    (output / "image-inspect.json").write_bytes(inspect)
    record["imageId"] = json.loads(inspect)[0]["Id"]
    (output / "build-record.json").write_text(json.dumps(record, indent=2) + "\n")
    print(f"Built {tag}: {record['imageId']}")


if __name__ == "__main__":
    main()
