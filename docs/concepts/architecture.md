# Architecture

Positronic is an agent environment built on a selectively maintained OpenCode fork. It is designed for a persistent agent that can work across projects, retain context, and perform authorized work on a trusted Linux host. The operator interacts with the agent through a terminal interface and the configured server.

## Runtime

`opencode serve` is the server authority for sessions and Positronic services. The normal TUI composer uses the Session V2 runtime; some operations, including interactive shell, server slash commands and interruption, still use legacy APIs. The TUI connects to the configured server, so its checkout version alone does not identify the server or installation in use.

Native execution on Linux is the project direction. A native build, installer and user service exist, but their presence does not establish general release qualification. Existing installations may instead run the agent in a container. Managed MCP servers and Percival continue to use Docker. Identify the actual deployment before changing or recovering it.

```text
Operator → TUI → opencode serve → sessions, models and tools
                       │
                       ├── projects, identity and policy
                       ├── journal, memory and Dream
                       ├── goals, schedules and heartbeat
                       └── managed MCP servers → Docker Engine → containers
```

The server exposes Positronic HTTP operations under `/experimental/positronic/`. Availability, authentication and authorization depend on the running server and its configuration. See the [operator and trust model](security-and-trust.md) before exposing it or granting access.

## Context and capabilities

- **Identity and projects:** global `AGENTS.md`, `SOUL.md` and `USER.md` provide persistent agent context. A project capsule adds project-specific context and policy. A session's selected project is distinct from the operator's global selection.
- **Journal and memory:** journals record notes by global or project scope. Global Memory stores authorized evidence across projects; Graphify is the default backend and SQLite is an explicit alternative. Dream can consolidate authorized sources when enabled.
- **Goals and routines:** a goal belongs to a session. Schedules persist work for later execution. The optional heartbeat runs a recurring instruction in its own global session.
- **Skills and MCP:** skills provide reusable agent instructions. Managed MCP servers run in containers and are subject to configuration, activation, tool and policy checks.

These capabilities have different scopes and permissions. A capability's presence in the code does not guarantee it is enabled, available to a particular session, or qualified in an installed release. See the [capability reference](../reference/capabilities/README.md) and [slash commands](../reference/slash-commands.md).

## Storage

By default, `POSITRONIC_HOME` is `$HOME/.positronic`. It holds global identity, journals, memory and other operational state. The native installer and development launcher isolate upstream runtime state under `runtime/`. Registered projects normally reside under `$POSITRONIC_PROJECTS/Projects/<name>/`, with `$HOME` as the default `POSITRONIC_PROJECTS`. A project has a `.positronic/` capsule; project journal notes reside under the Positronic home.

Global memory belongs to the server's home. Legacy project graphs and Dream checkpoints are not automatically imported. Storage paths and configuration can vary by deployment; preserve existing state and verify the active configuration before changing files or restoring a backup.

## Source organization

The monorepo composes the application and capability packages under `packages/`. The project incorporates OpenCode changes selectively and records source provenance under `positronic/upstream/`.
