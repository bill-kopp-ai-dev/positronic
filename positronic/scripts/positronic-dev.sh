#!/usr/bin/env bash
set -euo pipefail

repo="${POSITRONIC_REPO:-$HOME/Projects/alternative-positronic}"
export POSITRONIC_HOME="${POSITRONIC_HOME:-$HOME/.positronic}"
if [[ "$POSITRONIC_HOME" != /* ]]; then
  printf '%s\n' 'POSITRONIC_HOME deve ser um caminho absoluto.' >&2
  exit 1
fi
runtime="$POSITRONIC_HOME/runtime"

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

umask 077
mkdir -p "$POSITRONIC_HOME/identity" "$POSITRONIC_HOME/journals/global" "$POSITRONIC_HOME/global-skills" \
  "$XDG_DATA_HOME" "$XDG_CONFIG_HOME" "$XDG_STATE_HOME" "$XDG_CACHE_HOME" "$TMPDIR"

# Sem argumentos, nao abrir o checkout do runtime como projeto de trabalho.
if [[ $# -eq 0 ]]; then
  set -- "$HOME"
fi
exec bun run --cwd "$repo/source/opencode/packages/opencode" src/index.ts "$@"
