# `deployment_status`

Inspect or reconcile a prior deployment request using requestId and action.

Requires access to the original request and controller. Reconciliation signals the controller without resubmitting a switch; general deployment qualification remains open.

Availability depends on the runner, installed release, configuration, effective tool filters and permissions. Registration in the checkout does not establish readiness in an installed deployment. Dynamic MCP and plugin tools have their own contracts.

Related: [mcp-docker.md](../../mcp/mcp-docker.md) · [Tool index](../../../tools/README.md) · [Surface inventory](../../../../inventory.md).
