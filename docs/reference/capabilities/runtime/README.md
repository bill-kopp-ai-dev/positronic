# Runtime and host operations

Managed MCP, host policy, VCS, image maintenance and deployment have separate authorities and readiness conditions.

Availability depends on the installed release, runner, configuration and effective permissions. [Interface inventory](../../inventory.md).

## Topics

- [Managed MCP](mcp/README.md)
- [VCS operations](vcs/README.md)
- [Image maintenance](images/README.md)
- [Permissions and host policy](policy/README.md)
- [Deployment operations](deployment/README.md)

## Agent tools

- [`runtime_capabilities`](tools/runtime_capabilities.md)

## Individual service contracts

- [`experimental.positronic.mcp.runtime.discover`](contracts/experimental.positronic.mcp.runtime.discover.md)
- [`experimental.positronic.mcp.runtime.tools`](contracts/experimental.positronic.mcp.runtime.tools.md)

## TUI commands

- [`/mcp-navigator`](../../slash-commands/mcp-navigator.md)
- [`/mcps`](../../slash-commands/mcps.md)

See the [CLI](../../cli.md) and [API](../../api.md) inventories for other entry points.
