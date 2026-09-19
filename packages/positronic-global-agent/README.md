# @positronic/global-agent

Builds the central agent's system-context payload:

- `$POSITRONIC_HOME/identity/SOUL.md` for agent identity
- `$POSITRONIC_HOME/identity/USER.md` for operator preferences
- Compact metadata for every registered project
- The active project's capsule instructions when exactly one project is open

Identity files are intentionally read on every `context()` call. The builder is
not yet registered as a Context Source in the V2 runtime used by `opencode
serve`; that integration is F1.8. F2 can add file watching without changing
the system-context contract. See
[ADR 0012](../../../../docs/decisions/0012-global-agent.md).
