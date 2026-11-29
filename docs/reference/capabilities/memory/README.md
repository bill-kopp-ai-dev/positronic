# Journal, Memory and Dream

Journal records notes, Memory manages global evidence, and Dream performs separately opted-in processing. Their authorization and lifecycle differ.

Availability depends on the installed release, runner, configuration and effective permissions. [Interface inventory](../../inventory.md).

## Namespace and overview references

- [dream](dream.md)
- [journal](journal.md)
- [memory](memory.md)

## Agent tools

- [`journal_append`](tools/journal_append.md)
- [`journal_operation`](tools/journal_operation.md)
- [`journal_read`](tools/journal_read.md)
- [`journal_request`](tools/journal_request.md)
- [`journal_update`](tools/journal_update.md)
- [`memory_retrieve`](tools/memory_retrieve.md)
- [`memory_traverse`](tools/memory_traverse.md)
- [`memory_upsert`](tools/memory_upsert.md)

## Individual service contracts

- [`experimental.positronic.dream.init`](contracts/experimental.positronic.dream.init.md)
- [`experimental.positronic.dream.run.get`](contracts/experimental.positronic.dream.run.get.md)
- [`experimental.positronic.dream.run`](contracts/experimental.positronic.dream.run.md)
- [`experimental.positronic.dream.runs`](contracts/experimental.positronic.dream.runs.md)
- [`experimental.positronic.dream.settings`](contracts/experimental.positronic.dream.settings.md)
- [`experimental.positronic.dream.status`](contracts/experimental.positronic.dream.status.md)
- [`experimental.positronic.dream.submit`](contracts/experimental.positronic.dream.submit.md)
- [`experimental.positronic.memory.delete`](contracts/experimental.positronic.memory.delete.md)
- [`experimental.positronic.memory.explorer`](contracts/experimental.positronic.memory.explorer.md)
- [`experimental.positronic.memory.get`](contracts/experimental.positronic.memory.get.md)
- [`experimental.positronic.memory.match`](contracts/experimental.positronic.memory.match.md)
- [`experimental.positronic.memory.navigator.status`](contracts/experimental.positronic.memory.navigator.status.md)
- [`experimental.positronic.memory.query`](contracts/experimental.positronic.memory.query.md)
- [`experimental.positronic.memory.recall`](contracts/experimental.positronic.memory.recall.md)
- [`experimental.positronic.memory.restore`](contracts/experimental.positronic.memory.restore.md)
- [`experimental.positronic.memory.suppressions`](contracts/experimental.positronic.memory.suppressions.md)
- [`experimental.positronic.memory.traverse`](contracts/experimental.positronic.memory.traverse.md)
- [`experimental.positronic.memory.upsert`](contracts/experimental.positronic.memory.upsert.md)
- [`experimental.positronic.project.journal.note.append`](contracts/experimental.positronic.project.journal.note.append.md)
- [`experimental.positronic.project.journal.note.delete`](contracts/experimental.positronic.project.journal.note.delete.md)
- [`experimental.positronic.project.journal.note.history`](contracts/experimental.positronic.project.journal.note.history.md)
- [`experimental.positronic.project.journal.note.index`](contracts/experimental.positronic.project.journal.note.index.md)
- [`experimental.positronic.project.journal.note.list`](contracts/experimental.positronic.project.journal.note.list.md)
- [`experimental.positronic.project.journal.note.operation`](contracts/experimental.positronic.project.journal.note.operation.md)
- [`experimental.positronic.project.journal.note.read`](contracts/experimental.positronic.project.journal.note.read.md)
- [`experimental.positronic.project.journal.note.request`](contracts/experimental.positronic.project.journal.note.request.md)
- [`experimental.positronic.project.journal.note.search`](contracts/experimental.positronic.project.journal.note.search.md)
- [`experimental.positronic.project.journal.note.update`](contracts/experimental.positronic.project.journal.note.update.md)
- [`experimental.positronic.project.journal.reconcile`](contracts/experimental.positronic.project.journal.reconcile.md)
- [`experimental.positronic.project.journal.source.commit`](contracts/experimental.positronic.project.journal.source.commit.md)
- [`experimental.positronic.project.journal.source.retract`](contracts/experimental.positronic.project.journal.source.retract.md)
- [`experimental.positronic.project.journal.storage.stats`](contracts/experimental.positronic.project.journal.storage.stats.md)

## TUI commands

- [`/journal-navigator`](../../slash-commands/journal-navigator.md)
- [`/journal-add`](../../slash-commands/journal-add.md)
- [`/journal-read`](../../slash-commands/journal-read.md)
- [`/memory-care`](../../slash-commands/memory-care.md)
- [`/memory-navigator`](../../slash-commands/memory-navigator.md)

See the [CLI](../../cli.md) and [API](../../api.md) inventories for other entry points.
