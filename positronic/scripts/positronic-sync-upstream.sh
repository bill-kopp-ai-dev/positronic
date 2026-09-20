#!/usr/bin/env bash
# sync-upstream.sh — Rebase positronic/dev em upstream/dev sob demanda
# Não roda automaticamente. Use quando quiser sincronizar.
#
# Uso:
#   ./scripts/positronic-sync-upstream.sh              # rebase + check
#   ./scripts/positronic-sync-upstream.sh --dry-run    # simula sem aplicar
#   ./scripts/positronic-sync-upstream.sh --check-only # só roda bun run check, sem rebase
#
# Convenção: positronic/dev recebe rebase, positronic/main só avança via fast-forward
# após check verde.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
FORK_DIR="$REPO_ROOT/source/opencode"

UPSTREAM_BRANCH="${UPSTREAM_BRANCH:-dev}"
POSITRONIC_DEV_BRANCH="positronic/dev"
POSITRONIC_MAIN_BRANCH="positronic/main"

DRY_RUN=0
CHECK_ONLY=0

for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    --check-only) CHECK_ONLY=1 ;;
    -h|--help)
      echo "Usage: $0 [--dry-run] [--check-only]"
      exit 0
      ;;
    *)
      echo "Unknown arg: $arg"
      exit 2
      ;;
  esac
done

cd "$FORK_DIR"

# Validação inicial
if ! git remote get-url upstream >/dev/null 2>&1; then
  echo "ERROR: 'upstream' remote not configured. Run ./scripts/positronic-setup-fork.sh first."
  exit 1
fi

if ! git show-ref --verify --quiet "refs/heads/$POSITRONIC_DEV_BRANCH"; then
  echo "ERROR: branch '$POSITRONIC_DEV_BRANCH' does not exist. Run ./scripts/positronic-setup-fork.sh."
  exit 1
fi

# Função helper
run_check() {
  echo "==> Running: bun run check"
  if [[ $DRY_RUN -eq 1 ]]; then
    echo "    [dry-run] would run: bun run check"
    return 0
  fi
  bun run check
}

echo "==> alternative-positronic: sync-upstream"
echo "    fork dir: $FORK_DIR"
echo "    upstream: upstream/$UPSTREAM_BRANCH"
echo "    branch:   $POSITRONIC_DEV_BRANCH"
echo ""

if [[ $CHECK_ONLY -eq 1 ]]; then
  run_check
  exit $?
fi

# 1. Fetch upstream
echo "==> Fetching upstream/$UPSTREAM_BRANCH"
git fetch --quiet upstream "$UPSTREAM_BRANCH"

# 2. Status antes do rebase
echo ""
echo "==> Current state:"
git log --oneline -3
echo ""
echo "==> Upstream state:"
git log --oneline "upstream/$UPSTREAM_BRANCH" -3
echo ""

# 3. Calcula se há novidades upstream
UPSTREAM_COUNT="$(git rev-list --count "$POSITRONIC_DEV_BRANCH..upstream/$UPSTREAM_BRANCH")"
LOCAL_COUNT="$(git rev-list --count "upstream/$UPSTREAM_BRANCH..$POSITRONIC_DEV_BRANCH")"

echo "==> Commits ahead/upstream: $UPSTREAM_COUNT"
echo "==> Commits ahead/local:    $LOCAL_COUNT"

if [[ "$UPSTREAM_COUNT" -eq 0 ]]; then
  echo "==> No upstream changes to sync. Done."
  exit 0
fi

if [[ $DRY_RUN -eq 1 ]]; then
  echo ""
  echo "    [dry-run] would checkout $POSITRONIC_DEV_BRANCH"
  echo "    [dry-run] would rebase onto upstream/$UPSTREAM_BRANCH"
  echo "    [dry-run] would run: bun run check"
  echo "    [dry-run] would fast-forward $POSITRONIC_MAIN_BRANCH if check passed"
  exit 0
fi

# 4. Confirma working tree clean
if ! git diff --quiet HEAD; then
  echo "ERROR: working tree has uncommitted changes. Commit or stash first."
  exit 1
fi

# 5. Checkout positronic/dev
echo "==> Checking out $POSITRONIC_DEV_BRANCH"
git checkout "$POSITRONIC_DEV_BRANCH"

# 6. Rebase
echo "==> Rebasing onto upstream/$UPSTREAM_BRANCH"
if ! git rebase "upstream/$UPSTREAM_BRANCH"; then
  echo ""
  echo "ERROR: rebase failed. Resolve conflicts manually."
  echo "  cd $FORK_DIR"
  echo "  git status           # ver conflitos"
  echo "  # resolve..."
  echo "  git rebase --continue"
  echo ""
  echo "Or abort:"
  echo "  git rebase --abort"
  exit 1
fi

# 7. Check
echo ""
echo "==> Running bun run check after rebase"
if ! bun run check; then
  echo ""
  echo "ERROR: bun run check failed after rebase."
  echo "  Common fixes:"
  echo "  - Re-apply patches in source/opencode/patches/"
  echo "  - Update ADRs that diverge from upstream"
  echo "  - Revert specific commits: git reset HEAD~N"
  exit 1
fi

# 8. Fast-forward positronic/main
echo ""
echo "==> Fast-forwarding $POSITRONIC_MAIN_BRANCH"
git checkout "$POSITRONIC_MAIN_BRANCH"
git merge --ff-only "$POSITRONIC_DEV_BRANCH"
git checkout "$POSITRONIC_DEV_BRANCH"

# 9. Sumário
echo ""
echo "==> Sync complete"
echo ""
echo "Current state:"
git log --oneline -5
echo ""
echo "Local-only commits (vs upstream):"
git log --oneline "upstream/$UPSTREAM_BRANCH..$POSITRONIC_DEV_BRANCH"
