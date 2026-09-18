# @positronic/global-agent

Builds the central agent's system context on every provider turn:

- `$POSITRONIC_HOME/identity/SOUL.md` for agent identity
- `$POSITRONIC_HOME/identity/USER.md` for operator preferences
- Compact metadata for every registered project
- The active project's capsule instructions when exactly one project is open

Identity files are intentionally read on every call. F2 can add file watching
without changing the system-context contract. See
[ADR 0012](../../../../docs/decisions/0012-global-agent.md).
