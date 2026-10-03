---
name: heartbeat
title: Session heartbeat
tldr: Recurring opt-in user-role message bound to a single session, fired
  while idle under the normal `PolicyDecision`, with at-most-once semantics
  per window and restart-resilient claim/coalesce.
adr: 0019
audience: operators
status: implemented
---

# Session heartbeat

The heartbeat capability turns a single recurring operator instruction into a
durable, session-scoped watchfulness loop. The same Effect service that
exposes `experimental.positronic.heartbeat.session.*` is consumed by the CLI,
the HTTP surface, the slash commands in the TUI, and the in-process runner
that fires each tick. Heartbeats inject a **user-role** message into a
session whenever the session is idle and the cadence window has elapsed.

> The auto-generated counterpart of this document is
> [`heartbeat.md`](./heartbeat.md) — it is rebuilt from `@capability`
> TSDoc tags in `packages/positronic-heartbeat/src/service.ts` and lists
> the canonical Effect service contract. The file you are reading is the
> curated overview; when the two diverge, the generated file is the
> source of truth for the contract and this document is the source of
> truth for the rationale and operational guidance.

## What a heartbeat is

A heartbeat is a definition with four fields:

- `sessionID` — the bound session. One heartbeat per session.
- `everyMs` — cadence in milliseconds, integer ≥ `60_000`.
- `prompt` — the recurring user-role message (1 – 8 000 chars).
- `enabled` — boolean; paused heartbeats keep the row but are not fired.

The definition is stored as Markdown under
`$POSITRONIC_HOME/heartbeats/session/<sessionID>.md` and is mirrored into
the SQLite index used by the runner. The runner itself lives in the
`opencode serve` process and fires once per cadence window through the
standard `SessionPrompt` path, so the turn is gated by the same
`PolicyDecision` as any user turn (ADR 0011) and uses the same auth and
workspace-routing rules as the rest of the runtime.

## Why a separate capability

Heartbeats and schedules share a similar cadence profile but diverge in
intent, semantics and blast radius:

| Dimension | `experimental.positronic.schedule.*` | `experimental.positronic.heartbeat.session.*` |
|-----------|---------------------------------------|------------------------------------------------|
| Cardinality | Many per project | One per session |
| Trigger model | External (`wake_session` / `run_skill` / `notify_only`) | Self-injection of a user-role message into the bound session |
| Persistence | Markdown + SQLite (`@positronic/schedule`) | Markdown + SQLite (`@positronic/heartbeat`) |
| At-most-once per window | Yes | Yes |
| Owner | Operator or agent | Operator only (agent requests must be staged through operator approval) |
| Pause semantics | `pause` / `resume` keep the row | `pause` / `resume` keep the row |

The capability namespace is therefore intentionally split: the service
contract lives in `@positronic/heartbeat` and exposes only the
session-scoped operations that the v1 plan accepted; agent-level
heartbeats and quiet markers (`NO_REPLY` / `HB_ALERT` /
`heartbeat_respond`) are part of the planned-but-not-yet-shipped
F2.9 – F2.10 surface in
[`POSITRONIC_CAPABILITY_HEARTBEAT_PLAN.md`](../plans/POSITRONIC_CAPABILITY_HEARTBEAT_PLAN.md).

## Operator entry points

| Surface | What it does |
|---------|--------------|
| `/heartbeat` (alias `/hb`) | Open the heartbeat TUI for the current session: tabs `STATUS`, `LIFECYCLE`, `META`, plus an inline history pane. |
| `/heartbeat-add every <interval> <prompt>` | Stage a heartbeat to be set on the active session. The agent confirms the parsed interval and shows the projected `nextRunAt` before calling the capability. |
| `/heartbeat-pause` | Pause without removing the definition. |
| `positronic heartbeat set --session <sessionID> --every 10m --prompt "<text>"` | CLI mirror of `set`. Validates the interval (`90s` / `10m` / `2h` / `1d`, ≥ `60s`) and forwards to the local server. |
| `positronic heartbeat status --session <sessionID> [--format json\|table]` | CLI mirror of `get`. |
| `positronic heartbeat pause --session <sessionID>` | CLI mirror of `pause`. |
| `positronic heartbeat resume --session <sessionID>` | CLI mirror of `resume`. |
| `positronic heartbeat clear --session <sessionID>` | CLI mirror of `clear`. History rows are preserved. |
| `positronic heartbeat history --session <sessionID> [--limit 50]` | CLI mirror of `history`. |

Cross-directory sessions are rejected at the boundary. Both the CLI and
the HTTP handler refuse to set a heartbeat for a session whose
`sessionID` belongs to a different `instance.directory` than the one
issuing the request — this is the same protection that
`experimental.positronic.goal.*` and
`experimental.positronic.schedule.*` already enforce.

## HTTP surface

