# `/agent-stats`

Opens the read-only Agent Stats panel. The `1 Agent`, `2 MCP` and `3 Projects` tabs show agent memory consumption, visible MCP instances and the project inventory. No key sends a prompt or changes the session project. `Enter` measures only the selected project. `Space` pauses sampling on the Agent or MCP tab. `Esc` returns to the originating route. Kernel peak and sampled maximum are different numbers; a missing metric appears as `—`. Availability and metrics depend on the installed release.

Availability depends on the active TUI route, server release, configuration and permissions. Conversation commands request an action; the agent must still have the necessary tools and authority.

Related contract: [agent.md](../capabilities/agent/agent.md).

[All slash commands](../slash-commands.md) · [Surface inventory](../inventory.md)
