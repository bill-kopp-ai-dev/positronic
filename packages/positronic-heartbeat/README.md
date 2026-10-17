# @positronic/heartbeat

Durable, opt-in global heartbeat. Its single definition lives at
`$POSITRONIC_HOME/heartbeats/heartbeat.md`; `heartbeats.sqlite` tracks due times,
the internal execution session and run history. The server runner uses the
normal session and policy runtime. See
[`POSITRONIC_CAPABILITY_HEARTBEAT_PLAN.md`](../../../../positronic/docs/plans/closed/POSITRONIC_CAPABILITY_HEARTBEAT_PLAN.md).

## Dream journaling task — J-10

With `POSITRONIC_JOURNAL_OKF=1`, the operator can explicitly enable the
`journalize-dream` task on an already configured Heartbeat:

```sh
positronic heartbeat journalize-dream status
positronic heartbeat journalize-dream enable --session SESSION_A --session SESSION_B --every 30m --batch-size 20 --backfill none --acknowledge 'JOURNALIZE DREAM'
positronic heartbeat journalize-dream pause
```

`--backfill none|available` is required on enable. `none` captures only attempts
admitted after activation; existing in-flight attempts are excluded. `available`
also publishes terminal results still present in operation files, atomically
with task configuration. Previously overwritten attempts cannot be recovered.
Configuration changes use revision CAS. Pause preserves capture, backlog and
the original Heartbeat prompt/cadence/enabled state. A task runs only on an
actual Heartbeat tick, so its effective cadence cannot exceed the global tick
frequency. It never enables or starts Dream.

The host's generic `HeartbeatTasks.TaskStore` uses private `heartbeats/tasks.sqlite`
for source reservations, publication sequence, per-task/source/destination claims
and checkpoints. Publication order is independent of operation timestamps and
resume ordering. Dead process owners can be recovered; live owners are not
replaced based on age. Tokens fence stale workers and policy reconfiguration.
Each admitted attempt reserves 16 MiB; outstanding reservations and payloads
are limited to 64 MiB and 2048 completions. Full capacity refuses new Dream
operation admission before work begins. Acknowledged payloads are released;
durable job/checkpoint identities remain. Physical retention/quotas shared with
all writers are still J-16 work.

The deterministic worker `journaling-dream-worker` writes one source-session
projection per destination via the normal Journal append store. It checks the
internal Heartbeat session, original/current source ownership, explicit task
grant, Memory provenance/read and Journal provenance/read/append policies.
Denied, moved or unavailable sources remain suspended; they never fall back to
global or another principal. Aggregated counters and raw errors do not enter
partial projections. Delete and no-source completions are operational skips.
Job status/reasons are private operational records, not extra Journal notes.

Retry confirms the canonical commit with the original signed request before
composing/appending. Completion/destination uniqueness survives task/worker
upgrades, Heartbeat session replacement, crashes and restart. The dispatcher
alone completes Heartbeat runs; the skill exposes no Heartbeat control tool.
See [ADR 0025](../../../../positronic/docs/decisions/0025-dream-journal-dispatch.md).
