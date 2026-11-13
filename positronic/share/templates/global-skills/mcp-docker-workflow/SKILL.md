---
name: mcp-docker-workflow
description: Discover host Docker build capabilities, build and scan project images, recover image jobs, and manage Positronic MCP servers and tool access.
---

# Positronic MCP workflow

Use `runtime_capabilities` to inspect the effective Docker endpoint, direct CLI
availability, host-managed image jobs, VCS grants and recoverable requests.
Direct Docker operations use the shell and do not require a registered project
or recipe. The Engine and Buildx/Compose plugins are not probed during dynamic
context generation; run a safe read such as `docker info` or `docker buildx
version` when the task requires current health/version evidence. An absent
recipe does not mean Docker is unavailable.

The qualified local runtime uses Docker CLI/Buildx/Compose through the host
Engine Unix socket. Managed MCP containers do not receive that socket. The
authenticated host bridge remains for VCS, policy and typed maintenance; its
legacy Docker execution path is not the operational backend.

Direct Docker builds do not produce a managed build receipt. They can be
scanned and have an SBOM generated locally, but that evidence is not a managed
scan receipt or derived-image authorization. Use the host-managed maintenance
pipeline when a durable job, host-enforced scan gate, or derived-image
authorization is required:
`positronic mcp maintenance submit` (or `scan`) returns a request ID, and
`status`, `cancel`, `authorize` and `remove` operate on that ID. Reuse the same
request ID after an uncertain response. Submit takes `--project`, `--recipe`,
`--session` and `--request-id`; scan also takes `--image-id`. Existing `image_job` can inspect jobs
admitted by historical `image_build` tool calls; `runtime_capabilities` keeps
those receipts recoverable. `image_scan`, `image_job` and `image_authorize`
remain native tools; `image_build` and `image_remove` have been removed from
the native tool runners.

## Choose a build path

- Use direct Docker CLI/Buildx when the task needs a local candidate and the
  host Engine is available. This path does not require a registered project or
  recipe, but it does require honoring the effective host/project policy and
  obtaining explicit permission for the requested effects.
- Use the host-managed maintenance pipeline when a durable job receipt,
  host-enforced vulnerability gate, or managed derived-image authorization is
  needed. Do not describe a direct build as a managed job or use
  `image_authorize` for it.
- `association: not-configured` for a recipe/server does not block a direct
  Docker build. Local image authorization and server pin/configuration are
  separate manager operations; do not bypass either one.

## Direct local build, scan, and SBOM

1. Confirm the Positronic owner, source checkout, desired release and effective
   project policy. Read `runtime_capabilities`, then verify the actual Engine
   (`docker version`), context (`docker context show`) and Buildx (`docker
   buildx version`). Capability announcements alone do not prove Engine health.
2. Record `git rev-parse HEAD`, `git status --short`, and the source diff. Derive
   `VERSION` from the project's `pyproject.toml` and `GIT_SHA` from Git; mark a
   dirty candidate explicitly (for example, append `-dirty`). Pass both as
   `--build-arg VERSION=... --build-arg GIT_SHA=...`. Reject release labels
   `0.0.0`, `unknown`, or `local`. Record the exact command, platform, network,
   builder/context and local bases. Honor effective network/base-image policy;
   `network: none` for RUN is not proof of no egress during base, frontend or
   cache resolution.
3. Build a uniquely tagged local candidate with an explicit platform and
   `--load`; inspect its full Engine image ID and OCI labels. Do not use a tag
   as the image identity. A shell build creates no managed receipt.
4. Scan that exact image ID and generate an SBOM for the same image. Record
   scanner and vulnerability database versions, findings/severities, SBOM
   format and hash. A report-only scan or successful SBOM generation is not a
   clean scan. Apply the effective policy; do not invent a threshold or waiver.
5. Validate the candidate functionally. If it is to become a Positronic MCP
   server image, reread `positronic mcp server local-images` and the current
   server/config revisions, authorize the full local image ID through
   `authorize-local`, then use the manager's `update-image` with the observed
   revision/CAS. Reapply any configuration invalidated by the update, discover
   tools, and smoke `initialize`, `tools/list`, and a safe read tool. Preserve
   the previous image ID and configuration for rollback.

