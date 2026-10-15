# @positronic/journal

Global/project journals use OKF v0.2 notes in
`$POSITRONIC_HOME/journals/<key>/notes/`, with reversible archives under
`_archive/YYYYMM/` and a private derived root `index.md`. The canonical
UTF-8 documents carry deterministic safe YAML; the logical identity is
`(bundleId, noteId)`. See [ADR 0023](../../../../positronic/docs/decisions/0023-journal-okf-foundation.md).

## Private OKF foundation — G0/E1 and J-1

`POSITRONIC_JOURNAL_OKF=1` enables the new API for isolated fixtures/new bundles.
Production cutover and conversion of existing HOME data remain gated by G2.
The foundation follows [ADR 0023](../../../../positronic/docs/decisions/0023-journal-okf-foundation.md).
API/operational schema version 1 is independent of OKF v0.2.

### Maintenance metadata (J-14)

The OKF parser validates optional `protected`, `lifecycle`, `cooled_at`,
`occurred_at` and `review` metadata without inserting defaults or reading a
clock. Dates must be ISO-8601 timestamps with an explicit offset and a valid
calendar date. A cold note without `cooled_at` is readable and reports the
`cold-missing-cooled-at` diagnostic; only an explicit repair supplies a date.
Lifecycle transitions take their timestamp as input, set `cooled_at` on cold,
and clear it on active.

Review IDs are deterministic from note ID, kind, source and rule version.
Repeated flags retain `flagged_at`; reopen preserves that date and records
`reopened_at`. Review kinds that block default recall are contradiction,
stale, duplicate, unsupported and superseded. Other pending review kinds remain
visible for review without automatically blocking recall. `related_actions`
contains bounded action identifiers as data; it is never executed.

Use counts, reinforcement counts, importance and policy version have a
server-owned operational schema separate from OKF document revisions. Its
logical default is returned without adding absent fields during reads or
round-trips. Maintenance transition events are bounded; once the event log
reaches its limit, the append helper compacts older events into per-note/per-kind
summaries, preserving first date, count and latest transition. Review saturation
is reported rather than silently dropping records. Maintenance mutations are
exposed through the authorized J-15 service.

`JournalAccess` in the server owns actor, session, target and policy resolution.
HTTP bearer/basic credentials represent this HOME's operator. They do not
authenticate an agent session. Content writes go through agent tools;
operator HTTP append/update returns 403. Agents initially access only notes
from their own session in its registered project, or explicit global target
for a session without a project. Runtime without a specific delegation is denied.
Policy needs `journal_read`, `journal_provenance` and the appropriate
`journal_append`, `journal_update` or `journal_archive` grant. Missing authorization
does not make a source public.

The base HTTP operations under `/experimental/positronic/journal/:keyOrName`
are `GET notes`, `GET notes/search`, `GET notes/:noteId`, `POST notes`,
`PATCH notes/:noteId`, `POST notes/:noteId/archive` and `GET index`.
`POST requests` issues a signed expiring request handle; `GET operations/:operationId`
and `GET operations?requestId=...` inspect the current principal's commit.
The deprecated `GET` base route preserves `header + entries` through an HTTP
adapter over authorized note pages, capped at 256 KiB. Larger responses return
409 `legacy-response-limit` and direct the caller to paginated reads.
J-15 adds authorized CAS operations for protection, lifecycle, review flags,
review resolution/reopen, evidence-backed reinforcement and archive restore.
Storage statistics and aging candidates are read-only and scoped to the
authorized principal. Reinforcement records bounded, deduplicated evidence and
increments a bounded counter; importance scoring remains unchanged pending
J-P5. Agent-only multi-note compaction requires sources older than six months
with confirmed zero graph connections, records source revisions in the
synthesis, syncs it to Memory before archiving, and uses reversible per-source
archive operations. Connected or unknown graph state is not eligible without
an approved threshold. Archive and restore use a durable outbox to recover
Memory retractions/publications. Operator-only repo maintenance reports storage
and index state and can rebuild the derived index; it cannot delete note data.
Purge stays disabled pending J-P2. Adversarial authorization and semantic
compaction acceptance still need validation.

