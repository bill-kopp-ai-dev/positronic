# @positronic/policy-hierarchy

Scoped policy resolution for alternative-positronic. It evaluates global,
project, workspace, and ephemeral session policy with `deny > allow > ask >
inherit`, then appends metadata-only audit records to
`$POSITRONIC_HOME/logs/audit.jsonl`.

The legacy OpenCode `PermissionV1.ask` service calls this package before it
prompts, so `trust: "full"` projects stay non-interactive without weakening
explicit deny rules on that path. `opencode serve` uses `PermissionV2`, whose
integration is pending F1.8. See
[ADR 0011](../../../../docs/decisions/0011-policy-hierarchy.md).
