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

## Approved acquisition and runtime policy

`positronic mcp index lock` writes the private `mcp/capabilities.lock` from the
approved pinned index. It contains the index snapshot, metadata hashes, version,
platform and exact OCI digest, without configuration or secrets. Index inspection
and lock generation never pull images.

Acquire with `positronic mcp server acquire <app-id>`, then register the acquired
artifact with `positronic mcp server install-index <server-id> <app-id>`. The latter
starts disabled. `update-image <id> <repository@sha256:…> <revision>` consumes the
same authorization and CAS checks. Runtime always uses `--pull=never`. Replacing
the lock revokes removed repository digests for subsequent calls/resolution.
Local images require a separate explicit authorization, including existing
installations. Read `positronic mcp server local-images`, then run
`positronic mcp server authorize-local sha256:<64-lowercase-hex> <authorization-revision>`.
The Engine must confirm the exact full ID; tags and abbreviated IDs are rejected.
The private `mcp/local-image-authorizations.json` records IDs, timestamps and a
CAS revision. It contains no configuration, secrets or approval of other images.
`install-local` and `update-image` consume this authorization. Remove an entry
with `revoke-local <full-image-id> <authorization-revision>`; revocation works
even if the image is missing. Activation, restore, discovery, resolution and
calls recheck approval. Deactivation and deletion remain available for cleanup;
revocation does not terminate an already running request or container.

Runtime and discovery commands drop all Linux capabilities and apply
`no-new-privileges`. Network defaults to `none`; explicitly select `bridge` when
the workload requires internet access. Host networking is rejected. Existing
containers acquire the new flags only after an authorized release/reconciliation.

`configure ... --resources <json-file>` optionally sets per-container
`memoryMiB`, `cpus`, `cpuShares`, `pidsLimit` and `readOnly`. Memory is a hard
limit with the same memory+swap limit (no additional swap); CPU shares are
relative priority, while `cpus` is a quota. No workload limit or read-only
rootfs is inferred for an MCP. Qualify each profile before use and count all
effective instances across project connections. Runtime and draft discovery use
the same saved profile. Omitted resources preserve the profile during TUI/CLI
setup edits; `{}` explicitly clears it. Scope transitions and backups preserve
profiles. The KVM 4 starting budget and qualification limits live in the plan.

Use `configure ... --request-policy <json-file> --permissions <json-file>` to set
profiles. Timeouts are milliseconds; each profile has `idleMs` and `totalMs`.
`requestPolicy` accepts `discovery`, `read`, `tool`, and `tools.<tool-name>`.
Defaults are discovery 30s/120s, read 60s/300s, tool 300s/3600s. A per-tool
profile overrides the server tool profile. Legacy MCP `timeout` overrides the
default idle timeout, with a total deadline at least as long.

`permissions` accepts `resources` (exact URI), `resourceTemplates` (exact
uriTemplate), and `prompts` (name). An omitted list permits negotiated items;
`[]` denies all and `["*"]` permits all. Resource read permission is checked
independently of template listing. A resources/prompts-only server can connect
without granting any tool. Discovery and calls recheck scope/activation; cached
tools recheck authorization before invocation.

Cancellation is cooperative. The client bounds idle and total time, attempts an
SDK cancellation, and preserves the connection. A lost response from a tool that
is not declared read-only produces an `uncertain` audit result and an instruction
to reconcile state or use server idempotency before retrying. No automatic retry
or whole-container restart follows a tool timeout.

| Method family | Timeout profile | Interruption | Qualification boundary |
|---|---|---|---|
| `initialize` | Existing connection timeout | Close a failed initial transport; no cancellation notification | Initialization differs from normal requests |
| `tools/list`, resource/template/prompt lists | discovery, including all pages | SDK AbortSignal, best effort | Negotiated capabilities only |
| `resources/read`, `prompts/get` | read | Effect interrupt → AbortSignal → SDK cancellation | Server may ignore cancellation |
| `tools/call` (regular and Code Mode) | tool or named tool override | AbortSignal / idle / total deadline → SDK cancellation | Mutating result can remain uncertain |

The SDK supports stdio, Streamable HTTP and legacy SSE. Synthetic tests prove
notification delivery and connection reuse on those three transports; each real
MCP still needs workload-specific qualification. Tasks, sampling, elicitation and
server-side rollback are outside this implementation. Technical results and
remaining gates live in the [Stage-2 plan](../../docs/plans/2026-10-27-stage-2-remediation-plan.md).

## Restricted OCI executor

The opt-in OCI transport uses `POSITRONIC_MCP_EXECUTOR_SOCKET` and
`POSITRONIC_MCP_EXECUTOR_TOKEN_FILE`. The host executor is built with the OCI
Bun pin and extracted from the candidate image. It runs with host process
identity and owns the existing `Executions` records, CIDs and recovery.

The agent receives a private Unix socket and token file, never the Engine
socket. Acquisition must match both the current enabled profile and the host's
command policy, stored outside agent mounts. Arbitrary Docker argv and mounts
are rejected. Profiles can still change tool permissions through the manager;
changes beyond the host execution policy require deliberate host configuration.
Discovery drafts must match an approved saved command before OCI execution.

The Compose availability companion reconciles enabled Global/Local contexts
without waiting for a TUI or tool request. Reconnecting transports does not
retry uncertain tool calls or provider work. Filesystem paths must be mapped
explicitly with compatible UID/GID and ACLs; do not migrate an operator HOME
or run native and OCI servers over the same state concurrently.

See [ADR 0054](../../positronic/docs/decisions/0054-oci-mcp-executor.md) and the
[active migration record](../../docs/plans/2026-11-04-native-to-docker-migration-plan.md)
for the qualified artifact, private deployment and outstanding decisions.