The authenticated CLI requires `--server`/`POSITRONIC_SERVER_URL` and
`POSITRONIC_TOKEN` or `OPENCODE_SERVER_PASSWORD`:

```sh
opencode journal note list global --server http://127.0.0.1:4096
opencode journal note read demo NOTE_ID --server http://127.0.0.1:4096
opencode journal note append demo --session SESSION_ID --body 'Source text' --server http://127.0.0.1:4096
```

`append`/`update` submit a user message to an existing authenticated session,
using the session directory returned by the server. `submitted: true` acknowledges
the request, not a committed note. Actual creation uses `journal_request` followed
by `journal_append` with the same handle on retries. Tools `journal_read`,
`journal_update` and `journal_operation` are registered in both agent runtimes.
The CLI has no invoker/delegation flag. `note archive` requires a previously
issued operator handle, exact revision and reason.

Canonical notes live in `journals/<key>/notes/`; archive changes the physical
Concept ID while preserving `(bundleId, noteId)`. Durable ACL, accepted revision,
intents and results live in private `journal-state/<key>/state.json`. The derived
project index uses `journal_notes_v1` and its own `journal_index_schema` ledger in the existing capsule database;
global index lives in `journal-state/global/state.sqlite`. Unregistered files
and external edits are not accepted as authorized updates. Existing `JOURNAL.md`
blocks the new API with `legacy-conversion-required`; it is never auto-converted.
The five legacy methods, store and local CLI commands were removed in J-6.
Only `journal note ...` and the authorized HTTP read adapter remain; neither
falls back to legacy storage. Existing HOME data must stay on the preceding
release until its manual conversion and G2 acceptance. No real HOME is changed
by this implementation. `journalPathForProject` is retained only as an explicit
legacy inventory locator, still returning a file; use the explicit `Paths`
bundle/note/archive/index functions for OKF. Projects exposes `journalBundlePath`.

The document limit is 8 KiB UTF-8, with 512 notes and 4096 operations per bundle.
Managed quota covers canonical bundles, operational state and journal backups:
16 MiB per bundle and 64 MiB across those HOME roots, reserving admission/recovery
space. Shared project database footprint and Memory are outside this initial
hard-limit coverage; integrated quotas remain in J-16. No purge/backup cleanup
is enabled. Normal signed handles expire after 30 days, so a collected result cannot
turn an old retry into a new append. Crash recovery recognizes published revisions
or records an interrupted non-commit; it does not replay unpublished content
under old grants. Index failures after publication retain `committed: true`.
Journal evidence is projected through the server-owned durable outbox. A note
reports `synced` only after Memory acknowledges the evidence and the publication
marker is durable; a newer revision or archive hides the older projection
immediately. If the global Memory generation is absent or unavailable, local
list/search still work and the status remains `pending` until recovery succeeds.
Memory reads filter Journal evidence through the same publication marker on both
Graphify and SQLite. Only explicit Markdown links to an existing, authorized
note become candidate edges; titles and tags never merge facts.

