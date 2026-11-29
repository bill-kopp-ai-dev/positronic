# `runtime_policy_get`

Read effective host executor policy and revision for a selected scope.

Requires policy access. Persisted and loaded revisions are separate; discovery does not itself grant mutation.

Availability depends on the runner, installed release, configuration, effective tool filters and permissions. Registration in the checkout does not establish readiness in an installed deployment. Dynamic MCP and plugin tools have their own contracts.

Related: [mcp-docker.md](../../mcp/mcp-docker.md) · [Tool index](../../../tools/README.md) · [Surface inventory](../../../../inventory.md).
