#!/usr/bin/env bash
# cherry-pick.sh — Cherry-pick de commit específico do upstream para o nosso fork
# Roda check após o pick para detectar conflitos rapidamente.
#
# Uso:
#   ./scripts/positronic-cherry-pick.sh <commit-sha>
#   ./scripts/positronic-cherry-pick.sh --dry-run <commit-sha>
#
# Pré-requisito: branch positronic/dev checked out e working tree clean.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
FORK_DIR="$REPO_ROOT/source/opencode"

UPSTREAM_BRANCH="${UPSTREAM_BRANCH:-dev}"
POSITRONIC_DEV_BRANCH="positronic/dev"

DRY_RUN=0
COMMIT=""

for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    -h|--help)
      echo "Usage: $0 [--dry-run] <commit-sha>"
      exit 0
      ;;
    *)
      COMMIT="$arg"
      ;;
  esac
done

if [[ -z "$COMMIT" ]]; then
  echo "ERROR: missing <commit-sha>"
  echo "Usage: $0 [--dry-run] <commit-sha>"
  exit 2
fi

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

# Fetch latest
echo "==> Fetching upstream/$UPSTREAM_BRANCH"
git fetch --quiet upstream "$UPSTREAM_BRANCH"

# Verify commit exists in upstream
echo "==> Verifying commit $COMMIT exists in upstream"
if ! git log --oneline "upstream/$UPSTREAM_BRANCH" | grep -q "^$COMMIT"; then
  echo ""
  echo "ERROR: commit $COMMIT not found in upstream/$UPSTREAM_BRANCH."
  echo "Try fetching the specific ref:"
  echo "  git fetch upstream <commit>"
  exit 1
fi

# Show commit being picked
echo ""
echo "==> Commit to cherry-pick:"
git --no-pager log --oneline -1 "$COMMIT"
git --no-pager show --stat "$COMMIT" | head -20
echo ""

# Confirm working tree clean
if ! git diff --quiet HEAD; then
  echo "ERROR: working tree has uncommitted changes. Commit or stash first."
  exit 1
fi

# Checkout positronic/dev
echo "==> Checking out $POSITRONIC_DEV_BRANCH"
git checkout "$POSITRONIC_DEV_BRANCH"

if [[ $DRY_RUN -eq 1 ]]; then
  echo "    [dry-run] would cherry-pick $COMMIT"
  echo "    [dry-run] would run: bun run check"
  exit 0
fi

# Cherry-pick
echo "==> Cherry-picking $COMMIT"
if ! git cherry-pick "$COMMIT"; then
  echo ""
  echo "ERROR: cherry-pick failed. Resolve conflicts manually."
  echo "  cd $FORK_DIR"
  echo "  git status           # ver conflitos"
  echo "  # resolve..."
  echo "  git cherry-pick --continue"
  echo ""
  echo "Or abort:"
  echo "  git cherry-pick --abort"
  exit 1
fi

# Check
echo ""
echo "==> Running bun run check after cherry-pick"
if ! bun run check; then
  echo ""
  echo "ERROR: bun run check failed after cherry-pick."
  echo "  Common fixes:"
  echo "  - The commit depended on another commit not yet picked"
  echo "  - Pick parent commit first, or pick the whole branch"
  echo "  - Or revert: git reset --hard HEAD~1"
  exit 1
fi

echo ""
echo "==> Cherry-pick complete"
echo ""
git --no-pager log --oneline -3
