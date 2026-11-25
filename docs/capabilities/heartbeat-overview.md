---
name: heartbeat
title: Global agent heartbeat
tldr: One opt-in recurring instruction per Positronic home, executed in an internal session.
adr: 0019
audience: operators
status: implemented
---

# Global agent heartbeat

The heartbeat is one opt-in recurring instruction per `POSITRONIC_HOME`. It runs
inside `opencode serve` in a durable internal session rooted at that home. The
interval must be at least 60 seconds. Its replies remain in the internal
session; they are not sent to another conversation or external channel.

The session has global identity, the global journal and project metadata. It
does not inherit a project capsule merely because one project is open. The
read-only `heartbeat_inspect` tool lets this session inspect bounded pages of
host sessions and schedules. Actions on a particular project or session still
use normal tools and permissions.

## Operator entry points

| Surface | Example |
|---|---|
| CLI | `positronic heartbeat set --every 15m --prompt "Check pending work"` |
| CLI status | `positronic heartbeat status --format json` |
| CLI lifecycle | `positronic heartbeat pause`, `resume`, `clear`, `history` |
| Slash commands | `/heartbeat every 15m Check pending work`, `/hb status` |
| TUI | `/heartbeat-monitor` or the Heartbeats tab in `/schedule-workshop` |

The TUI works without an active conversation. Its empty state offers the
editable OpenClaw 30m and Hermes 15m presets. Both routes manage the same
host-global definition.

## HTTP API

| Method | Path | Result |
|---|---|---|
| `GET` | `/experimental/positronic/heartbeat` | `{ heartbeat: WithNextRun \| null }` |
| `PUT` | `/experimental/positronic/heartbeat` | `WithNextRun`; body `{ everyMs, prompt }` |
| `POST` | `/experimental/positronic/heartbeat/pause` | `WithNextRun` |
| `POST` | `/experimental/positronic/heartbeat/resume` | `WithNextRun` |
| `DELETE` | `/experimental/positronic/heartbeat` | `{ cleared: boolean }` |
| `GET` | `/experimental/positronic/heartbeat/history?limit=N` | `{ runs: Run[] }` |

The existing HTTP authentication applies. These routes remain on the control
host even with a remote `workspace` or `directory` query hint. The old
`/experimental/positronic/heartbeat/session/:sessionID` API is removed.

## Storage and recovery

- Canonical v2 definition: `$POSITRONIC_HOME/heartbeats/heartbeat.md`.
- SQLite: `$POSITRONIC_HOME/heartbeats/heartbeats.sqlite`, with separate
  `heartbeat_global_state` and `heartbeat_global_runs` tables.
- The definition is written atomically. The directory has mode `0700`; the
  definition and database have mode `0600`.
- A claim is serialized by SQLite and only one global run may be in flight.
  A reserved window can be recovered after a crash. A turn already admitted
  is marked interrupted and is never reinjected automatically.
- `pause` keeps the definition; `clear` keeps run history, subject to the
  existing 30-day and 50,000-run retention policy.

A malformed `heartbeat.md` produces a `corrupt-definition` error and is not
overwritten. Repair or back up the file before setting a new definition.

## Migrating from v1

Session definitions under `$POSITRONIC_HOME/heartbeats/sessions/*.md` and the
`heartbeat_sessions` / `heartbeat_runs` SQLite tables are preserved for manual
inspection. They are not executed or converted to v2. To inspect them, back up
the `heartbeats` directory and read the Markdown files or query the old tables
with SQLite. Configure a new global prompt explicitly using the CLI or TUI;
review any old session-specific wording before using it globally. The server
prints a warning when it finds legacy Markdown definitions.

See the [ADR](../../positronic/docs/decisions/0019-heartbeat.md), [global implementation
plan](../../positronic/docs/plans/closed/POSITRONIC_CAPABILITY_HEARTBEAT_GLOBAL_PLAN.md), and
[generated service contract](./heartbeat.md).