Do not operate Percival containers or registries, edit manager registry/config/
audit files, weaken policy, or use `image_authorize` as a substitute for local
authorization. Docker access is not authorization for unrelated destructive
effects or publication.

Use `image_scan` for an existing pinned image only when its exact ID is already
associated with the selected project by managed inventory or a completed build
receipt. It creates scan/SBOM evidence without rebuilding and never authorizes
or promotes that image.

After a lost reply or restart, inspect the original maintenance request by its
request ID. Do not invent another identity to retry an uncertain operation.
Cancellation cannot undo completed effects.

For Git publication OIDs, CAS and retry rules, use the `vcs-publication` skill;
host grants and effective session permissions still apply.

`image_authorize` authorizes only an eligible derived digest; it does not
promote or activate a server. For managed removal, use
`positronic mcp maintenance remove <request-id>`, which preserves the host's
reference and lease checks. General Docker removal is available through the
shell and follows explicit user intent and shell permissions. Use the manager
below for promotion, configuration and rollback.

Use `/mcp` in the TUI. Sections `1`–`5` show Overview, Installed, Global,
Local and Discover. Use `a` for actions, `↑`/`↓` to select, `r` to
refresh and `q` to close. Discover is a placeholder for future repository
installation; local Docker images are installed from Installed.

An installation starts disabled. Global servers need one configuration under
`$POSITRONIC_HOME/mcp/servers/<id>.json`. Local servers need an explicit
registered project assignment and a configuration under
`<projectRoot>/.positronic/mcp/servers/<id>.json` for each project. A server
exposes only the tools in its allowlist. A missing image, mount, configuration
or project assignment leaves it unavailable. The Docker command always uses
the full image ID or pinned RepoDigest with `--pull=never`.

Local images require prior explicit authorization by full ID. Read
`positronic mcp server local-images`, then use
`positronic mcp server authorize-local <full-image-id> <authorization-revision>`.
This authorization is stored separately from the index's `capabilities.lock`;
existing installations are never authorized implicitly. Revoking with
`revoke-local <full-image-id> <authorization-revision>` blocks subsequent use
without stopping in-flight requests. Recheck identity/revision before updates.

The TUI can select an authorized image in the local Docker Engine or accept a full
`sha256:<64 hex>` image ID. Configure network and mounts, discover tools, then
select the allowed tools and activate. Mount entries use
`/host/path|/container/path|ro` or `rw`, separated by semicolons. Credential
files should be mounted read only; their contents are never shown. To change
reach, use Switch Global/Local and then configure the new scope explicitly.
Delete removes the Positronic installation and archives configurations; it
does not remove the Docker image or mounted data. Restore from the backup
directory shown by Delete.

The supported CLI is `positronic mcp server` (the fork may print
`opencode mcp server` in help). Read the current server and configuration
revisions before a mutation. To recover an installation deleted through
Positronic, use the private backup path returned by `delete` with `restore`;
the image must still exist in the local Docker Engine. This restores the saved
installation and configuration. To install a new local image, use `/mcp` →
Installed and select the image in the local Engine. The CLI help also lists
`install-local` and `update-image`, but the current native `install-local`
command did not create an installation in the historical isolated D10 smoke.
Stage-2 adds explicit authorization and requalifies the checkout; an installed
native binary still needs its own authorized rebuild and installation.

```bash
positronic mcp server list
positronic mcp server show <id> [--project <project>]
positronic mcp server local-images
positronic mcp server authorize-local <full-image-id> <authorization-revision>
positronic mcp server revoke-local <full-image-id> <authorization-revision>
positronic mcp server configure <id> <config-revision> --network none --mount '/host|/container|ro' --tools tool_a,tool_b
positronic mcp server discover <id> [--project <project>]
positronic mcp server activate <id> <revision>
positronic mcp server deactivate <id> <revision>
positronic mcp server preview <id> <project>
positronic mcp server projects <id> <revision> --project <project-key>
positronic mcp server scope <id> <global|local> <revision> [--project <project-key>]
positronic mcp server delete <id> <revision> --confirm <id>
positronic mcp server restore <private-backup-directory>
positronic mcp server recover-transition <id> <backup> <revision> --confirm <id>
```

