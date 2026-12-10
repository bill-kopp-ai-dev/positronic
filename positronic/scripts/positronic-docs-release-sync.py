#!/usr/bin/env python3
"""Keep the published release identity identical in the public READMEs and the installation guide.

The installation guide is the source of truth: the tag and commit it names and its
release-assets table define the published release. Every public README must document
that same release and nothing else, so a release bump cannot leave one language behind.

Run from anywhere:

    python3 positronic/scripts/positronic-docs-release-sync.py
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
GUIDE = ROOT / "docs/getting-started/installation.md"
READMES = ("README.md", "README.br.md", "README.es.md")
CATALOG = ROOT / "positronic/upstream/patches.json"

TAG = re.compile(r"releases/(?:tag|download)/v(\d+\.\d+\.\d+)")
COMMIT = re.compile(r"points at commit\s+`([0-9a-f]{40})`")
SHA40 = re.compile(r"(?<![0-9a-fA-F])[0-9a-fA-F]{40}(?![0-9a-fA-F])")
SHA256 = re.compile(r"(?<![0-9a-fA-F])[0-9a-fA-F]{64}(?![0-9a-fA-F])")
ASSET_ROW = re.compile(r"^\|\s*`([^`]+)`\s*\|\s*`([0-9a-fA-F]{64})`\s*\|$")


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def release_assets(guide: str) -> dict[str, str]:
    assets: dict[str, str] = {}
    for line in guide.splitlines():
        row = ASSET_ROW.match(line.strip())
        if row:
            assets[row.group(1)] = row.group(2).lower()
    return assets


def check(path: Path, version: str, commit: str, base: str, assets: dict[str, str]) -> list[str]:
    text = read(path)
    errors: list[str] = []

    tags = set(TAG.findall(text))
    if tags != {version}:
        errors.append(f"release tag references {sorted(tags) or ['none']}, expected only v{version}")

    commits = {sha.lower() for sha in SHA40.findall(text)}
    if commit not in commits:
        errors.append(f"release commit {commit} is not documented")
    for sha in sorted(commits - {commit, base}):
        errors.append(f"unknown 40-character SHA {sha}; only the release commit and the pinned upstream base are allowed")

    digests = {digest.lower() for digest in SHA256.findall(text)}
    for digest in sorted(digests - set(assets.values())):
        errors.append(f"unknown SHA-256 {digest}")
    required = {name for name in assets if name in {"install", "install.ps1"} or name.startswith(f"positronic-{version}-")}
    for name in sorted(required):
        if assets[name] not in digests:
            errors.append(f"digest of {name} ({assets[name]}) is not documented")

    return errors


def main() -> int:
    guide = read(GUIDE)
    versions = set(TAG.findall(guide))
    if len(versions) != 1:
        print(f"expected exactly one release tag in {GUIDE}, found {sorted(versions) or ['none']}", file=sys.stderr)
        return 1
    version = versions.pop()

    commit_match = COMMIT.search(guide)
    if not commit_match:
        print(f"could not find the release commit in {GUIDE}", file=sys.stderr)
        return 1
    commit = commit_match.group(1).lower()

    assets = release_assets(guide)
    if not assets:
        print(f"could not find the release assets table in {GUIDE}", file=sys.stderr)
        return 1

    base = json.loads(read(CATALOG))["upstreamBase"].lower()

    failures = {name: check(ROOT / name, version, commit, base, assets) for name in READMES}
    failed = {name: errors for name, errors in failures.items() if errors}
    if failed:
        for name, errors in failed.items():
            for error in errors:
                print(f"{name}: {error}", file=sys.stderr)
        return 1

    print(f"release {version} at {commit[:10]} is identical in {len(READMES)} READMEs and the installation guide")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
