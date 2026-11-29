# `/project-open`

Deterministically opens a project by name, key or absolute path in the local operator interface. Ordinary HTTP attach is refused; the model is not given a tool for this mutation. The response separates confirmation of the operator's persisted selection from authorized Journal reading. The effective selection of a session already associated with another capsule may remain different.

Example: `/project-open my-project`

With an open session, the selection is sent for the current `sessionID` with an expected revision and an idempotent request ID. History stays in the same session and the effective location changes only after durable confirmation. If the session is busy, the revision is stale or the capsule unavailable, the command preserves the text for retry and shows the error; it does not report success based on the submitted name. If placement is confirmed but the capsule becomes unavailable, or Journal fails after commit, the TUI reports the partial result without undoing the selection. On Home, the command prepares the next session's target and does not write the global selection; that deliberate write occurs when confirming Enter in the Navigator.

Availability depends on the active TUI route, server release, configuration and permissions. Conversation commands request an action; the agent must still have the necessary tools and authority.

Related contract: [project.md](../capabilities/projects/project.md).

[All slash commands](../slash-commands.md) · [Surface inventory](../inventory.md)
