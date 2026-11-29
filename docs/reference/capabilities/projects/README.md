# Projects and files

Projects provide a registry and session placement. File tools operate with their own Location and permission checks.

Availability depends on the installed release, runner, configuration and effective permissions. [Interface inventory](../../inventory.md).

The next-session target on Home, the active conversation binding and the persisted operator selection are distinct project states.

## Namespace and overview references

- [project](project.md)

## Agent tools

- [`apply_patch`](tools/apply_patch.md)
- [`edit`](tools/edit.md)
- [`glob`](tools/glob.md)
- [`grep`](tools/grep.md)
- [`read`](tools/read.md)
- [`write`](tools/write.md)

## Individual service contracts

- [`experimental.positronic.project.clone.analyze`](contracts/experimental.positronic.project.clone.analyze.md)
- [`experimental.positronic.project.clone`](contracts/experimental.positronic.project.clone.md)
- [`experimental.positronic.project.close`](contracts/experimental.positronic.project.close.md)
- [`experimental.positronic.project.create`](contracts/experimental.positronic.project.create.md)
- [`experimental.positronic.project.delete`](contracts/experimental.positronic.project.delete.md)
- [`experimental.positronic.project.file.read`](contracts/experimental.positronic.project.file.read.md)
- [`experimental.positronic.project.file.write`](contracts/experimental.positronic.project.file.write.md)
- [`experimental.positronic.project.info`](contracts/experimental.positronic.project.info.md)
- [`experimental.positronic.project.list`](contracts/experimental.positronic.project.list.md)
- [`experimental.positronic.project.list.orphans`](contracts/experimental.positronic.project.list.orphans.md)
- [`experimental.positronic.project.open`](contracts/experimental.positronic.project.open.md)
- [`experimental.positronic.project.tree`](contracts/experimental.positronic.project.tree.md)

## TUI commands

- [`/projects-navigator`](../../slash-commands/projects-navigator.md)
- [`/projects-list`](../../slash-commands/projects-list.md)
- [`/project-open`](../../slash-commands/project-open.md)
- [`/project-close`](../../slash-commands/project-close.md)
- [`/project-create`](../../slash-commands/project-create.md)
- [`/projects-clone`](../../slash-commands/projects-clone.md)
- [`/project-delete`](../../slash-commands/project-delete.md)

See the [CLI](../../cli.md) and [API](../../api.md) inventories for other entry points.
