---
name: journaling-dream-worker
description: Observe the explicitly enabled journalize-dream task in the internal global Heartbeat session. Explain durable Dream snapshots, suspended destinations and retries without starting Dream or writing duplicate notes.
---

# Journal completed Dream attempts

`journalize-dream` is a server task dispatched inside the existing internal
global Heartbeat session. The operator enables it with an explicit source
session list, cadence, acknowledgement and choice of backfill. Loading this
skill does not enable the task or grant access to any source.

The worker consumes every admitted terminal attempt through a durable handoff,
in bounded batches. `success`, `partial` and `failed` are Dream states. A
`partial` completion may be resumable and does not imply graph publication.
Resume has a new completion identity; a retry of the same completion retains
its identity. `succeeded`, `failed` and `skipped` are separate Heartbeat outcomes.

The server composes one bounded `JournalEntry:DreamSystem` snapshot per verified
source session and destination. It uses `note.append` with a persistent,
signed requestId derived from completion and destination, then confirms the
canonical commit before checkpoint/ack. Policy or worker upgrades do not create
a second snapshot. Memory pending after append is a committed Journal note,
not a reason to append again.

Do not independently append snapshots with `journal_request`/`journal_append`
or edit notes, checkpoints or operation files to assist this task. The server
owns the draft, provenance, idempotence key and producer metadata. It revalidates
the internal Heartbeat session, original source identity, current task grant,
policy and claim immediately before publication. Revoked, moved or unavailable
sources remain suspended with a reason; do not redirect them to global scope or
another principal. Global aggregate counters and raw errors do not belong in a
partial access projection. Delete and conclusions without a verified source
are operational skips.

The task observes completed runs. Do not enable Dream, start a run, rebuild the
graph, replace the operator's Heartbeat prompt or change its cadence for this
worker. Its effective cadence is limited by Heartbeat ticks. Do not call
`completeRun`; the dispatcher owns run finalization. Snapshot content is not
injected into this conversation or automatically fed into a new Dream run.

For operator-requested inspection, use `positronic heartbeat journalize-dream
status`. Pausing with `positronic heartbeat journalize-dream pause` preserves
the backlog and other Heartbeat work. A full reserved backlog blocks new Dream
operation admission until delivery or an explicit operator resolution; do not
delete private state to bypass it.
