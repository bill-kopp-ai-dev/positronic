# `/projects-navigator`

Opens the project navigator, the main way to view, open and close projects. This is not a conversation command: the panel opens directly. The list first highlights the route's effective selection: the conversation binding in Chat or the explicit next-session target on Home. The operator's persisted global selection appears in its own section; the cursor only inspects.

In Chat, Enter first binds the project to the conversation and only then opens the same project in the global selection. On Home, a confirmed global open is reflected in the local target. If one step succeeds and the next fails, the panel shows the partial result and allows reconciliation or retry only of what has not yet been confirmed.

Shortcut: `ctrl+shift+p`

Availability depends on the active TUI route, server release, configuration and permissions. Conversation commands request an action; the agent must still have the necessary tools and authority.

Related contract: [project.md](../capabilities/projects/project.md).

[All slash commands](../slash-commands.md) · [Surface inventory](../inventory.md)
