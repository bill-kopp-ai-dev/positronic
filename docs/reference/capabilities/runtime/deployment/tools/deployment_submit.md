# `deployment_submit`

Submit an authorized deployment update with target, candidate and previous release.

Requires the configured deployment controller, applicable authority and a durable call. An uncertain response is reconciled using the original request. Controller and rollback are not generally qualified.

Availability depends on the runner, installed release, configuration, effective tool filters and permissions. Registration in the checkout does not establish readiness in an installed deployment. Dynamic MCP and plugin tools have their own contracts.

Related: [mcp-docker.md](../../mcp/mcp-docker.md) · [Tool index](../../../tools/README.md) · [Surface inventory](../../../../inventory.md).
