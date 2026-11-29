# Executor diagnostics and policy (0032)
The `runtime_policy_get`, `runtime_policy_update` and `runtime_policy_operation` tools and `positronic mcp policy` CLI share the host backend. Ed25519 authorization binds the server decision to scope and payload; the bridge token does not grant write access. Revision, backup, receipt and reload protect concurrency and recovery. The `runtime-policy-management` skill guides usage and preserves customizations. Stderr diagnostics publish only constant classifications; jobs display a safe recipe snapshot and VCS retains queryable dry-runs after restart.

[Runtime overview](../README.md) · [MCP contracts](../mcp/mcp-docker.md)
