#!/usr/bin/env bash
# setup-fork.sh — Bootstrap local-only do fork alternative-positronic
# Idempotente: pode rodar múltiplas vezes.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
FORK_DIR="$REPO_ROOT/source/opencode"

UPSTREAM_REMOTE="${UPSTREAM_REMOTE:-https://github.com/anomalyco/opencode.git}"
UPSTREAM_BRANCH="${UPSTREAM_BRANCH:-dev}"

echo "==> alternative-positronic: setup-fork"
echo "    repo root: $REPO_ROOT"
echo "    fork dir:  $FORK_DIR"
echo "    upstream:  $UPSTREAM_REMOTE ($UPSTREAM_BRANCH)"

# 1. Fork dir exists?
if [[ ! -d "$FORK_DIR" ]]; then
  echo "ERROR: $FORK_DIR does not exist."
  echo "       Clone upstream first:"
  echo "         git clone $UPSTREAM_REMOTE $FORK_DIR"
  exit 1
fi

cd "$FORK_DIR"

# 2. Configurar remote upstream (se ainda não existir)
if ! git remote get-url upstream >/dev/null 2>&1; then
  echo "==> Adding remote 'upstream' -> $UPSTREAM_REMOTE"
  # Se 'origin' aponta para upstream, renomeia; senão, adiciona como 'upstream'
  if git remote get-url origin >/dev/null 2>&1; then
    ORIGIN_URL="$(git remote get-url origin)"
    if [[ "$ORIGIN_URL" == *"$UPSTREAM_REMOTE"* ]] || [[ "$ORIGIN_URL" == "anomalyco/opencode"* ]]; then
      echo "==> Renaming origin -> upstream"
      git remote rename origin upstream
    else
      echo "==> Adding upstream as new remote (origin preserved)"
      git remote add upstream "$UPSTREAM_REMOTE"
    fi
  else
    echo "==> Adding upstream as new remote"
    git remote add upstream "$UPSTREAM_REMOTE"
  fi
else
  echo "==> Remote 'upstream' already configured"
fi

# 3. Fetch upstream
echo "==> Fetching upstream/$UPSTREAM_BRANCH"
git fetch --quiet upstream "$UPSTREAM_BRANCH" || {
  echo "ERROR: failed to fetch upstream/$UPSTREAM_BRANCH"
  exit 1
}

# 4. Criar branches positronic/dev e positronic/main se não existirem
ensure_branch() {
  local branch="$1"
  if git show-ref --verify --quiet "refs/heads/$branch"; then
    echo "==> Branch $branch already exists"
  else
    echo "==> Creating branch $branch from upstream/$UPSTREAM_BRANCH"
    git branch "$branch" "upstream/$UPSTREAM_BRANCH"
  fi
}

ensure_branch "positronic/dev"
ensure_branch "positronic/main"

# 5. Confirma positronic/main também aponta para upstream (sincronizado no início)
if ! git show-ref --verify --quiet "refs/heads/positronic/main"; then
  echo "==> Initializing positronic/main at upstream/$UPSTREAM_BRANCH"
  git branch "positronic/main" "upstream/$UPSTREAM_BRANCH"
fi

# 6. Resumo
echo ""
echo "==> Setup complete"
echo ""
echo "Current branches:"
git branch -vv | head -10
echo ""
echo "Next steps:"
echo "  cd $FORK_DIR"
echo "  bun install"
echo "  bun run check"
