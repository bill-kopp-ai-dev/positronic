#!/usr/bin/env bash
set -euo pipefail

repo="${POSITRONIC_REPO:-$HOME/Projects/alternative-positronic}"
export POSITRONIC_HOME="${POSITRONIC_HOME:-$HOME/.positronic}"
if [[ "$POSITRONIC_HOME" != /* ]]; then
  printf '%s\n' 'POSITRONIC_HOME deve ser um caminho absoluto.' >&2
  exit 1
fi
runtime="$POSITRONIC_HOME/runtime"

# Keep the operator's desktop configuration available to external programs
# such as $EDITOR. The Positronic process remains isolated below, while the
# TUI can selectively restore these values for the editor child process.
export POSITRONIC_EDITOR_XDG_DATA_HOME="${POSITRONIC_EDITOR_XDG_DATA_HOME:-${XDG_DATA_HOME:-$HOME/.local/share}}"
export POSITRONIC_EDITOR_XDG_CONFIG_HOME="${POSITRONIC_EDITOR_XDG_CONFIG_HOME:-${XDG_CONFIG_HOME:-$HOME/.config}}"
export POSITRONIC_EDITOR_XDG_STATE_HOME="${POSITRONIC_EDITOR_XDG_STATE_HOME:-${XDG_STATE_HOME:-$HOME/.local/state}}"
export POSITRONIC_EDITOR_XDG_CACHE_HOME="${POSITRONIC_EDITOR_XDG_CACHE_HOME:-${XDG_CACHE_HOME:-$HOME/.cache}}"

if [[ -d "$HOME/.bun/bin" ]]; then
  export PATH="$HOME/.bun/bin:$PATH"
fi

# O runtime acrescenta /Projects; o override e o diretorio pai.
export POSITRONIC_PROJECTS="${POSITRONIC_PROJECTS:-$HOME}"
export XDG_DATA_HOME="$runtime/data"
export XDG_CONFIG_HOME="$runtime/config"
export XDG_STATE_HOME="$runtime/state"
export XDG_CACHE_HOME="$runtime/cache"
export TMPDIR="$runtime/tmp"
export EXPERIMENTAL_POSITRONIC=true
export OPENCODE_CONFIG="$repo/positronic/opencode.example.jsonc"
# Slash-command skills use this exact executable path for local capability
# adapters. A packaged install can leave it unset and resolve `positronic` or
# `opencode` from PATH instead.
export POSITRONIC_CLI="${POSITRONIC_CLI:-$repo/positronic/scripts/positronic-dev.sh}"

umask 077
mkdir -p "$POSITRONIC_HOME/identity" "$POSITRONIC_HOME/journals/global" "$POSITRONIC_HOME/global-skills" \
  "$XDG_DATA_HOME" "$XDG_CONFIG_HOME" "$XDG_STATE_HOME" "$XDG_CACHE_HOME" "$TMPDIR"

# Journal and Memory authorize against persisted Positronic policy, rather
# than opencode.jsonc. Apply the same initial profile used by new projects
# to the global scope. Preserve every existing operator policy, including
# dangling symlinks; noclobber also prevents replacing a concurrent creation.
if [[ ! -e "$POSITRONIC_HOME/policy.json" && ! -L "$POSITRONIC_HOME/policy.json" ]]; then
  (
    set -o noclobber
    cat "$repo/positronic/share/templates/project/policy.json" > "$POSITRONIC_HOME/policy.json"
  )
fi

# F3.1.scaffold — seed approved global skills from the versioned
# templates into $POSITRONIC_HOME. This is a minimal installer used
# during development: each skill ships as a directory
# `share/templates/global-skills/<name>/SKILL.md` and we mirror it
# into `$POSITRONIC_HOME/global-skills/<name>/SKILL.md` if missing.
# Existing user-edited SKILL.md files are never overwritten.
seed_global_skills() {
  local src_root="$repo/positronic/share/templates/global-skills"
  local dst_root="$POSITRONIC_HOME/global-skills"
  [[ -d "$src_root" ]] || return 0
  local name
  for name in "$src_root"/*; do
    [[ -d "$name" ]] || continue
    local skill_name
    skill_name="$(basename "$name")"
    local src_skill="$name/SKILL.md"
    local dst_dir="$dst_root/$skill_name"
    local dst_skill="$dst_dir/SKILL.md"
    [[ -f "$src_skill" ]] || continue
    mkdir -p "$dst_dir"
    chmod 700 "$dst_dir"
    if [[ ! -e "$dst_skill" ]]; then
      install -m 600 "$src_skill" "$dst_skill"
    fi
  done
}
seed_global_skills

# Sem argumentos, nao abrir o checkout do runtime como projeto de trabalho.
if [[ $# -eq 0 ]]; then
  set -- "$HOME"
fi
exec bun run --cwd "$repo/source/opencode/packages/opencode" src/index.ts "$@"
