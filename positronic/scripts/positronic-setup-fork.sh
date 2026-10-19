#!/usr/bin/env bash
set -euo pipefail
repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$repo"
bun install --frozen-lockfile --ignore-scripts
git config core.hooksPath .githooks
python3 positronic/scripts/positronic-fork.py verify
