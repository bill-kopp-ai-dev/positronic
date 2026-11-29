# Agent and execution

Agent identity, shell, delegation, web and interaction tools depend on the active runner, configuration and permissions.

Availability depends on the installed release, runner, configuration and effective permissions. [Interface inventory](../../inventory.md).

## Namespace and overview references

- [agent](agent.md)

## Agent tools

- [`bash`](tools/bash.md)
- [`execute`](tools/execute.md)
- [`invalid`](tools/invalid.md)
- [`lsp`](tools/lsp.md)
- [`plan_exit`](tools/plan_exit.md)
- [`question`](tools/question.md)
- [`shell_job`](tools/shell_job.md)
- [`shell_job_cancel`](tools/shell_job_cancel.md)
- [`task`](tools/task.md)
- [`task_wait`](tools/task_wait.md)
- [`todowrite`](tools/todowrite.md)
- [`webfetch`](tools/webfetch.md)
- [`websearch`](tools/websearch.md)

## Individual service contracts

- [`experimental.positronic.agent.harness.edit`](contracts/experimental.positronic.agent.harness.edit.md)
- [`experimental.positronic.agent.harness.read`](contracts/experimental.positronic.agent.harness.read.md)
- [`experimental.positronic.agent.identity.edit`](contracts/experimental.positronic.agent.identity.edit.md)
- [`experimental.positronic.agent.identity.read`](contracts/experimental.positronic.agent.identity.read.md)

## TUI commands

- [`/agent-harness`](../../slash-commands/agent-harness.md)
- [`/agent-stats`](../../slash-commands/agent-stats.md)
- [`/agents`](../../slash-commands/agents.md)
- [`/models`](../../slash-commands/models.md)
- [`/variants`](../../slash-commands/variants.md)

See the [CLI](../../cli.md) and [API](../../api.md) inventories for other entry points.
