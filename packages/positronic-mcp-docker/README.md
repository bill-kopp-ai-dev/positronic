# @positronic/mcp-docker

Docker MCP integration for alternative-positronic. F2.1 broker compatibility
remains active while F5 catalog and Gateway support is implemented.

- Registry: `$POSITRONIC_HOME/mcp/registry.json`
- Per-project activation: `<project>/.positronic/mcp.json`
- Container images require a `@sha256:` digest.
- Legacy Docker CLI commands are invoked by `ContainerBroker`; the F5 adapter
  invokes short `docker mcp` commands with bounded output, timeout and argv
  arrays. Gateway stdio is not run through this adapter.
- F5 profile specifications use schema v2 under global or project
  `mcp/profiles/<name>.json`. `profilePreview` composes them with local server
  precedence and a stable per-project Docker profile prefix. `profileValidate`
  checks exact installed catalog digest, local image digest and tool names.
  `profileReconcile` creates an immutable Docker profile for the composed
  configuration, starts with all server tools disabled, enables only listed
  tools, checks Docker's resulting JSON, then atomically writes a project
  ownership marker. A failed reconciliation attempts to remove the new profile
  and preserves the prior marker; it reports cleanup failure. These actions
  write an audit decision before Docker mutation.
- Verified against Docker MCP plugin v0.43.3: catalog listing uses
  `docker mcp catalog list`; catalog digests are emitted as bare hex;
  `profile tools` is mutating only. The CLI exposes `mcp catalog verify`
  and `mcp profile validate` for read-only checks. `mcp catalog show` returns
  compact installed metadata; `mcp catalog servers` lists its servers.
- Adding a server to a Docker profile enables all tools by default
  (`tools: null`). The reconciler calls `--disable-all` and then explicitly
  enables each listed tool. The Gateway may also add internal
  management tools when Docker's `dynamic-tools` feature is enabled; these
  must be filtered before agent discovery and invocation.

The upstream MCP service receives only containers activated for its current project.
The F5 Gateway agent gate, invocation audit and migration are pending; a v2
activation is not yet injected into upstream MCP. Reconciliation alone does
not make a server available to the agent.
