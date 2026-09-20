#!/usr/bin/env bash
# check-fork.sh — Diff stats entre nosso fork e upstream
#
# Mostra quantos commits próprios temos, quais arquivos foram modificados,
# e se nosso branch está atrasado em relação ao upstream.
#
# Uso:
#   ./scripts/positronic-check-fork.sh
#   ./scripts/positronic-check-fork.sh --json   # output em JSON para tooling

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
FORK_DIR="$REPO_ROOT/source/opencode"

UPSTREAM_BRANCH="${UPSTREAM_BRANCH:-dev}"
POSITRONIC_DEV_BRANCH="positronic/dev"

JSON=0
for arg in "$@"; do
  case "$arg" in
    --json) JSON=1 ;;
    -h|--help)
      echo "Usage: $0 [--json]"
      exit 0
      ;;
    *)
      echo "Unknown arg: $arg"
      exit 2
      ;;
  esac
done

cd "$FORK_DIR"

# Validação
if ! git remote get-url upstream >/dev/null 2>&1; then
  echo "ERROR: 'upstream' remote not configured. Run ./scripts/positronic-setup-fork.sh first."
  exit 1
fi

if ! git show-ref --verify --quiet "refs/heads/$POSITRONIC_DEV_BRANCH"; then
  echo "ERROR: branch '$POSITRONIC_DEV_BRANCH' does not exist. Run ./scripts/positronic-setup-fork.sh."
  exit 1
fi

# Fetch latest (silencioso)
git fetch --quiet upstream "$UPSTREAM_BRANCH" || true

# Calcula métricas
UPSTREAM_COMMIT="$(git rev-parse "upstream/$UPSTREAM_BRANCH")"
POSITRONIC_COMMIT="$(git rev-parse "$POSITRONIC_DEV_BRANCH")"

AHEAD_LOCAL="$(git rev-list --count "upstream/$UPSTREAM_BRANCH..$POSITRONIC_DEV_BRANCH")"
BEHIND_UPSTREAM="$(git rev-list --count "$POSITRONIC_DEV_BRANCH..upstream/$UPSTREAM_BRANCH")"

# Stats de diff
DIFFSTAT="$(git diff --stat "upstream/$UPSTREAM_BRANCH..$POSITRONIC_DEV_BRANCH" || true)"

# Arquivos modificados
FILES_CHANGED="$(git diff --name-only "upstream/$UPSTREAM_BRANCH..$POSITRONIC_DEV_BRANCH" | wc -l | tr -d ' ')"

# Top changed files (by line count)
TOP_FILES="$(git diff --numstat "upstream/$UPSTREAM_BRANCH..$POSITRONIC_DEV_BRANCH" 2>/dev/null | sort -rn | head -10 || true)"

# Output
if [[ $JSON -eq 1 ]]; then
  cat <<EOF
{
  "upstream_branch": "upstream/$UPSTREAM_BRANCH",
  "positronic_branch": "$POSITRONIC_DEV_BRANCH",
  "upstream_commit": "$UPSTREAM_COMMIT",
  "positronic_commit": "$POSITRONIC_COMMIT",
  "ahead_local": $AHEAD_LOCAL,
  "behind_upstream": $BEHIND_UPSTREAM,
  "files_changed": $FILES_CHANGED
}
EOF
  exit 0
fi

echo "==> alternative-positronic: fork status"
echo ""
echo "Upstream branch:     upstream/$UPSTREAM_BRANCH ($UPSTREAM_COMMIT)"
echo "Positronic branch:   $POSITRONIC_DEV_BRANCH ($POSITRONIC_COMMIT)"
echo ""
echo "Local-only commits (vs upstream): $AHEAD_LOCAL"
echo "Upstream ahead (sync needed):     $BEHIND_UPSTREAM"
echo "Files changed locally:            $FILES_CHANGED"
echo ""

if [[ "$AHEAD_LOCAL" -gt 0 ]]; then
  echo "==> Local commits:"
  git log --oneline "upstream/$UPSTREAM_BRANCH..$POSITRONIC_DEV_BRANCH" | head -20
  echo ""
fi

if [[ "$BEHIND_UPSTREAM" -gt 0 ]]; then
  echo "==> Upstream commits not yet picked:"
  git log --oneline "$POSITRONIC_DEV_BRANCH..upstream/$UPSTREAM_BRANCH" | head -10
  echo ""
  echo "Run './scripts/positronic-sync-upstream.sh' to rebase."
  echo ""
fi

if [[ "$AHEAD_LOCAL" -gt 0 ]]; then
  echo "==> Top changed files (by lines):"
  echo "$TOP_FILES"
  echo ""
  echo "==> Diff stat:"
  echo "$DIFFSTAT" | head -30
fi
