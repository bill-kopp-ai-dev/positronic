---
name: mcp-docker-workflow
description: Use the selected Docker Engine directly for host administration, optionally use managed image maintenance, reconcile uncertain requests, and manage Positronic MCP servers.
---

# Positronic Docker and MCP workflow

## Select and verify the Engine

For general Docker administration, use Docker CLI, Buildx and Compose through
the shell and the Engine selected for this deployment. Read
`runtime_capabilities` for the announced endpoint and policy, then inspect
`docker context show`, `docker context inspect` and `docker info` before an
effect. Check `docker buildx version` or `docker compose version` when needed.
Capability discovery is read-only and does not prove live Engine/plugin health.

Keep the same Engine selection for inspection, build, scan and lifecycle work.
Do not silently switch contexts, set a different `DOCKER_HOST`, or fall back to
host maintenance when the selected Engine is unavailable. Ordinary shell
Docker work does not require project registration or a recipe. Effective
policy and permission for the requested effects still apply.

Managed MCP containers do not receive the Engine socket. The authenticated
host bridge remains for VCS, policy and typed image maintenance; its legacy
Docker execution path is not the operational backend.

## Direct Docker work and optional maintenance

Direct Docker operations are the default for ordinary Engine administration
and local image candidates. They do not produce managed receipts or confer
managed derived-image authorization. Local scan/SBOM evidence from a shell is
not a managed scan receipt.

Use host-managed maintenance only when a durable receipt, host-enforced scan
gate or derived-image authorization is required. Managed builds require an
announced host recipe; that requirement does not apply to direct Docker CLI
work. `positronic mcp maintenance submit` (or `scan`) returns a request ID;
`status`, `cancel`, `authorize` and `remove` operate on it. Reuse the same
request ID after an uncertain response. Submit takes `--project`, `--recipe`,
`--session` and `--request-id`; scan also takes `--image-id`. Historical
`image_job` receipts remain recoverable through `runtime_capabilities`.

`image_scan`, `image_job` and `image_authorize` remain native tools;
`image_build` and `image_remove` have been removed from native tool runners.
An absent recipe or `association: not-configured` is not evidence that Docker
is unavailable and does not block direct Docker use. Do not describe a direct
build as a managed job or use `image_authorize` for it.

For a direct local build:

1. Confirm owner, checkout, desired release and effective policy. Read
   `runtime_capabilities`, verify context/endpoint and Engine (`docker context
   show`, `docker context inspect`, `docker info`), then check Buildx.
2. Record `git rev-parse HEAD`, `git status --short` and the source diff. Derive
   `VERSION` from `pyproject.toml` and `GIT_SHA` from Git; mark dirty candidates
   explicitly. Pass both as build args and reject release labels `0.0.0`,
   `unknown` or `local`.
3. Build a uniquely tagged candidate with explicit platform and `--load`.
   Inspect the full Engine image ID and OCI labels; a tag is not identity.
4. Scan that exact image ID and generate an SBOM for the same image. Record
   scanner/database versions, findings, SBOM format and hash. Report-only is
   not a clean scan. Apply effective policy; do not invent thresholds/waivers.
5. Before using it as a Positronic MCP image, reread `positronic mcp server
   local-images` and current server/config revisions, authorize the full local
   image ID with `authorize-local`, then use manager `update-image` with the
   observed revision/CAS. Reapply invalidated configuration, discover tools,
   and smoke `initialize`, `tools/list` and a safe read. Preserve prior image
   ID/configuration for rollback.

Honor network/base-image policy. `network: none` for RUN does not prove no
egress during frontend, base-image or cache resolution. Docker access does not
authorize unrelated destructive effects or publication.

## Recover requests and Docker effects

After a lost reply or restart, inspect the original maintenance request by its
request ID (`status`/`capabilities`). Never invent another identity or repeat
an uncertain effect. For direct Docker commands, inspect the selected Engine
and exact resource identity/state before deciding whether the operation
completed. Read-only observation does not retry or reverse an operation.
Cancellation cannot undo completed effects.

