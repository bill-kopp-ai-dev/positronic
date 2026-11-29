# Managed MCP

Managed servers use Docker and require configured server, Engine, authorization and a successful handshake.

Availability depends on the installed release, runner, configuration and effective permissions. [Interface inventory](../../../inventory.md).

## Namespace and overview references

- [mcp-docker](mcp-docker.md)

## Individual service contracts

- [`experimental.positronic.mcp.index.list`](contracts/experimental.positronic.mcp.index.list.md)
- [`experimental.positronic.mcp.index.lock`](contracts/experimental.positronic.mcp.index.lock.md)
- [`experimental.positronic.mcp.index.show`](contracts/experimental.positronic.mcp.index.show.md)
- [`experimental.positronic.mcp.index.snapshot`](contracts/experimental.positronic.mcp.index.snapshot.md)
- [`experimental.positronic.mcp.index.verify`](contracts/experimental.positronic.mcp.index.verify.md)
- [`experimental.positronic.mcp.server.manage`](contracts/experimental.positronic.mcp.server.manage.md)

## TUI commands

- [`/mcp-navigator`](../../../slash-commands/mcp-navigator.md)
- [`/mcps`](../../../slash-commands/mcps.md)

See the [CLI](../../../cli.md) and [API](../../../api.md) inventories for other entry points.
