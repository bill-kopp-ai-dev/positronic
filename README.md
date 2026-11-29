# Positronic

Positronic is a persistent Linux agent built on OpenCode. It works across projects and provides a journal, global memory, skills, session goals, durable schedules, and a global heartbeat. The terminal UI connects to the configured `opencode serve` instance, which owns session state.

The native build and installation guide targets Linux x86-64. Managed MCP servers run in Docker. A standalone native installation can run without Docker when it has no Docker MCP dependencies or pending Docker ownership state. Feature availability depends on the installed build, configuration, and permissions.

## Get started

- [Requirements](docs/getting-started/requirements.md)
- [Build and install from source](docs/getting-started/installation.md)
- [Start your first session](docs/getting-started/first-session.md)
- [Configure the agent](docs/guides/configuration.md)
- [Security and trust](docs/concepts/security-and-trust.md)

## Documentation and release

- [Public documentation](docs/README.md)
- [Interface inventory](docs/reference/inventory.md)
- [Capabilities by domain](docs/reference/capabilities/README.md)
- [TUI slash commands](docs/reference/slash-commands.md), [CLI](docs/reference/cli.md), and [HTTP APIs](docs/reference/api.md)
- [Legacy OCI recovery](docs/legacy/docker-p6-recovery.md)

**0.1.1** is the first public release target. The release notes describe the prepared changes, qualification status, and relationship to OpenCode. The fork retains a pinned OpenCode source commit and uses selective backports and adaptations. OpenCode v2.4.1 served as the reference for the November refactor evaluation. [Release notes](docs/reference/realease/0.1.1.md)

## Development

The monorepo keeps the application and workspaces in `packages/`. Build and runtime support live in `positronic/`, development records in `positronic/docs/`, and upstream provenance in `positronic/upstream/`. Use Bun **1.4.2** for checkout work. [Contributing](CONTRIBUTING.md) · [Agent instructions](AGENTS.md) · [Test guide](TEST-GUIDE.md)

[Português](README.br.md) · [Español](README.es.md) · [MIT license](LICENSE)
