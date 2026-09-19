# @positronic/global-agent

Builds the central agent's system-context payload:

- `$POSITRONIC_HOME/identity/SOUL.md` for agent identity
- `$POSITRONIC_HOME/identity/USER.md` for operator preferences
- Compact metadata for every registered project
- The active project's capsule instructions when exactly one project is open

Identity files are intentionally read on every `context()` call, so changing
`SOUL.md` takes effect on the next provider turn without restarting `opencode
serve`. Operator edits through `PUT /experimental/positronic/agent/identity`
retain the prior SOUL revision in `$POSITRONIC_HOME/identity/versions/`.

`opencode token create|list|revoke` manages hashed bearer tokens for remote
`opencode serve` access. Bearer access is rate limited and recorded as
metadata-only events in the Positronic audit log. See
[ADR 0017](../../../../positronic/docs/decisions/0017-global-agent-runtime.md).
