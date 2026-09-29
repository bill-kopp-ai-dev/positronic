---
name: mcp-docker-workflow
description: Operate Docker MCP Catalog profiles, custom catalogs, and containers through the alternative-positronic capability surface, applying safe ordering (pull → inspect → profile add → restart) and asking the operator for confirmation before any mutating capability.
---

# MCP Docker workflow

Drive the Positronic capability surface that wraps the Docker MCP Catalog and
Toolkit (`docker mcp`). Use this skill when the operator asks to add, remove,
diagnose, or update MCP servers, change the active profile, or troubleshoot a
container that is not behaving as expected. Do not use it for projects that do
not use Docker-backed MCPs, and do not invent capabilities that the surface
does not expose.

## How to invoke the capabilities

Use the local CLI adapters by default. They call the `McpDockerService` effect
service and write through the audit log without an HTTP listener, so they
work inside a TUI or single-shot agent without a parallel `serve` process.
Resolve the executable in this order: the absolute path in `$POSITRONIC_CLI`,
then `positronic` from `PATH`, then `opencode` from `PATH`. Do not rely on a
shell alias.

| Identifier | Local CLI adapter | Purpose |
| --- | --- | --- |
| `experimental.positronic.mcp.registry.ls` | `mcp-docker registry ls` | List pulled custom catalogs |
| `experimental.positronic.mcp.registry.pull` | `mcp-docker registry pull <oci>` | Pull a custom catalog from an OCI registry |
| `experimental.positronic.mcp.registry.search` | `mcp-docker registry search <query>` | Filter servers inside the active catalog |
| `experimental.positronic.mcp.profile.ls` | `mcp-docker profile ls` | List profiles (global and local scopes are marked) |
| `experimental.positronic.mcp.profile.show` | `mcp-docker profile show <name>` | Show the contents of one profile |
| `experimental.positronic.mcp.profile.activate` | `mcp-docker profile activate <name> --scope=global\|local` | Activate a profile (operator-only) |
| `experimental.positronic.mcp.profile.deactivate` | `mcp-docker profile deactivate <name>` | Deactivate (operator-only) |
| `experimental.positronic.mcp.profile.tools` | `mcp-docker profile tools <name> --enable/--disable <server.tool>` | Allowlist or blocklist a tool |
| `experimental.positronic.mcp.server.inspect` | `mcp-docker server inspect <name>` | Show the resolved image, mounts, and config of a server |
| `experimental.positronic.mcp.tools.ls` | `mcp-docker tools ls --profile=<name>` | List the tools currently exposed by a profile |
| `experimental.positronic.mcp.containers.ls` | `mcp-docker containers ls` | List running Positronic-labeled containers |
| `experimental.positronic.mcp.containers.logs` | `mcp-docker containers logs <containerID>` | Tail logs (alias of `docker logs --filter label=positronic.mcp`) |
| `experimental.positronic.mcp.containers.down` | `mcp-docker containers down <containerID>` | Stop and remove a single container (operator-only) |
| `experimental.positronic.mcp.policy.trusted.ls` | `mcp-docker policy trusted ls` | List trusted catalogs allowed for agent invocation |
| `experimental.positronic.mcp.policy.trusted.add` | `mcp-docker policy trusted add <oci>` | Allow agent invocation for servers originating in `<oci>` |
| `experimental.positronic.mcp.invoke` | `mcp-docker invoke <profile> <server>.<tool> [jsonArgs]` | Invoke a tool through the gateway (agent-allowed only when the catalog is in the trusted list) |

The shorthand `<oci>` accepts an OCI reference (`ghcr.io/org/catalog:tag`,
`registry.example.com/mcp/catalog:latest`, and so on). `<scope>` is
`global` (file lives under `$POSITRONIC_HOME/mcp/profiles/`) or `local` (file
lives under `<projectRoot>/.positronic/mcp/profiles/`).

