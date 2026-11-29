# Command-line interfaces

Use `positronic --help` and `positronic <command> --help` against the selected installation for exact syntax, flags and supported subcommands. The launcher and underlying executable may differ between native and OCI deployments. This map identifies command families in the checkout; it does not qualify an installed release or grant access.

| Command family | Purpose and related contracts | Conditions |
|---|---|---|
| Default TUI, `attach`, `serve`, `run`, `session` | Launch or attach a client, serve requests, run prompts and manage sessions. See [slash commands](slash-commands.md). | Server endpoint, client version, authentication and model/provider configuration as applicable. |
| `projects` | Project registry, open/close, creation, cloning and metadata. [Projects](capabilities/projects/project.md). | Registry access, project policy and local operator authority for mutations. Deletion is destructive. |
| `journal` | Note operations and projection repair. [Journal](capabilities/memory/journal.md). | Journal opt-in, target authorization and operation-specific grants. |
| `memory`, `dream` | Global graph and Dream status and operations. [Memory](capabilities/memory/memory.md), [Dream](capabilities/memory/dream.md). | Memory backend and authorized evidence; Dream requires opt-in. |
| `goal`, `schedule` | Goal lifecycle and durable schedule operations. [Goal](capabilities/automation/goal.md), [schedule](capabilities/automation/schedule.md). | Applicable session and permissions; fixed shell execution requires its authorization. V2 schedule pilot remains limited. |
| `heartbeat` | Configure and inspect the global heartbeat and optional maintenance. [Heartbeat](capabilities/automation/heartbeat.md). | Explicit setup, authorization and any task-specific opt-in. |
| `skill`, `skill-workshop` | List, inspect and manage installed skills and proposals. [Skills](capabilities/skills/skills.md), [Workshop](capabilities/skills/workshop.md). | Scope, project and global-mutation protections apply. |
| `mcp-docker` | Manage MCP servers, index, VCS bridge, image maintenance and host policy. [MCP](capabilities/runtime/mcp/mcp-docker.md). | Positronic launcher aliases may expose this as `mcp`; verify help. Engine, managed service, host executor, scope and grants vary by operation. |
| `token` | Manage server tokens. | Local authority and server authentication configuration. Treat credentials as secrets. |
| `models`, `providers`, `agent`, `stats` | Inspect or manage provider, model, agent and usage-related configuration. | Available providers, credentials and effective configuration determine results. |
| `export`, `import`, `github`, `pr`, `acp`, `web` | Session interchange and optional integrations. | External service, credentials, network and explicit authorization where applicable. |
| `debug`, `db`, `generate`, `upgrade`, `uninstall`, `plugin` | Maintenance, development and installation operations. | Inspect help and side effects before use; availability is release-specific. |

Use the exact command and subcommand help for options, operation identifiers and output. A successful command or service discovery does not establish MCP handshake or the health of an external backend.
