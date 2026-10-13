#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
smoke_root="$(mktemp -d /tmp/positronic-memory-skill-seed.XXXXXX)"
trap 'rm -rf "$smoke_root"' EXIT

mkdir -p "$smoke_root/bin" "$smoke_root/operator"
printf '#!/bin/sh\nexit 0\n' > "$smoke_root/bin/bun"
chmod 700 "$smoke_root/bin/bun"

installed="$smoke_root/positronic/global-skills/memory-navigation-workflow/SKILL.md"
template="$repo_root/positronic/share/templates/global-skills/memory-navigation-workflow/SKILL.md"
run_seed() {
  env HOME="$smoke_root/operator" POSITRONIC_HOME="$smoke_root/positronic" \
    POSITRONIC_REPO="$repo_root" PATH="$smoke_root/bin:$PATH" \
    "$repo_root/positronic/scripts/positronic-dev.sh" --help
}

run_seed
cmp "$template" "$installed"
test "$(stat -c %a "$(dirname "$installed")")" = 700
test "$(stat -c %a "$installed")" = 600

printf '%s\n' 'custom operator skill' > "$installed"
run_seed
test "$(cat "$installed")" = 'custom operator skill'

printf '%s\n' 'memory-navigation-workflow seed and preservation passed'
