# Navigator category move acceptance — 2026-10-17

## Environment and revision

- Operator: approved R14 execution in this conversation.
- Fixture: temporary HOME created and owned by the authenticated HTTP test fixture; no journal data from the real HOME was read or changed.
- Renderer: real OpenTUI `JournalWorkspace`, connected to the test's authenticated TCP server with a bearer token.
- Superproject base HEAD: `18ae17dc7fde01dc960d4c56b312564c7b074ae8`.
- `source/opencode` base HEAD: `1169a01e039ea007a7bd72496f33e3571b21e58c`.
- The smoke used the working-tree changes listed in the test result; these changes were not committed during this run.

## Operator acceptance smoke

The authenticated renderer used the `m` picker, reviewed each effect, entered a reason and the exact `MOVE <Destination> <noteId>` phrase, then sent the move. The same synthetic note was taken through these destination steps:

1. Active → Cold; direct authorized detail read confirmed `lifecycle: cold`.
2. Cold → Archived; detail confirmed `archived: true`.
3. Archived → Active; Restore committed first, the renderer displayed a separate confirmation for the remaining lifecycle step, and detail confirmed `lifecycle: active` afterward.
4. Active → Pending Review; the review event was confirmed in authorized history.
5. Active → Protected; detail rendered both Active and Protected, preserving the overlapping categories.

The first lifecycle response was deliberately lost after the server committed. The TUI consulted the same request handle once; the smoke observed six mutation POSTs, six returned operation IDs and one operation lookup. No mutation was retried. A blocked legacy archive attempt on the protected note sent no POST. Authorized history contained lifecycle, archive, restore, protection and review event kinds. The note content remained unchanged, and policy revocation cleared the note from the TUI at the end of the smoke.

## Adversarial planner and UI coverage

- `transitions.test.ts`: all 40 combinations of lifecycle (active/cold), protection (protected/unprotected), archive state (archived/live) and the five destinations. The archived+protected combinations are synthetic under the current archive rules; they were tested as defensive input states.
- Reviews: absent, pending recall-blocking (`contradiction`), pending nonblocking (`incomplete`), acknowledged and resolved. Pending review is detected from management records even when the summary flag is false; existing review statuses are not changed by planning.
- Rights: partial grants, archive via `effectiveRights.archive`, missing maintenance metadata, explicit flag input and invalid confidence values.
- UI: picker and review snapshots at 60×20, 80×24, 100×24, 120×36 and 140×60; the focused journal UI suite produced 25 snapshots. Full TUI regression produced 93 snapshots.
- Operation limits: eight unresolved moves for eight different notes remained independent; starting a ninth did not reserve a handle. Existing tests cover stale selection, revision and rights changes, CAS conflict, uncertain commit, lost reply, F5 inspection and no automatic repeat.

## Defect found and correction

The authenticated Restore-first smoke found that the newly restored detail was written after the follow-up confirmation signal. The reactive guard compared the new confirmation against the pre-Restore detail and immediately closed the panel. `actions.ts` now stores the authorized reread before publishing the follow-up confirmation. The regression smoke passed with the panel visible and a separate, confirmed lifecycle request.

## Verification results

| Check | Result |
|---|---|
| `bun test --timeout 30000 test/transitions.test.ts` (`packages/positronic-journal`) | 7 passed, 0 failed; 101 expectations |
| `bun run test` (`packages/positronic-journal`) | 153 passed, 0 failed; 666 expectations |
| Focused Navigator TUI suite (six journal test files) | 59 passed, 0 failed; 25 snapshots |
| `XDG_STATE_HOME=/tmp/positronic-r14-xdg-state bun run test` (`packages/tui`) | 676 passed, 1 skipped, 0 failed; 93 snapshots; 2,619 expectations |
| Journal HTTP, maintenance and bridge tests (`packages/opencode`) | 28 passed, 0 failed; 178 expectations |
| Authenticated Navigator smoke in the HTTP test | Passed; 6 mutations, 6 operation IDs, 1 lookup, required audit kinds present |
| `./positronic/scripts/positronic-typecheck.sh` | 13/13 packages passed |
| `bun run docs:capabilities:check` | Passed |
| `git diff --check` in superproject and `source/opencode` | Passed |

The full TUI suite needs a writable state directory in this sandbox, so it was run with `XDG_STATE_HOME` pointed at `/tmp`. It emitted missing-KV/remote-auth diagnostics from unrelated lifecycle fixtures but completed with zero failed tests. The broader `packages/opencode` regression was also run to completion: 3,734 passed, 21 skipped, 1 todo and 47 failed across 300 files, with 5 errors and 1 failed snapshot (17 passed). The observed failures include unrelated Goal/Skill CLI and HTTP cases, Journal prompt and help snapshots, schedule and heartbeat cases, and ACP subprocess tests failing on the directory service. These failures were outside the changed R14 files; this run did not compare them against the base revision, so it does not establish whether they predate R14. The focused Journal HTTP, maintenance and bridge tests passed, as did the full TUI suite.

## Acceptance

R14's temporary-HOME operator smoke, 40-case planner matrix, review and rights cases, visual snapshots, complete TUI regression and global checks passed. D.6 and all nine DoD items are accepted for the fixture. This acceptance does not authorize production HOME operations or release gates.
