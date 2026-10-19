#!/usr/bin/env bash
set -euo pipefail
repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
[[ "${1:-}" != --json ]] || shift
exec python3 "$repo/positronic/scripts/positronic-fork.py" status "$@"