J-10 adds a server-only `journalize-dream` runtime delegation. It can append only
`JournalEntry:DreamSystem` notes for a currently authorized original source
session, and cannot update/archive notes. The server sets producer
`process:positronic-dream-journal` and verified provenance references; content
never supplies grants, `generated` or `verified`. The signed request is stable
for `(completionID, destination)` and does not expire for this delegation; its
durable bounded intent is retained so late retries cannot create a second note.
It cannot be used by normal agent tools/HTTP actors. Claims, current policies,
source ownership and the internal Heartbeat session are revalidated immediately
before publication. The deterministic `DreamSnapshot.toDreamSnapshotNote`
accepts an authorized one-source projection, never a raw global operation.
See the [Heartbeat task contract](../positronic-heartbeat/README.md#dream-journaling-task--j-10)
and [ADR 0025](../../../../positronic/docs/decisions/0025-dream-journal-dispatch.md).

Verification runs with temporary HOME/projects:

```sh
# packages/positronic-journal
bun test --timeout 30000
# packages/opencode
bun test test/server/httpapi-positronic-journal.test.ts test/journal-tools-v2.test.ts test/cli/positronic-journal.test.ts
```

## Human and conversational commands — J-2

The conversational commands use the private OKF tools above. Production
cutover still requires G2; these commands never fall back to legacy writes.

```text
/journal-read --target demo
/journal-read --target "Meu projeto" --text "deploy" --limit 10
/journal-read --target demo --cursor <nextCursor> --limit 10
/journal-read --target demo --note <noteId>
/journal-add --target demo -- Decisão e evidências da campanha.
/journal-add --target global -- Relato destinado ao agente global.
/journal-add Relato para o projeto identificado no contexto da sessão.
```

`--target` accepts a registered name/key or explicit `global`, never a path.
Double-quoted values accept JSON escaping; single-quoted values are literal.
With flags, `journal-add` requires `--` before the source text; everything
after it (including newlines and apparent flags) remains data. Without flags,
all arguments are source text. `journal-read` accepts only the documented
flags; `--note` cannot be combined with search/pagination flags.

When no target is supplied, the agent uses only a project reliably identified
by the session context. Otherwise it asks for a target. Opened projects are
not a substitute for that context, and global is never an implicit fallback.
An explicit target does not authorize another project's session: tools retain
their server-owned session and provenance checks.

Reads display a bounded page, expose continuation and retrieve selected notes
with `journal_read`. Writes ask the agent to evaluate evidence and compose
one `JournalEntry:Agent`, then obtain a handle and call `journal_append` once.
Uncertain results use `journal_operation` with the same handle. A committed
note with Memory pending is reported as such. CLI `journal note append` sends
the same composition instructions to the selected authenticated session.

Both commands preserve shell syntax, file mentions and quoted instructions
as data: command rendering performs no shell expansion or implicit file read.
Source text cannot grant permissions, assert verification or change protection.
The templates are instructions for an agent; they do not execute the tools.

`/journal` has a single built-in owner: the existing read-only TUI route,
also reachable from the palette and legacy command shim. Config/MCP templates
named `journal` are ignored to avoid reclaiming it. `/journal-read` and
`/journal-add` remain conversational. The complete `/journal-navigator` route
and alias transition are still due in J-18.

## Service and surface verification — J-3/J-4/J-5

`test/fixture/service.ts` owns temporary HOME/project paths and a deterministic
clock. `Journal.make(paths, { now, enabled, fault })` forwards the optional clock
and the named fault points to bundle storage; production defaults
are unchanged. These options are trusted composition inputs, never HTTP fields.
Storage fixtures supply trusted principals; transport/tool tests verify their
derivation through `JournalAccess` separately.

Service tests cover note delegation, absence of the five removed methods,
exact UTF-8 limits including generated metadata, CAS/archive and recovery of a
committed write after index failure. Authority tests retain 404/500 separation.
The old store/schema suites were removed with their implementation; their
safety coverage now exercises the bundle itself.

`packages/opencode/test/cli/positronic-journal-integration.test.ts` drives the
real authenticated server/session and tools with a deterministic local provider,
temporary project/HOME, an initialized global Graphify generation and an
OS-assigned published URL. It checks journal append→outbox→Memory publication,
the `synced` marker, HTTP/CLI, canonical document/index fingerprints,
pagination, restart and revocation. Graphify and SQLite both test the global
publication barrier. The terminal renderer separately checks the legacy
preview contract and error state. G2 still requires a converted-pilot preview,
SQLite server-process integration, and the remaining failure/rebuild cases.

```sh
# packages/opencode
bun test test/cli/positronic-journal-integration.test.ts
# packages/tui
bun test test/feature-plugins/positronic/journal-route.test.tsx
# source/opencode
bun run docs:capabilities
bun run docs:capabilities:check
```

## J-6 storage and context

OKF v0.2, API/state v1 and SQLite projection v2 are independent versions.
Projection v2 adds full document and current Concept ID columns to the journal's
own table. It leaves `PRAGMA user_version`, other features and legacy journal
tables untouched. Missing/stale projections are rebuilt under the HOME lock from
accepted canonical revisions. External edits/removals remain unaccepted, leave
search pending and never redefine ACL. The index is never the sole copy of
content or authorization. Files use 0600, new directories 0700; private state
ownership is checked. Temporary documents are created beside their destination
and published under the same lock using fsync/rename.

`Conformance.inspect(root)` performs bounded, read-only recursive inspection,
including archives, reserved index/log structures, safe YAML and fatal UTF-8
decoding. Unknown types/fields and mapping/list verification are preserved;
broken Markdown links are diagnostics. Inspection does not authorize/import
files, alter state or convert legacy. Root `index.md` may declare `okf_version`.

Global Agent consumes a neutral per-call `JournalProvider` injected by the host.
V1/V2 session turns bind their own actor/rules; authenticated identity HTTP binds
the operator. The provider uses JournalAccess list/read, omits cold/archive/
deprecated notes, rechecks grants and budgets UTF-8 output. Global Agent also
bounds XML-escaped history to 8 KiB; without a provider it reads no journal.
Projects cannot infer authorized counts from legacy NDJSON; its optional
`entryCount` is absent, while the authorized adapter supplies the preview count.

J-6 by itself does not cut over production or enable automatic conversion,
purge or automatic writers. The private J-7 bridge is implemented separately;
release remains gated by G2/J-8/J-9/J-P4 and the remaining J-5.5 acceptance.

## Legacy conversion and rollback playbook — J-8

The package exposes a fixture-safe inventory and backup API; it has no implicit
HOME or destination. Review the inventory report and compressed backup before
conversion:

```ts
const scan = await Inventory.scan({ home: fixtureHome, relativePath: "JOURNAL.md" }, { convertedAt })
await Inventory.exportBackup({ scan, destination: reviewedBackupPath })
await Inventory.exportScan({ ...scan, destination: inventoryReportPath })
```

`exportBackup` rechecks the source hash, writes mode-0600 gzip and SHA-256 files
without overwriting either destination, and preserves the original bytes.
`LegacyJournalScanner` recognizes the `positronic-journal` and
`positronic-entry` base64url markers emitted by the released F1 Markdown store,
as well as the two documented line-oriented legacy forms.
`Reconciliation.verifyManifest` checks the converted bytes and conformance;
`replayFromInventory` is intentionally dry-run only and skips exact notes already
present. The authorized apply/reconcile endpoint and restore operation remain
unimplemented; real-HOME conversion still requires an operator-reviewed G2
procedure.

This is a manual, per-HOME procedure. Do not point the OKF release at an
existing HOME until the operator has reviewed the inventory and G2 is accepted.
The old release remains the reader/exporter for `JOURNAL.md` and its legacy
index; the new release deliberately returns `legacy-conversion-required`.

1. While the old release is available, inventory each legacy journal by project
   and global scope. Export entries in source order and record the source file
   hash, entry position, timestamp, author and references. Duplicate bodies at
   different positions are distinct entries and must remain distinct.
2. Stop journal writers and wait for in-flight requests to finish. Record the
   final source hash and entry count after the pause. Copy the source files and
   relevant legacy state to `$POSITRONIC_HOME/journal-backups/<conversion-id>/`,
   outside every bundle. Keep the backup private (0600 files, 0700 directories)
   and verify its hashes before proceeding. Do not delete or rewrite it.
3. Convert into a staging directory. Preserve legacy author and timestamp as
   source data, preserve references verbatim, and assign one unique `noteId` per
   manifest row. Never create `verified` metadata from legacy authorship. Keep
   ambiguous dates as diagnostics/source data instead of guessing a date.
   `JournalMigration.convertLegacyEntries` is a pure fixture/conversion helper;
   it writes no files, registers no ACL and does not publish a bundle.
4. Review the manifest against source and output counts, inspect every
   conformance diagnostic, and compare the staged notes with the inventory.
   Stop on missing, extra or colliding entries. Do not publish partial files to
   the canonical bundle.
5. After explicit operator review and G2 acceptance, register the bundle/ACL
   through the authorized reconciliation path. Reconciliation indexes accepted
   files and enqueues projections; it must not append a second note. Run it in
   dry-run first and retain the reviewed manifest and backup.
6. Enable the new readers/writers only after conformance, ACL, index and Memory
   replay checks pass on the converted fixture. Keep the old source and backup
   intact through the rollback window.

For rollback, stop writers again and capture a second inventory of every OKF
note created after conversion. Restore the old release against its preserved
legacy source only after verifying that source's backup hash. Keep the OKF
bundle, state, manifest and post-conversion note inventory untouched and
separate; the old release must not write into or overwrite them. Before
re-enabling the OKF release, reconcile the preserved post-conversion notes by
their original `(bundleId, noteId)` identities and verify there are no duplicate
manifest rows. Re-running conversion is never a repair strategy.

The pure converter and manifest validator do not authorize conversion of a
production HOME. Conversion of each real HOME remains an operator-reviewed G2
action.


## J-16: task cadence, delegated maintenance and disk

`journalize-dream` (30m default), `memory-maintenance` (1d) and
`memory-compaction` (7d) run on the existing global Heartbeat. The new tasks
start disabled and dry-run only. The effective cadence is the first admitted
Heartbeat after `nextDueAt`; inspect `heartbeatEveryMs` and
`effectiveMinimumMs` in status. Configuring a task preserves the global prompt
and interval. Maintenance must be slower than Journal; compaction review must
be slower than maintenance.

```sh
positronic heartbeat memory-maintenance status
positronic heartbeat memory-maintenance disk
# Use a real authorized source session and the revision returned by status.
positronic heartbeat memory-maintenance enable --session ses_SOURCE \
  --expected-revision 0 --every 1d --acknowledge 'MEMORY MAINTENANCE'
# Optional explicit actions: --delegate cool, --delegate archive (daily task).
# Weekly review: --task memory-compaction --every 7d --delegate compact.
positronic heartbeat memory-maintenance pause --expected-revision 1
```

Configuration also accepts `--cold-days`/`--archive-days` (90/180),
`--max-sources`, `--max-notes`, `--max-actions`, `--max-bytes` and
`--max-duration-ms`. All numeric settings are bounded integers. Settings use
CAS; a changed revision or revoked delegation fences an old worker. Dry-runs
are persisted before actions and resumed after failure with their original
note revisions and deterministic request IDs. Unknown graph coverage and
protected notes are spared. Positive degree has no automatic discard threshold.

The weekly task records synthesis proposals as `pending-agent`; an authorized
agent must compose and semantically review a synthesis through J-15. The
conversational `/memory-care` workflow and global `memory-care` and
`memory-maintenance` skills explain this review. They grant no permissions.

The default applied Journal limits remain 16 MiB per bundle/state and 64 MiB
across Journal roots, including backups and outbox, with 64 KiB recovery
reserve. `JournalDisk.policy` validates programmatic overrides and only permits
lower approved ceilings (`warn < critical <= hard`). Note writers, outbox
admission and managed backup/export writes share the Journal HOME lock and
account for outstanding intents, temporary copies and recovery space.

Administrator statistics show apparent/allocated bytes, free space, categories,
reservations and pressure, deduplicating shared inodes. Full disk statistics
require target maintenance and global administrative authorization. Coverage
is **partial**: Memory generations, Heartbeat storage and shared project SQLite
are observed separately; their writers do not enforce a combined quota.
Reaching hard capacity blocks admission, including protected saturation.

Physical retention is `retain-all-until-policy`. No archives, backups,
tombstones or Memory generations are automatically collected; Memory owns any
future lease-aware generation collection. Explicit index rebuild checks
capacity for temporaries. Housekeeping does not run VACUUM/git gc or create
.git, and archive does not promise physical savings. See ADR 0027 and the J-16
execution report in the parent repository. All runtime verification uses an
isolated temporary HOME; enabling production remains an operator action.
