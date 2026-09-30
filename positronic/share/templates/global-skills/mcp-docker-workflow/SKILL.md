---
name: mcp-docker-workflow
description: Inspect and operate Positronic MCP definitions and Docker MCP Catalog profiles when the corresponding CLI commands are installed and verified.
---

# Docker MCP workflow

Check `docker mcp --help` and `positronic mcp --help` on the target host before
using a command. The F2.1 `registry`, `activate`, `pull`, `up`, `down`, `logs`
and `containers` commands refer to legacy manifests and containers. They are
not aliases for Gateway catalog or profile commands.

## Catalog and profile workflow

When the F5 catalog/profile commands are available, inspect the catalog,
server origin, local image digest, Docker profile and enabled tools before
requesting activation. A catalog URI or tag is not an image digest. Require a
versioned catalog reference and verified content digest. Reject `:latest` for
agent trust. Remote servers require a separate approved policy; do not infer
an image digest for them.

Profiles under `$POSITRONIC_HOME/mcp/profiles/` and a project's
`.positronic/mcp/profiles/` are Positronic specifications. Docker stores its
own effective profile per project. Do not edit an unrelated Docker profile.
Adding a trusted catalog never installs skills or activates servers.

Only the operator can activate or deactivate a profile, pull or publish a
catalog, change enabled tools or change `policy.mcp.trustedCatalogs`. Agent
invocation requires the code gate on both discovery and call, an active
profile, a verified catalog identity and an enabled tool. `trust: full` and
these instructions alone grant no exception. If the gate cannot prove a
server's origin, stop and report the reason.

The Gateway owns its containers. Do not use F2.1 `down`, `logs` or
`containers` against Gateway containers and do not assume they have
`positronic.mcp` labels. OAuth credentials can be shared between Docker
profiles on one host.

Read `docker mcp profile show <id> --format json` and inspect each server's
`tools` field to verify the result. `docker mcp profile tools <id>` requires a
mutation flag and is not a read command. `docker mcp gateway run --profile <id>` is a long lived
stdio process and must not be subject to a short command timeout. Direct
`docker mcp tools call` and manually started Gateways bypass Positronic's
agent policy and audit.
