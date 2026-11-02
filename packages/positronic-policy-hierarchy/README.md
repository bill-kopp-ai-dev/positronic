# @positronic/policy-hierarchy

Scoped policy resolution for alternative-positronic. It evaluates global,
project, workspace, ephemeral session and ephemeral schedule-run grants with
`deny > allow > ask > inherit`, then appends metadata-only audit records to
`$POSITRONIC_HOME/logs/audit.jsonl`.

Schema v2 adds `mcp.trustedCatalogs` as exact `{reference, digest}` entries.
The project must opt in; global and workspace entries, when present, can only
restrict it. This lookup is not yet an MCP invocation gate. The current audit
writer is append-only without rotation or retention.

Schedule grants are carried only through the current Effect run and are not
persisted as project or session rules. Explicit denies still win. See [ADR
0020](../../../../docs/decisions/0020-schedule-run-authorization.md).

The legacy OpenCode `PermissionV1.ask` service calls this package before it
prompts, so `trust: "full"` projects stay non-interactive without weakening
explicit deny rules on that path. `opencode serve` uses `PermissionV2`, whose
integration is pending F1.8. See
[ADR 0011](../../positronic/docs/decisions/0011-policy-hierarchy.md).