`image_authorize` authorizes only an eligible derived digest; it does not
promote or activate a server. Managed removal through
`positronic mcp maintenance remove <request-id>` preserves host reference and
lease checks. General Docker removal uses the shell and requires explicit user
intent and applicable shell permissions. Do not use global prune.

For Git publication OIDs, CAS and retry rules, use `vcs-publication`; host
grants and effective session permissions still apply. Never operate Percival
containers or registries, edit manager registry/config/audit files, weaken
policy, or move credentials into logs, arguments or repository files.

## Manage Positronic MCP servers

Use `/mcp` in the TUI or `positronic mcp server`. Sections `1`–`5` show
Overview, Installed, Global, Local and Discover. Use `a` for actions, arrows
to select, `r` to refresh and `q` to close. Discover is a placeholder for
future repository installation; local Docker images are installed from
Installed.

An installation starts disabled. Global servers need one configuration under
`$POSITRONIC_HOME/mcp/servers/<id>.json`. Local servers need an explicit
registered project assignment and a configuration under
`<projectRoot>/.positronic/mcp/servers/<id>.json` per project. A server exposes
only allowlisted tools. Missing image, mount, configuration or project
assignment leaves it unavailable. Docker uses the full image ID or pinned
RepoDigest with `--pull=never`.

Local images require prior explicit authorization by full ID. Read
`positronic mcp server local-images`, then run
`authorize-local <full-image-id> <authorization-revision>`. This authorization
is separate from `capabilities.lock`; existing installations are never
authorized implicitly. `revoke-local` blocks subsequent use without stopping
in-flight requests. Recheck identity/revision before updates.

The TUI can select an authorized image from the selected local Engine or accept
a full `sha256:<64 hex>` ID. Configure network and mounts, discover tools,
select allowed tools and activate. Mount entries use
`/host/path|/container/path|ro` or `rw`, separated by semicolons. Credential
files should be mounted read-only; their contents are never shown. To change
reach, use Switch Global/Local and configure that scope explicitly. Delete
removes the Positronic installation and archives configurations; it does not
remove the Docker image or mounted data. Restore from the backup directory
shown by Delete.

Read current server and configuration revisions before mutation. To recover a
Positronic installation deleted through the manager, use the private backup
path returned by `delete` with `restore`; the image must still exist in the
selected local Engine. Do not edit `$POSITRONIC_HOME/mcp/registry.json` or
server configuration files directly. The managed service owns their schema,
revisions, backups and audit records. If restore cannot validate the backup or
image, preserve the backup for diagnosis instead of repairing JSON manually.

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
`--preview-token`, review changes, then apply with the returned token and a
unique `--idempotency-key`. Global scope transitions also require server ID
confirmation when changing Local to Global. `recover-transition` requires the
exact `--confirm <id>` flag. There is no `allow-project` subcommand; use
`projects`.

Use `configure ... --resources <json-file>` for a qualified per-MCP profile:
`memoryMiB`, `cpus` (quota), `cpuShares` (relative weight), `pidsLimit` and
`readOnly`. Count every active container instance. Legitimate multiplicity is
one local server per directory, or several holders in the same global
container. Two identical containers of the same global server are duplication.
Do not infer limits from installed server count or impose a read-only rootfs
without qualification.

The older `mcp catalog`, `mcp profile` and two-argument
`mcp server inspect <catalog> <server>` commands are historical F5 inspection
tools. They do not enable MCP tools through the Positronic agent. Stdio has no
HTTP health endpoint; verify MCP handshake and a safe tool call. Mutating HTTP
requests require the private operator credential at
`$POSITRONIC_HOME/mcp/operator.token`; ordinary remote bearer tokens cannot
mutate MCP state. Never put this token in a URL, command argument, log or
repository file. Only v2 inventories are accepted; v1 migration and legacy
TUI route are unavailable.
