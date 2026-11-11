#!/usr/bin/env bash
# Run the integrated P6 fixture once per controller failpoint boundary.
# Every boundary stops the independent controller inside the real cut cycle and
# proves the durable state stays consultable, the barrier stays closed and no
# host effect is applied twice.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BOUNDARIES=(
  before-preflight
  after-preflight
  before-transition-admitted
  after-transition-admitted
  before-transition-releasing
  after-transition-releasing
  before-transition-drained
  after-transition-drained
  before-intent-switch
  after-intent-switch
  after-transition-switching
  before-transition-verifying
  before-transition-finalizing-success
  before-intent-restore
  after-intent-restore
  after-transition-rolling-back
  before-transition-finalizing-rollback
  before-finalize
  before-transition-succeeded
  before-transition-rolled-back
  before-transition-cancelled
)

if (($#)); then
  for requested in "$@"; do
    if [[ ! " ${BOUNDARIES[*]} " == *" ${requested} "* ]]; then
      echo "unknown boundary: ${requested}" >&2
      exit 2
    fi
  done
  BOUNDARIES=("$@")
fi

failed=()
for boundary in "${BOUNDARIES[@]}"; do
  echo "== failpoint ${boundary}"
  if ! (cd "${ROOT}/packages/opencode" && \
    POSITRONIC_TEST_DOCKER_BARRIER=1 \
    POSITRONIC_TEST_SYSTEMD_FIXTURE=1 \
    POSITRONIC_TEST_P6_FAILPOINT="${boundary}" \
    bun test test/host-deployment-session-rollback.test.ts); then
    failed+=("${boundary}")
  fi
done

if ((${#failed[@]})); then
  echo "failed boundaries: ${failed[*]}"
  exit 1
fi
echo "all ${#BOUNDARIES[@]} boundaries passed"
