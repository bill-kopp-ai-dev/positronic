---
name: memory-maintenance
description: Interpret server-managed Journal maintenance plans and diagnose due tasks, policy denials or pending graph synchronization on the global Heartbeat.
---

The server owns clocks, claims, quotas, CAS, budgets and checkpoints. This skill
does not run a second Heartbeat or confer a permission. A task not due adds no
maintenance LLM call; the original Heartbeat prompt can still run.

Read the task's durable dry-run and report before acting. The worker follows
stats → candidates → dry-run → delegated actions → reconciliation → report.
Default inspection is daily, compaction review weekly, both disabled until an
operator enables them. Cadence is the first existing Heartbeat opportunity
following nextDueAt; a six-hour Heartbeat cannot dispatch every thirty minutes.

Cool/archive need an explicit per-action operator delegation, a current policy
allow, a matching revision and a complete authorized zero graph degree.
Protected, pending review and graph-unknown notes remain intact. The 90/180 day
thresholds are configurable; a positive degree has no automatic eligibility
threshold. Compaction additionally requires more than six calendar months and
an authorized agent to compose and review a synthesis. A pending-agent report
is a proposal, not a successful compact. Preserve facts, dates, exceptions,
contradictions, provenance and support. Keep originals recoverable.

Follow the existing requestId and consult its operation after an interruption.
Do not generate a new plan or request merely because a response timed out.
A failure in one task does not authorize advancing its checkpoint or stopping
other tasks. Do not reinforce notes merely because maintenance read them.

Journal quota is applied separately from observed Memory usage. Shared project
SQLite is counted once; reports declare partial coverage. Archiving changes
recall eligibility and may save no disk. Hard capacity blocks growth, including
protected saturation; report the need for retention review or more capacity.
Retain archives, backups, logs, tombstones and generations until an operational
retention policy is approved. Memory owns generation collection and leases.
Do not run VACUUM, git gc, prune or create .git as housekeeping.
