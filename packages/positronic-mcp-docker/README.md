# @positronic/mcp-docker

Docker MCP integration for alternative-positronic. Positronic manages local
images through a v2 inventory, with explicit activation and Global/Local scope.

- Inventory: `$POSITRONIC_HOME/mcp/registry.json` (`schemaVersion: 2`).
- Global server configuration: `$POSITRONIC_HOME/mcp/servers/<id>.json`.
- Local server configuration: `<project>/.positronic/mcp/servers/<id>.json`.
- Local images are pinned by full `sha256:` image ID. Pinned repository images
  use a `@sha256:` reference. New installations start disabled.
- The managed runtime uses `docker run --pull=never` for configured servers.
- The Docker MCP adapter invokes short `docker mcp` catalog and profile
  commands with bounded output, timeout and argv arrays; these are separate
  from the managed server execution path.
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

The upstream MCP service receives only activated and configured servers available
to the current project. Docker catalog/profile reconciliation does not make a
server available to the agent.