`projects` and `scope` are preview/apply flows: first run without
`--preview-token`, review the returned changes, then apply with the returned
`--preview-token` and a unique `--idempotency-key`. Global scope transitions also
require the server ID confirmation when changing Local to Global.
`recover-transition` requires the exact
`--confirm <id>` flag. There is no `allow-project` subcommand; use `projects`.

Do not edit `$POSITRONIC_HOME/mcp/registry.json` or server configuration files
directly. The managed service owns their schema, revisions, backups and audit
records. If the supported restore path cannot validate a backup or local image,
stop and preserve the backup for diagnosis instead of repairing JSON by hand.

Use `configure ... --resources <json-file>` for a qualified per-MCP profile:
`memoryMiB`, `cpus` (quota), `cpuShares` (relative weight), `pidsLimit` and
`readOnly`. Count every active container instance. Do not infer limits from the
number of installed servers or impose a read-only rootfs without qualification.

The older `mcp catalog`, `mcp profile` and two-argument
`mcp server inspect <catalog> <server>` commands are historical F5 inspection
tools. They do not enable MCP tools through the Positronic agent.
The CLI and TUI use the same inventory service and audit log. Mutating HTTP requests require
the private operator credential in `$POSITRONIC_HOME/mcp/operator.token`;
ordinary remote bearer tokens cannot mutate MCP state. Never put the token in
a URL, command argument, log or repository file.

Only v2 inventories are accepted. For a fresh installation, use Installed,
then configure its scope, project assignments and tool allowlist before
activation. The Legacy TUI route and v1 migration commands are no longer
available.

### Manutenção pelo agente OCI (issue 0028)

No runtime OCI, use `positronic mcp maintenance capabilities`. Engine fica no
host. Ausência de Docker CLI no agente não significa Engine indisponível.
Somente receitas host anunciadas podem construir: `maintenance submit
--project <id> --recipe <id> --session <sessão-origem> --request-id <identidade>
--directory <raiz-OCI>`. Preserve o ID retornado e acompanhe com
`maintenance status <job>`. Repita a mesma submissão após incerteza; não crie
outro build para descobrir se o anterior terminou. `cancel <job>` encerra o
cliente; um job interrompido por restart exige diagnóstico, sem replay cego.

O recibo associa snapshot/commit/dirty, recipe hash, image ID, scan/SBOM e
exit codes. `scanGate=report-only` não significa scan sem vulnerabilidades.
`maintenance authorize <job>` torna o digest concluído elegível; ainda é
necessário validar funcionalmente e aplicar a imagem pelo gestor com revisão
exata, reconfigurando o perfil como exige `server image`. Use o mesmo image ID
para promoção, mantenha o anterior para rollback e reconecte o MCP. Não edite
policy/registry/audit para cada build, não amplie mounts/env/rede e não opere
containers Percival. A origem de sessão declarada no CLI é auditável, mas não
substitui a receita host que autoriza a operação.

`maintenance remove <job>` só remove o digest derivado sem referências nem
autorização vigente, e sem force. Revogar uma autorização ou remover uma
imagem de rollback é uma decisão explícita; não use prune global.

### Local build dependencies

New `image_job` receipts expose `imageName`, `configDigest`, `manifestDigest`,
`localReference` and `imageResolution`. Engine `imageId` may itself be a
manifest; never assume it is a config digest or construct a reference from it.
Use only verified `localReference` values, declare producer IDs under the
registered project's `operations.image.localBases` or the signed project-scoped
`runtime_policy_update` for a static recipe, refresh capabilities, and
use literal FROM/COPY sources in the supported restricted Dockerfile mode.
Report-only producers cannot satisfy blocking consumer gates. Missing declared
bases return `base-unavailable`; do not retag manually or infer locality from
registry authentication errors. Old receipts/executors lack this proof.
Removal reports `referenceRemoved` and `contentRemoved` separately and records
its outcome under `image_job.removal`. Inspect pending/uncertain results with
the original request; never repeat a removal effect blindly. Completed receipt
history does not retain a base forever. `network: none` applies to RUN and is
not evidence of no egress during frontend/base/cache resolution.
