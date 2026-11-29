# `/projects-list`

Deterministically lists projects in the active instance's registry without consulting the model or falling back to session context. It accepts no arguments or flags. The response preserves summaries and unreadable capsule entries (`projectRoot` and `issue`); the session's effective selection remains subject to ADR 0007 precedence.

Availability depends on the active TUI route, server release, configuration and permissions. Conversation commands request an action; the agent must still have the necessary tools and authority.

Related contract: [project.md](../capabilities/projects/project.md).

[All slash commands](../slash-commands.md) · [Surface inventory](../inventory.md)
