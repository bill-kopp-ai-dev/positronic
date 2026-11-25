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
server-side rollback are outside this implementation. Technical results are recorded in the [archived Stage-2 plan](../../positronic/docs/plans/closed/2026-10-27-stage-2-remediation-plan.md).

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
[active migration record](../../positronic/docs/plans/closed/2026-11-04-native-to-docker-migration-plan.md)
for the qualified artifact, private deployment and outstanding decisions.

## Host VCS publication (0031)

`positronic mcp vcs` uses an independent, opt-in host grant. SSH keys stay on
the host. The local OCI installation is qualified as recorded in the
[0031 plan](../../positronic/docs/plans/closed/POSITRONIC_ISSUE_0031_AGENT_CANNOT_PUBLISH_TO_REMOTE_VCS_PLAN.md)
(version `0.1.0-dev.a43725456da2`). Grants remain opt-in. Bill approved exact internal CAS leases with independently
validated fast-forward and no history rewriting (D1, 2026-11-06).

The host loads `POSITRONIC_EXECUTOR_VCS_POLICY_FILE` from an operator-owned
0600 canonical path outside every agent mount. Its `stateDirectory` must be
0700, host-private, outside the agent's HOME and Projects binds. Example
(replace paths and explicitly enumerate all dependency directories needed by
the repository's existing hook):

```json
{
  "stateDirectory": "/srv/positronic-host/vcs",
  "maxReceipts": 128,
  "repositories": [{
    "project": "example",
    "repository": "example",
    "hostRoot": "/home/operator/Projects/example",
    "remote": "git@github.com:owner/example.git",
    "refs": ["refs/heads/main"],
    "objectFormat": "sha1",
    "authentication": {
      "type": "ssh",
      "keyFile": "/home/operator/.ssh/id_ed25519",
      "knownHostsFile": "/home/operator/.ssh/known_hosts"
    },
    "checks": {
      "type": "hook",
      "hook": ".githooks/pre-push",
      "bun": "/home/operator/.bun/bin/bun",
      "dependencies": ["node_modules"]
    },
    "timeoutMs": 300000,
    "maxBytes": 536870912,
    "maxFiles": 100000,
    "maxCommits": 10000
  }]
}
```

Host requirements: Linux, `/usr/bin/git`, `ssh`, `flock`, `cat`, bubblewrap
and the configured Bun. The existing key must work non-interactively with
strict host-key checking. An encrypted key can refer to an existing private
SSH agent with host-only `authentication.agentSocket`; forwarding is disabled.
No secret file is mounted into OCI. Only SSH GitHub and local bare fixtures
are supported initially. A local fixture uses an absolute `remote` path and
`authentication: {"type":"local"}`. HTTPS, linked worktrees, alternates and
shallow sources are not supported.

The hook is executed from the exact target snapshot without network or host
credentials. Dependency binds are read-only. A hook needing additional tools,
network or credentials fails; it is not silently bypassed. For a repository
without a hook, the host may explicitly choose `checks: {"type":"none"}`;
local hooks/includes configuration then causes refusal. Time limits apply
per command; object files, expanded tree, commit list, outputs and admission
count have independent bounds. One publication/dry-run and one remote observation
run at a time. There are at most 10,000 commits per receipt and 64 reconciliation
observations per job.

```sh
positronic mcp vcs capabilities
positronic mcp vcs status --project example --repository example --branch main
positronic mcp vcs publish --project example --repository example --branch main \
  --expected-remote <full-observed-oid> --commit <full-target-oid> \
  --session <session-id> --request-id <stable-id> --dry-run
positronic mcp vcs publish --project example --repository example --branch main \
  --expected-remote <full-observed-oid> --commit <full-target-oid> \
  --session <session-id> --request-id <same-stable-id>
positronic mcp vcs status --job <returned-job-id>
positronic mcp vcs status --job <returned-job-id> --reconcile
```

Publication returns a durable job, not a synchronous claim of remote success.
Poll until terminal and inspect `state`, `code` and `receiptSha256`. Exact retry
returns that job; another payload with the same identity fails. After a lost
response, reuse the entire original request. Dry-run does not admit a job or
reserve a ref. Status observes the real remote and reports unavailable graph
counts explicitly. Dirty/untracked files remain untouched and are not pushed.

Only existing allowlisted branches and FF commits are eligible. There is no
ref creation/deletion, force flag or caller-provided URL/path/argv. A changed
remote requires a new observation and deliberate new request. Already satisfied
does not claim this job published; uncertain results need reconciliation before
further action. Reconciliation appends an observation and never resends the push. An uncertain
job blocks new effects on that ref until reconciliation observes a different
remote tip from its original expected OID; the next request must use that
observed OID. An unchanged remote remains uncertain and needs operator
investigation rather than an automatic resend.
Authentication failure may require the operator to repair the host credential.

Receipts are application-immutable private host files. Audit summaries in the
existing `logs/audit.jsonl` can be deduplicated by ID/hash; status repairs a
missing mirror. Retention fills closed, without deleting retry identities.
Revoking a grant prevents new effects after revalidation, but cannot retract a
push already in flight. Preserve uncertain objects, receipts and prior executor
configuration when rolling back. See [ADR 0054](../../positronic/docs/decisions/0054-oci-mcp-executor.md).

### Named build outputs and local bases (0033)

New builds reserve `docker.io/positronic-build/<sha256(projectKey)>:<jobID>`.
Receipts expose the observed Engine `imageId`, separate `configDigest` and
`manifestDigest`, `manifestMediaType`, `imageName`, `localReference` and
`imageResolution`. On the supported containerd store, Engine IDs can themselves
be manifest digests. Never substitute config ID for a manifest. Success requires
coherent exporter metadata and restricted inspection of both name and pinned
reference on the default Docker driver. Unsupported stores fail explicitly.

For registered projects, set `operations.image.localBases` to producer job IDs;
static recipes accept `localBases` directly. No extra host grant is inferred.
Use exact receipt `localReference` values in the Dockerfile. Dependencies freeze
same-project identity, platform, scan/SBOM and gate; preflight rejects absent or
retargeted bases before building. Report-only cannot satisfy a blocking gate.
Local mode accepts literal FROM, prior stage aliases/indices in COPY, standard
continuations and post-FROM ARG metadata. Other external images must be pinned.
Dynamic sources, external frontend, heredoc, ADD, ONBUILD, RUN flags/mounts and
BUILDKIT_SYNTAX are refused. `network: none` governs RUN, not frontend/resolution
or cache egress.

Removal persists its intent and result in the job; status exposes `removal`.
It removes the verified owned tag without force, preserves other tags and
reports `referenceRemoved` separately from `contentRemoved`. Reinspect uncertain
removal; it never blindly replays `image rm`. Legacy receipts retain ID removal
and explicit `legacy` resolution; scan-only is `not-applicable`. Active consumers
protect bases, while historical receipts are not perpetual leases. See the
[execution record](../../positronic/docs/plans/closed/POSITRONIC_ISSUE_0033_EXECUTOR_BUILT_IMAGE_REFERENCES_PLAN.md).

For static recipes, use the signed `runtime_policy_update` backend with
project scope to set/reset `localBases`; global defaults cannot carry job IDs.
Project-owned configuration takes precedence and prevents duplicate overrides.
Inherited ONBUILD on declared local bases is refused without exposing commands.

### Transição para Docker direto no runtime OCI

A ADR 0055 e o corte P7 qualificam o backend direto com um único
`DOCKER_HOST=unix:///var/run/docker.sock`, sem `DOCKER_CONTEXT`, no agente OCI.
O renderer `positronic/scripts/positronic-docker-access.py`
prepara socket/GID, TMPDIR compartilhado, unit candidata e attach; `unit` apenas
emite o arquivo e não instala ou habilita serviços. O reconciliador usa HTTP e
não recebe o socket por consequência dessa seleção. A bridge autenticada
continua disponível apenas para VCS, policy e manutenção tipada. O backend Docker
por bridge é legado e não é o modo operacional qualificado.

Execuções diretas usam registros v2, lease por descritor e exclusão por HOME;
o inventário usa inode estável com flock. Registros v1 sem namespace, leases
ilegíveis/trocados e o antigo `registry.lock` são preservados. Antes de trocar,
é necessário drenar/parar os escritores antigos; nunca executar escritores
legados em paralelo com os novos nem apagar locks por timeout/PID OCI. Um
rollback para código v1 exige drenar primeiro os runs v2. Veja a ADR 0046 e o
plano de acesso Docker para os critérios e evidências, sem inferir que esta
configuração já está instalada no deployment operacional.

### Deployment release inventory (P6.1)

The host controller configuration requires `schemaVersion: 2`. `restoreTargets`
is a map of stable artifact IDs to distinct absolute host paths; `compose.json`
must identify `composeFile`. `units` lists services in startup order, each with
`name`, `fragment` (artifact ID), `dropIns`, `executables` and `configuration`
(artifact ID arrays). Every configured file must belong to this inventory.
The systemd fragment, complete drop-in list, command/environment references and
unit ordering are checked against the loaded configuration. `configurationRoots`
can declare directories passed to a helper for configuration files in that
exact directory. External credential references use `externalFiles`; their
metadata is observed without copying credential contents.

`update-previous-main.ts` captures the previous release using these host paths,
the effective systemd/Compose fingerprint and immutable image identity. Snapshot
v2 embeds the host unit/file inventory, stores hashes, Unix modes, UID/GID and
authorized destinations, and verifies
inputs again before returning their identity. A source/configuration change or
unlisted owner-controlled file blocks acceptance. Snapshot v1 requires explicit
recapture and is never rewritten. Restore verifies the entire inventory before
writing, stops services in reverse order, restores files and restarts executor
before agent. Failure during a partial restore leaves services stopped; the
controller keeps its barrier and requires manual reconciliation. Extra drop-ins
are refused rather than removed. P6 fixtures use temporary services only;
permanent installation belongs to P7.

The [P6 recovery runbook](../../docs/guides/POSITRONIC_P6_RECOVERY_RUNBOOK.md)
describes diagnosis and restart of supported states. `needs-manual-recovery`
requires an explicit host operator: the controller can restore once when no
restore intent exists, then reconcile only after verifying the retained snapshot,
effective configuration, drained barrier, running previous release and health.
An uncertain prior restore is never replayed automatically.
