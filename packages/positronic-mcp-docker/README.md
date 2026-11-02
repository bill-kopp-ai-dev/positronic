# @positronic/mcp-docker

Docker MCP integration for alternative-positronic. Positronic manages local
images through a v2 inventory, with explicit activation and Global/Local scope.

- Inventory: `$POSITRONIC_HOME/mcp/registry.json` (`schemaVersion: 2`).
- Global server configuration: `$POSITRONIC_HOME/mcp/servers/<id>.json`.
- Local server configuration: `<project>/.positronic/mcp/servers/<id>.json`.
- Local images are pinned by full `sha256:` image ID. Pinned repository images
  use a `@sha256:` reference. New installations start disabled.
- The managed runtime uses `docker run --pull=never` for configured servers.
- MCP app metadata comes from the curated PBLabs index, read from a local,
  byte-pinned checkout. The Docker MCP Catalog, Docker Desktop and the
  `docker mcp` CLI are not part of this agent. See
  [ADR 0052](../../positronic/docs/decisions/0052-pblabs-mcp-index-as-metadata-source.md).
- The index contract is environment-based:
  `POSITRONIC_MCP_INDEX_ROOT` (absolute path to the checkout) and
  `POSITRONIC_MCP_INDEX_SHA256` (sha256 of `public/catalog.json`).
- Reading the index is read-only. It never pulls an image, never mutates the
  Docker Engine and never authorizes an installation. The exact OCI repository
  digest in `server.json` stays the canonical identity of the installable
  artifact.

The upstream MCP service receives only activated and configured servers available
to the current project. Reading the index does not make a server available to
the agent.

## Scope transitions and recovery

Use `/mcp` → **Switch to Global/Local** or **Manage allowed projects**. Both
actions preview the selected projects, source profile, network, tools, mounts,
activation and expected availability. Sharing mounted paths requires an explicit
choice for each destination. The Global transition also requires the server ID.
The operator credential is required for preview and apply.

The CLI exposes the same two-step service. For example, run
`mcp server scope notes local 3 --project <project-key>` to print a preview.
Review it, then repeat the command with `--preview-token <token>` and
`--idempotency-key <unique-key>`. Use `--source-project <key>` when local
profiles differ, `--reuse-mounts` only after reviewing their paths in the
preview, and `--draft` to save an incomplete destination deactivated. The
`mcp server projects` command uses the same flags for a server already Local.
Its `--project` arguments describe the complete intended set.

Each committed transition reports a private snapshot directory. The snapshot
contains a `manifest.json` and the original inventory/profile files; it does
not contain mounted data or images. A transition with journal state
`preparing` or `failed` denies the server's tools until recovery. Inspect the
snapshot, then run `mcp server recover-transition <id> <snapshot> <revision>
--confirm <id>` to restore the previous scope. Snapshots are retained until
an operator removes them under a future retention policy.
