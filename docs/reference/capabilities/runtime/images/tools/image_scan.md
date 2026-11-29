# `image_scan`

Scan an existing immutable image ID for a registered project and recipe.

Requires the applicable host grant and image association. Scanning neither authorizes nor promotes an image; inspect the request with image_job.

Availability depends on the runner, installed release, configuration, effective tool filters and permissions. Registration in the checkout does not establish readiness in an installed deployment. Dynamic MCP and plugin tools have their own contracts.

Related: [mcp-docker.md](../../mcp/mcp-docker.md) · [Tool index](../../../tools/README.md) · [Surface inventory](../../../../inventory.md).
