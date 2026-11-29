# `runtime_capabilities`

Discover host executor targets, applicable grants and recoverable request IDs.

Accepts optional project, refresh and offset. Discovery does not probe Docker Engine health or prove remote authentication.

Availability depends on the runner, installed release, configuration, effective tool filters and permissions. Registration in the checkout does not establish readiness in an installed deployment. Dynamic MCP and plugin tools have their own contracts.

Related: [mcp-docker.md](../mcp/mcp-docker.md) · [Tool index](../../tools/README.md) · [Surface inventory](../../../inventory.md).
