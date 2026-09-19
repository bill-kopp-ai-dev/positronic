# @positronic/mcp-docker

Docker-first MCP manifest registry and broker for alternative-positronic.

- Registry: `$POSITRONIC_HOME/mcp/registry.json`
- Per-project activation: `<project>/.positronic/mcp.json`
- Container images require a `@sha256:` digest.
- Docker CLI is only invoked by `ContainerBroker`; no shell interpolation is used.

The upstream MCP service receives only containers activated for its current project.
