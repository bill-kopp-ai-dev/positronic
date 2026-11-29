# VCS publishing (0031)
The `positronic mcp vcs` CLI uses host policy independent of Docker recipes, with exact existing refs, fast-forward commits, CAS, isolated hooks without secrets and immutable durable receipts. Status observes the remote; retries and reconciliation do not repeat uncertain effects. SSH stays on the host. The implementation is opt-in and requires fast-forward publication. The API's presence does not establish deployment.

`vcs_preflight` and `positronic mcp vcs preflight` inspect target commit and host requirements without running checks or probing the remote. `ready` does not guarantee publication. Reading requires a grant and permission per project/repository/ref; an older executor may not offer the operation. `runtime_policy_get` exposes `checksSummary` and selectable alternatives without changing policy. Durable failures preserve optional diagnostics and are recovered through the original request. Availability depends on the configured executor and grants.

[Runtime overview](../README.md) · [MCP contracts](../mcp/mcp-docker.md)
