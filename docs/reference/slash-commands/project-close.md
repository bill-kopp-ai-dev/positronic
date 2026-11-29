# `/project-close`

Closes the current effective selection. In an open session, it records an explicit durable selection (`global`) on the same `sessionID`, retaining history and HOME location; on Home, it only clears the next session's target. The command accepts no arguments and does not delete the operator's persisted global selection. Closing is not reversed by fallback to that selection.

Availability depends on the active TUI route, server release, configuration and permissions. Conversation commands request an action; the agent must still have the necessary tools and authority.

Related contract: [project.md](../capabilities/projects/project.md).

[All slash commands](../slash-commands.md) · [Surface inventory](../inventory.md)