A remote-only agent may exercise the same surface through the HTTP routes
under `/experimental/positronic/mcp`. The `invoke` capability is **never**
exposed over HTTP — HTTP is operator-only. For everything else, prefer
`$POSITRONIC_URL`; otherwise use an explicitly configured server URL. Reuse
the bearer token already used for `GET /api/health`, send JSON bodies, and
surface any 4xx error verbatim. A 409 conflict on profile activate means a
concurrent writer held the activation lock; read the current profile, merge
the intended change, and retry through `profile show` then
`profile activate` again.

## Safety contract

The capability surface draws a hard line between what the agent may do and
what the operator must approve.

**Operator-only — never invoke autonomously, always ask first:**

- `mcp.profile.activate` / `mcp.profile.deactivate`
- `mcp.containers.down`
- Any capability that touches `docker desktop` (start, stop, restart, update,
  kubernetes restart, feature enable, feature disable, diagnose with upload)
- `mcp.policy.trusted.add` / `mcp.policy.trusted.remove`

Even when `<projectPath>/.positronic/policy.json` declares `trust: "full"`
(ADR 0006 §3), these capabilities stay operator-only. When `trust: "full"`
is in effect, the user-visible prompt can be terse ("Going to activate
profile `web-dev` for project `foo`. Confirm?") — confirm in plain
language and continue.

**Agent-allowed — invoke without confirmation:**

- Read-only diagnostics: `mcp.registry.ls`, `mcp.registry.search`,
  `mcp.profile.ls`, `mcp.profile.show`, `mcp.server.inspect`,
  `mcp.tools.ls`, `mcp.containers.ls`, `mcp.containers.logs`
  (the read-only tail with `--tail` only — no `follow` yet),
  `mcp.policy.trusted.ls`
- `mcp.invoke` only when the originating catalog is in
  `policy.mcp.trustedCatalogs`. Otherwise the wrapper denies the call,
  writes a deny entry in `$POSITRONIC_HOME/logs/audit.jsonl`, and returns
  a 403-style error with the audit entry id — never silently fall through.

Every capability invocation writes to `$POSITRONIC_HOME/logs/audit.jsonl`
with `{ts, capability, invoker, profile?, server?, tool?, args_hash,
exit_code, duration_ms}`. `args_hash` is `sha256(JSON(args))` so the line
itself never carries secrets. Read recent entries through the runtime's
audit endpoint when the operator asks what the agent did.

## Safe ordering for catalog changes

When the operator asks to add a server, change a profile, or refresh a
catalog, follow this order. Skipping steps leads to broken profiles and
silent digest drift.

1. **`mcp.registry.ls`** to confirm the catalog is already pulled. If it
   is not, run `mcp.registry.pull <oci>` and stop if the pull fails
   (digest mismatch, expired token, network error).
2. **`mcp.registry.search <query>`** to confirm the exact server name and
   its origin. Reject any server whose origin is not in
   `policy.mcp.trustedCatalogs` when the request will lead to agent
   invocation later.
3. **`mcp.server.inspect <name>`** to read the resolved image (must be a
   digest, not a mutable tag), required env vars, mounts, and resource
   limits. Surface any unexpected mount or privileged flag to the
   operator before continuing.
4. **`mcp.profile.show <target>`** to see the current profile contents.
   Merge the new server in the answer: list every server the profile
   will end up with and ask for confirmation if more than one server is
   being added or removed.
5. **`mcp.profile.activate <target>`** with `--scope=global` or
   `--scope=local`. The wrapper holds a flock during activation; if a
   concurrent writer holds it, surface the 409 conflict and back off.
6. **`mcp.tools.ls --profile=<target>`** to confirm the new server
   appears with the expected tools.
7. **`mcp.invoke <target> <server>.<tool> '{}'`** once to smoke-test the
   tool. Capture the response, the audit id, and the exit code. If
   anything fails, fall through to the diagnostic path below.

When the operator wants to remove a server, reverse the order: stop the
container (`mcp.containers.down <id>`), then `profile server remove`,
then `profile show` to confirm the diff, then `profile tools --disable`
to blocklist any leftover tools before the next `gateway run` picks them
up.

## Diagnostic playbook

When a tool starts failing, an MCP server is not appearing, or the agent
cannot reach a resource, run the diagnostic tree in order. Each step
narrows the surface area; stop as soon as the cause is identified.

1. **`mcp.containers.ls`** — confirm the container for the affected
   server is running. If it is `Exited` or missing, jump to step 4.
2. **`mcp.containers.logs <containerID> --tail 200`** — read the last
   200 lines. Common patterns: `digest mismatch` (catalog pulled a
   newer digest than the profile expects → re-pull catalog), `bind:
   address already in use` (port collision → reconfigure the server's
   published port), `permission denied` on a mount → the mount path is
   outside the allowlist and needs operator approval.
3. **`mcp.server.inspect <name>`** — confirm the profile's resolved
   digest matches the pulled image. If they diverge, re-pull the
   catalog.
4. **`mcp.profile.show <name>`** — confirm the server is actually in the
   profile. A missing entry is the most common cause of "tool not
   found" errors.
5. **`mcp.tools.ls --profile=<name>`** — confirm the tool is enabled.
   If `profile tools --enable` was not run after adding the server, the
   tool is in the profile but the gateway's allowlist has not picked it
   up.
6. **`docker desktop status`** (use the `docker-desktop` skill for
   commands) — if the daemon itself is not running, no MCP container
   can start. Stop here and ask the operator to start Docker Desktop.
7. As a last resort, **`docker desktop diagnose --no-upload`** and attach
   the bundle to the operator-visible report.

Never delete a container or remove a profile as a first diagnostic move.
Removing evidence breaks the audit trail and complicates recovery.

## Boundaries

- **Never** invoke a capability outside this skill's table. The
  `positronic-mcp-docker` package owns the surface; do not call
  `docker mcp` directly through a generic shell.
- **Never** bypass `policy.mcp.trustedCatalogs` to give the agent a tool.
  The gate is the difference between autonomous MCP access and a
  prompt-injection surface.
- **Never** store or echo the contents of `audit.jsonl` to the agent's
  context unless the operator explicitly asks for a specific entry by id.
- **Never** restart Docker Desktop (`docker desktop restart`) from a
  background cron or `/goal` loop without a prior operator instruction
  captured in the journal for the same session.
- **Never** add a server whose origin is not in
  `policy.mcp.trustedCatalogs` if the server's tools will be exposed to
  agent invocation later. Add to trusted first, then activate the
  profile.
- Do not invent server names, digests, image references, or capabilities.
  If `mcp.registry.search` returns nothing, the server is not in the
  catalog — stop and ask the operator where to pull it from.
- Do not propose a Custom Catalog push to a registry the operator has
  not named. The Custom Catalog workflow is part of F4.2; do not run
  `catalog push` until the operator has confirmed the target OCI
  reference.

## Verify and hand off

Before finishing:

1. Call `mcp.profile.show <activeProfile>` and confirm the server set
   matches the operator's request.
2. Call `mcp.tools.ls --profile=<activeProfile>` and confirm the new
   tool appears (or the removed one is gone) and that the allowlist is
   in the expected state.
3. Read the last audit entry through the runtime's audit endpoint and
   confirm `exit_code` is `0` for the smoke-test invocation.
4. If any step failed, leave the profile in its pre-change state and
   report the failing capability, audit id, and suggested next action.
   Do not leave partial state behind.

Return a short summary: profile touched, servers added or removed, the
audit ids for the activate and smoke-test invocations, and the next
recommended action (usually "operator runs `/skill-workshop` to review
newly auto-installed skills" or "operator decides whether to add the
catalog to `policy.mcp.trustedCatalogs`").