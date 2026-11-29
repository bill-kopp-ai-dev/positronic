# Goals, schedules and heartbeat

Goals belong to sessions, schedules persist occurrences, and the heartbeat is a separately configured global recurring instruction.

Availability depends on the installed release, runner, configuration and effective permissions. [Interface inventory](../../inventory.md).

[Heartbeat overview](heartbeat-overview.md) explains its configuration, storage and recovery.

## Namespace and overview references

- [goal](goal.md)
- [heartbeat-overview](heartbeat-overview.md)
- [heartbeat](heartbeat.md)
- [schedule](schedule.md)

## Agent tools

- [`goal_block`](tools/goal_block.md)
- [`goal_complete`](tools/goal_complete.md)
- [`heartbeat_inspect`](tools/heartbeat_inspect.md)

## Individual service contracts

- [`experimental.positronic.goal.block`](contracts/experimental.positronic.goal.block.md)
- [`experimental.positronic.goal.clear`](contracts/experimental.positronic.goal.clear.md)
- [`experimental.positronic.goal.complete`](contracts/experimental.positronic.goal.complete.md)
- [`experimental.positronic.goal.create`](contracts/experimental.positronic.goal.create.md)
- [`experimental.positronic.goal.edit`](contracts/experimental.positronic.goal.edit.md)
- [`experimental.positronic.goal.pause`](contracts/experimental.positronic.goal.pause.md)
- [`experimental.positronic.goal.read`](contracts/experimental.positronic.goal.read.md)
- [`experimental.positronic.goal.resume`](contracts/experimental.positronic.goal.resume.md)
- [`experimental.positronic.heartbeat.clear`](contracts/experimental.positronic.heartbeat.clear.md)
- [`experimental.positronic.heartbeat.get`](contracts/experimental.positronic.heartbeat.get.md)
- [`experimental.positronic.heartbeat.history`](contracts/experimental.positronic.heartbeat.history.md)
- [`experimental.positronic.heartbeat.journalizeDream.configure`](contracts/experimental.positronic.heartbeat.journalizeDream.configure.md)
- [`experimental.positronic.heartbeat.journalizeDream.dispatch`](contracts/experimental.positronic.heartbeat.journalizeDream.dispatch.md)
- [`experimental.positronic.heartbeat.journalizeDream.status`](contracts/experimental.positronic.heartbeat.journalizeDream.status.md)
- [`experimental.positronic.heartbeat.maintenance.configure`](contracts/experimental.positronic.heartbeat.maintenance.configure.md)
- [`experimental.positronic.heartbeat.maintenance.disk`](contracts/experimental.positronic.heartbeat.maintenance.disk.md)
- [`experimental.positronic.heartbeat.maintenance.dispatch`](contracts/experimental.positronic.heartbeat.maintenance.dispatch.md)
- [`experimental.positronic.heartbeat.maintenance.status`](contracts/experimental.positronic.heartbeat.maintenance.status.md)
- [`experimental.positronic.heartbeat.pause`](contracts/experimental.positronic.heartbeat.pause.md)
- [`experimental.positronic.heartbeat.resume`](contracts/experimental.positronic.heartbeat.resume.md)
- [`experimental.positronic.heartbeat.set`](contracts/experimental.positronic.heartbeat.set.md)
- [`experimental.positronic.schedule.approve-shell`](contracts/experimental.positronic.schedule.approve-shell.md)
- [`experimental.positronic.schedule.audit`](contracts/experimental.positronic.schedule.audit.md)
- [`experimental.positronic.schedule.authorization`](contracts/experimental.positronic.schedule.authorization.md)
- [`experimental.positronic.schedule.cancel-v2-run`](contracts/experimental.positronic.schedule.cancel-v2-run.md)
- [`experimental.positronic.schedule.claim-due`](contracts/experimental.positronic.schedule.claim-due.md)
- [`experimental.positronic.schedule.complete-run`](contracts/experimental.positronic.schedule.complete-run.md)
- [`experimental.positronic.schedule.create`](contracts/experimental.positronic.schedule.create.md)
- [`experimental.positronic.schedule.delete`](contracts/experimental.positronic.schedule.delete.md)
- [`experimental.positronic.schedule.due`](contracts/experimental.positronic.schedule.due.md)
- [`experimental.positronic.schedule.get`](contracts/experimental.positronic.schedule.get.md)
- [`experimental.positronic.schedule.history`](contracts/experimental.positronic.schedule.history.md)
- [`experimental.positronic.schedule.list`](contracts/experimental.positronic.schedule.list.md)
- [`experimental.positronic.schedule.pause`](contracts/experimental.positronic.schedule.pause.md)
- [`experimental.positronic.schedule.resume`](contracts/experimental.positronic.schedule.resume.md)
- [`experimental.positronic.schedule.retry-run`](contracts/experimental.positronic.schedule.retry-run.md)
- [`experimental.positronic.schedule.run-count`](contracts/experimental.positronic.schedule.run-count.md)
- [`experimental.positronic.schedule.update-prompt`](contracts/experimental.positronic.schedule.update-prompt.md)
- [`experimental.positronic.schedule.update-shell`](contracts/experimental.positronic.schedule.update-shell.md)

## TUI commands

- [`/goal-workshop`](../../slash-commands/goal-workshop.md)
- [`/goal`](../../slash-commands/goal.md)
- [`/schedule-workshop`](../../slash-commands/schedule-workshop.md)
- [`/schedule-add`](../../slash-commands/schedule-add.md)
- [`/schedule-list`](../../slash-commands/schedule-list.md)
- [`/schedule-pause`](../../slash-commands/schedule-pause.md)
- [`/heartbeat-monitor`](../../slash-commands/heartbeat-monitor.md)
- [`/heartbeat`](../../slash-commands/heartbeat.md)
- [`/activity-panel`](../../slash-commands/activity-panel.md)

See the [CLI](../../cli.md) and [API](../../api.md) inventories for other entry points.
