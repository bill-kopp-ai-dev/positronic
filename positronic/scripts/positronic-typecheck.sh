#!/usr/bin/env bash
# positronic-typecheck.sh — typecheck focado no escopo Positronic.
#
# Por que existe: o monorepo define "typecheck": "bun turbo
# typecheck" no package.json da raiz, que dispara o turbo em todos os
# workspaces (~40 pacotes, incluindo console/enterprise/app/desktop de 2.4 GB
# de node_modules). Em commits pequenos isso lota o cache, fica lento e
# pode SIGSEGV em workspaces que o commit não toca (ex.: SIGSEGV observado
# em @opencode-ai/console-function no hook pre-push).
#
# Estratégia:
#   - Roda turbo com --filter apenas nos workspaces Positronic + TUI + opencode
#   - Fallback: se turbo não estiver disponível, executa `bun typecheck` em
#     cada pacote individualmente, na mesma ordem de dependência.
#   - Aceita POSITRONIC_TYPECHECK_PACKAGES para ampliar o escopo via env
#     (ex.: incluir novos pacotes @positronic/* ainda não listados).
#
# Uso:
#   ./positronic/scripts/positronic-typecheck.sh
#   POSITRONIC_TYPECHECK_PACKAGES="packages/foo" ./positronic/scripts/positronic-typecheck.sh
#
# Saindo do script, códigos: 0 = ok, 1 = typecheck falhou, 2 = setup errado.

set -euo pipefail

repo_root="$(git rev-parse --show-toplevel 2>/dev/null || true)"
if [[ -z "$repo_root" ]]; then
  echo "positronic-typecheck: not inside a git work tree" >&2
  exit 2
fi

workspace_dir="$repo_root"
if [[ ! -d "$workspace_dir" ]]; then
  echo "positronic-typecheck: workspace missing at $workspace_dir" >&2
  exit 2
fi

# Pacotes canônicos: TUI (entrada da interface), opencode (CLI/server) e os 11
# packages @positronic/*. Quando POSITRONIC_TYPECHECK_PACKAGES estiver setado,
# adicionamos ao filtro (sem remover os canônicos).
default_packages=(
  packages/core
  packages/schema
  packages/plugin
  packages/sdk/js
  packages/client
  packages/server
  packages/opencode-core
  packages/platform
  packages/runtime
  packages/tui
  packages/opencode
  packages/positronic-projects
  packages/positronic-global-agent
  packages/positronic-journal
  packages/positronic-goal
  packages/positronic-schedule
  packages/positronic-heartbeat
  packages/positronic-policy-hierarchy
  packages/positronic-mcp-docker
  packages/positronic-skill-workshop
  packages/positronic-memory-graphify
  packages/positronic-memory-explorer
)

extra_packages=()
if [[ -n "${POSITRONIC_TYPECHECK_PACKAGES:-}" ]]; then
  # shellcheck disable=SC2206  # expansão controlada via IFS
  extra_packages=(${POSITRONIC_TYPECHECK_PACKAGES})
fi

filter_args=()
for pkg in "${default_packages[@]}" "${extra_packages[@]}"; do
  [[ -d "$workspace_dir/$pkg" ]] || continue
  filter_args+=("--filter=./$pkg")
done

if [[ ${#filter_args[@]} -eq 0 ]]; then
  echo "positronic-typecheck: no matching packages found in $workspace_dir" >&2
  exit 2
fi

cd "$workspace_dir"

# Resolve bun: precisa estar no PATH (o instalador em $HOME/.bun/bin).
if ! command -v bun >/dev/null 2>&1; then
  for candidate in "$HOME/.bun/bin/bun" "/usr/local/bin/bun"; do
    if [[ -x "$candidate" ]]; then
      export PATH="$(dirname "$candidate"):$PATH"
      break
    fi
  done
fi
if ! command -v bun >/dev/null 2>&1; then
  echo "positronic-typecheck: bun not found in PATH" >&2
  exit 2
fi

# The OCI launcher/probe/build helpers live outside the fork workspaces.
(cd "$repo_root/positronic/runtime" && bun typecheck)

echo "positronic-typecheck: scoped to ${#filter_args[@]} packages" >&2

# Preferência: turbo com filtro. Se turbo falhar por infra (ex.: SIGSEGV),
# fallback roda tsgo diretamente em cada package.
if bun turbo typecheck --concurrency=2 "${filter_args[@]}" 2>/tmp/positronic-turbo.err; then
  exit 0
else
  turbo_rc=$?
fi

# turbo retorna 137/139 quando uma tarefa filha é morta por sinal; nesse caso
# caímos para o modo direto para evitar repetir o SIGSEGV no próximo push.
if [[ $turbo_rc -ne 137 && $turbo_rc -ne 139 ]]; then
  echo "positronic-typecheck: turbo failed (rc=$turbo_rc); see /tmp/positronic-turbo.err" >&2
  cat /tmp/positronic-turbo.err >&2 || true
  exit 1
fi

echo "positronic-typecheck: turbo aborted with signal; falling back to direct tsgo" >&2
for pkg in "${default_packages[@]}" "${extra_packages[@]}"; do
  if [[ ! -d "$pkg" ]]; then continue; fi
  echo "positronic-typecheck: -> $pkg" >&2
  if ! (cd "$pkg" && bun typecheck); then
    echo "positronic-typecheck: $pkg failed" >&2
    exit 1
  fi
done

exit 0
