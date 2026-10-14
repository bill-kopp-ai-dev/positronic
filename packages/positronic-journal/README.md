# @positronic/journal

Per-project journal for the alternative-positronic OS agent. Markdown file at
`$POSITRONIC_HOME/journals/<projectKey>/JOURNAL.md`, indexed by SQLite at
`<projectRoot>/.positronic/state.sqlite`. See [ADR 0008](../../../../positronic/docs/decisions/0008-journal.md).

## Private OKF foundation — G0/E1 and J-1

`POSITRONIC_JOURNAL_OKF=1` enables the new API for isolated fixtures/new bundles.
Production cutover and conversion of existing HOME data remain gated by G2.
The foundation follows [ADR 0023](../../../../positronic/docs/decisions/0023-journal-okf-foundation.md).
API/operational schema version 1 is independent of OKF v0.2.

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
Maintenance/compaction endpoints are introduced by J-15.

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
project index uses only `journal_notes_v1` in the existing capsule database;
global index lives in `journal-state/global/state.sqlite`. Unregistered files
and external edits are not accepted as authorized updates. Existing `JOURNAL.md`
blocks the new API with `legacy-conversion-required`; it is never auto-converted.
Legacy methods remain during the coordinated transition and refuse an active
new bundle. They will be removed in G2, after consumer migration.

The document limit is 8 KiB UTF-8, with 512 notes and 4096 operations per bundle.
Managed quota covers canonical bundles, operational state and journal backups:
16 MiB per bundle and 64 MiB across those HOME roots, reserving admission/recovery
space. Shared project database footprint and Memory are outside this initial
hard-limit coverage; integrated quotas remain in J-16. No purge/backup cleanup
is enabled. Signed handles expire after 30 days, so a collected result cannot
turn an old retry into a new append. Crash recovery recognizes published revisions
or records an interrupted non-commit; it does not replay unpublished content
under old grants. Index failures after publication retain `committed: true`.
`syncStatus: pending` explicitly includes the Memory integration still due in J-7.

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
`/journal-add` remain conversational. The complete `/jornal-navigator` route
and alias transition are still due in J-18.

## Service and surface verification — J-3/J-4/J-5

`test/fixture/service.ts` owns temporary HOME/project paths and a deterministic
clock. `Journal.make(paths, { now, enabled, fault })` forwards the optional clock
to both stores and the named fault points to OKF storage; production defaults
are unchanged. These options are trusted composition inputs, never HTTP fields.
Storage fixtures supply trusted principals; transport/tool tests verify their
derivation through `JournalAccess` separately.

Service tests preserve all five legacy contracts and cover note delegation,
exact UTF-8 boundary including generated metadata, CAS/archive, active-bundle
legacy refusal and recovery of a committed write after index failure. The v1
registry error remains the known `io` envelope; the authority's tests preserve
the distinction between unavailable targets (404) and registry failures (500).

`packages/opencode/test/cli/positronic-journal-integration.test.ts` drives the
real authenticated server/session and tools with a deterministic local provider,
minimal Journal grants, temporary project/HOME and OS-assigned published URL.
It checks HTTP/CLI, canonical document/index fingerprints, pagination, restart
and revocation. The terminal renderer separately checks the legacy preview
contract and error state. J-5's full G2 acceptance still requires the Memory
bridge/replay, Global Agent provider and converted-pilot preview; neither
Memory unavailability nor Memory replay is simulated as if J-7 existed.

```sh
# packages/opencode
bun test test/cli/positronic-journal-integration.test.ts
# packages/tui
bun test test/feature-plugins/positronic/journal-route.test.tsx
# source/opencode
bun run docs:capabilities
bun run docs:capabilities:check
```

## Legacy API until G2

```ts
import { Journal } from "@positronic/journal"

const journal = yield* Journal.Service
const entries = yield* journal.read("alpha")
const header = yield* journal.append("alpha", { author: "operator", body: "hello world" })
```