| Method | Path | Identifier | Purpose |
|--------|------|------------|---------|
| `PUT` | `/experimental/positronic/heartbeat/session/:sessionID` | `experimental.positronic.heartbeat.session.set` | Create or replace the heartbeat for a session. Body: `{ everyMs, prompt }`. |
| `GET` | `/experimental/positronic/heartbeat/session/:sessionID` | `experimental.positronic.heartbeat.session.get` | Read the current heartbeat, or `null` when absent. |
| `POST` | `/experimental/positronic/heartbeat/session/:sessionID/pause` | `experimental.positronic.heartbeat.session.pause` | Pause while preserving the definition. |
| `POST` | `/experimental/positronic/heartbeat/session/:sessionID/resume` | `experimental.positronic.heartbeat.session.resume` | Resume with a new window. |
| `DELETE` | `/experimental/positronic/heartbeat/session/:sessionID` | `experimental.positronic.heartbeat.session.clear` | Remove the definition. History is preserved. |
| `GET` | `/experimental/positronic/heartbeat/session/:sessionID/history` | `experimental.positronic.heartbeat.session.history` | List recent runs. |

All six endpoints share the same `HeartbeatErrors` mapping
(`BadRequest` / `NotFound` / `Conflict` / `InternalServerError`); see
[`asHeartbeatError`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts).

| `HeartbeatError.reason` | HTTP status |
|-------------------------|-------------|
| `invalid-input`         | `400 Bad Request` |
| `corrupt-definition`    | `400 Bad Request` |
| `missing`               | `404 Not Found` |
| `busy`                  | `409 Conflict` |
| `io`                    | `500 Internal Server Error` |

## Run lifecycle and at-most-once

The runner inside `opencode serve` walks every eligible heartbeat once
per minute. Each eligible definition is admitted through a transactional
claim so the row is reserved before any side effect is observed; the
session-adapter then drives the `SessionPrompt` path and the runner
finalises the row with one of three terminal statuses:

```
  reserved ──► running ──► succeeded
       │           │
       │           └──► failed   (turn failure, timeout, interrupt)
       │
       └──► skipped   (busy race, expected-revision mismatch)
```

Two invariants follow from this:

1. **At-most-once per window.** A definition never produces two turns
   inside one `[k, k + everyMs)` window. The reservation is held in the
   same SQLite database that holds the index, so a crash between claim
   and `markEntered` returns the slot to `scheduled_for` instead of
   letting it drift forward. A crash between `markEntered` and the
   `completeRun` mark finalises the row as `failed` with
   `detail='interrupted'`; it is **never** re-injected automatically.

2. **Idle-only inject.** The `SessionPrompt` adapter only admits the
   prompt when the session is idle and the queue is empty. User turns in
   flight win priority; a busy race during admit finalises the row as
   `skipped` and rewinds `next_run_at` to `now + everyMs`.

The `recover` function runs at startup, inside a single immediate-mode
SQLite transaction, and reconciles the on-disk index with the row on
disk and the rows in flight.

## Storage

```
$POSITRONIC_HOME/
├── heartbeats/
│   ├── session/
│   │   └── <sessionID>.md        # canonical definition (Markdown + frontmatter)
│   └── session.sqlite            # mirror index + heartbeat_runs table
```

`session.sqlite` ships with two tables:

- `heartbeat_sessions` — one row per definition. Columns:
  `session_id`, `fingerprint`, `every_ms`, `enabled`, `next_run_at`,
  `last_run_at`, `revision`, `created_at`, `updated_at`.
- `heartbeat_runs` — one row per reservation. Columns: `id`,
  `session_id`, `scheduled_for`, `reserved_at`, `entered_at`,
  `finished_at`, `status` (`reserved` / `running` / `succeeded` /
  `failed` / `skipped`), `detail`, `revision`.

The Markdown file under `session/<sessionID>.md` is the source of
truth. The SQLite index is rebuilt by `recover` whenever the runner
starts, and any drift between the two is logged as a `warn` event but
does not break the contract.

## Failure modes

| `HeartbeatError.reason` | When it fires |
|--------------------------|---------------|
| `invalid-input` | `everyMs < 60_000`, empty / oversized `prompt`, malformed `sessionID`. |
| `corrupt-definition` | Frontmatter fails to parse or fails to validate against `Definition`. |
| `missing` | A `get` / `pause` / `resume` / `clear` references a session that has no heartbeat. |
| `busy` | A claim attempt finds the slot already reserved by another worker. |
| `io` | Underlying I/O or SQLite failure. |

`asHeartbeatError` turns the canonical `HeartbeatError` into the right
HTTP status. The CLI / TUI surfaces surface the same reasons verbatim
with the human-readable message that `HeartbeatError.schema.message`
captures.

## Related documents

- [Implementation plan](../plans/POSITRONIC_CAPABILITY_HEARTBEAT_PLAN.md)
- [ADR 0019](../decisions/0019-heartbeat.md)
- [Generated contract](./heartbeat.md)
- [Capability index](./README.md)
- [Schedule capability](./schedule.md) — sibling cadence model with
  external `wake_session` / `run_skill` / `notify_only` triggers.
- [Policy hierarchy](./policy.md) — every heartbeat turn flows through
  the same `PolicyDecision` as a normal turn.
- [Service source](../../../source/opencode/packages/positronic-heartbeat/src/service.ts)
- [HTTP groups](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts)
- [HTTP handlers](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts)
- [CLI command](../../../source/opencode/packages/opencode/src/cli/cmd/positronic-heartbeat.ts)
- [Slash templates](../../../source/opencode/packages/opencode/src/command/template/positronic/heartbeat.txt)