---
name: docker-desktop
description: Reference and decision guide for the Docker Desktop CLI (`docker desktop <subcommand>`) used through the alternative-positronic `docker.desktop.*` capability surface, including maintenance patterns, troubleshooting, and the rule to ask the operator before any mutating subcommand.
---

# Docker Desktop

Reference for the official Docker Desktop CLI plugin
(`docker desktop <subcommand>`, available with Docker Desktop 4.44 and later;
`diagnose` requires 4.60+). Use this skill when the operator asks about the
state of Docker Desktop itself — distinct from any individual container, MCP
server, or the `docker mcp` gateway. Do not invoke `docker desktop` commands
directly; route them through the `docker.desktop.*` capabilities in the
Positronic capability surface so the audit log captures them.

## How to invoke the capabilities

Use the local CLI adapters by default. They call the `McpDockerService`
effect service and write through the audit log without an HTTP listener,
so they work inside a TUI or single-shot agent without a parallel `serve`
process. Resolve the executable in this order: the absolute path in
`$POSITRONIC_CLI`, then `positronic` from `PATH`, then `opencode` from
`PATH`. Do not rely on a shell alias.

| Identifier | Local CLI adapter | Mutates? | Purpose |
| --- | --- | --- | --- |
| `experimental.positronic.docker.desktop.status` | `mcp-docker desktop status` | no | Running or stopped |
| `experimental.positronic.docker.desktop.version` | `mcp-docker desktop version` | no | CLI plugin version |
| `experimental.positronic.docker.desktop.engine.ls` | `mcp-docker desktop engine ls` | no | List engines (Windows only) |
| `experimental.positronic.docker.desktop.engine.use` | `mcp-docker desktop engine use <name>` | yes | Switch Linux/Windows containers (Windows only) |
| `experimental.positronic.docker.desktop.feature.ls` | `mcp-docker desktop feature ls` | no | List enabled and available features |
| `experimental.positronic.docker.desktop.feature.enable` | `mcp-docker desktop feature enable <name>` | yes | Enable a beta feature |
| `experimental.positronic.docker.desktop.feature.disable` | `mcp-docker desktop feature disable <name>` | yes | Disable a feature |
| `experimental.positronic.docker.desktop.kubernetes.status` | `mcp-docker desktop kubernetes` | no | Status of the bundled K8s cluster (4.44+) |
| `experimental.positronic.docker.desktop.kubernetes.restart` | `mcp-docker desktop kubernetes restart` | yes | Restart the K8s cluster |
| `experimental.positronic.docker.desktop.logs` | `mcp-docker desktop logs [--tail N] [--since ts]` | no | Tail Docker Desktop's own logs |
| `experimental.positronic.docker.desktop.diagnose` | `mcp-docker desktop diagnose [--upload]` | partial | Generate diagnostics; upload is opt-in |
| `experimental.positronic.docker.desktop.update.check` | `mcp-docker desktop update check` | no | Check whether an update is available |
| `experimental.positronic.docker.desktop.update.apply` | `mcp-docker desktop update` | yes | Apply the update (interactive; auto-confirm in non-TTY) |
| `experimental.positronic.docker.desktop.start` | `mcp-docker desktop start` | yes | Start Docker Desktop |
| `experimental.positronic.docker.desktop.stop` | `mcp-docker desktop stop` | yes | Stop Docker Desktop |
| `experimental.positronic.docker.desktop.restart` | `mcp-docker desktop restart` | yes | Restart Docker Desktop |

The wrapper auto-applies `--yes` to `update` when the runtime is not a TTY
(typical in cron, `/goal`, and single-shot agent runs). When the runtime
**is** a TTY the wrapper surfaces a warning and forwards the command as-is
so the operator can confirm interactively. The wrapper sends `--no-upload`
to `diagnose` by default; pass `--upload` only when the operator
explicitly agrees.

A remote-only agent may read `status`, `version`, `engine.ls`,
`feature.ls`, `kubernetes.status`, and `logs` over HTTP through
`GET /experimental/positronic/mcp/desktop/<subcommand>`. All mutating
subcommands require a bearer token with `permission: "admin"`.

## Decision tree

When the operator asks to change the state of Docker Desktop, walk the
tree from the top. Each branch names the capability and the precondition
that selects it.

```text
operator wants X
├── X = "is it running?"                  → docker.desktop.status
├── X = "what version?"                   → docker.desktop.version
├── X = "switch Linux/Windows containers" → docker.desktop.engine.use (Windows only)
├── X = "see logs"                        → docker.desktop.logs
├── X = "see what's wrong"                → docker.desktop.diagnose (--no-upload)
│                                            then docker.desktop.logs
├── X = "is there an update?"             → docker.desktop.update.check
├── X = "apply the update"                → docker.desktop.update.apply (operator confirm)
├── X = "manage beta features"            → docker.desktop.feature.{ls|enable|disable}
├── X = "manage K8s"                      → docker.desktop.kubernetes.{status|restart}
└── X = "start/stop/restart"              → docker.desktop.{start|stop|restart}
                                            (operator confirm)
```

If a request is ambiguous — for example, "restart Docker" when there is
no `docker desktop` issue but a stuck container — read
`docker.desktop.containers.ls` first (the `mcp-docker` companion skill
covers this) and choose between `docker.desktop.restart` and
`docker.container.restart` accordingly. Do not default to restarting
Docker Desktop when a container restart will do.

## Safety contract

The mutating subcommands change global state for every container, image,
and MCP server on the host. Treat them with the same weight as a host
reboot.

**Always ask the operator before invoking any `yes` row above.** A short
sentence is enough: "Going to restart Docker Desktop, which stops every
running container. Confirm?" Even with `<projectPath>/.positronic/policy.json`
declaring `trust: "full"`, these subcommands stay operator-only.

**Never** invoke `docker.desktop.restart`, `docker.desktop.update.apply`,
or `docker.desktop.{start|stop}` from a cron job, `/goal` loop, or
background maintenance task without an operator instruction captured in
the journal for the same session.

**Never** chain a `docker.desktop.*` call with `docker.mcp.profile.*`
calls in the same script. Restarting Docker Desktop mid-profile-activate
will leave the activation lock held until the lockfile is stale-cleaned,
which can take up to the flock timeout.

**Never** pass `--upload` to `docker.desktop.diagnose` without explicit
operator consent in the current session. The bundle can include image
references, registry credentials cached locally, and partial filesystem
metadata.

## Common operations

### Confirm Docker Desktop is healthy before touching MCP

```text
docker.desktop.status              # running?
docker.desktop.version             # 4.62+ for MCP Toolkit
docker.desktop.feature.ls          # MCP Toolkit enabled?
docker.desktop.kubernetes.status   # bundled K8s only if needed
```

If `status` returns `stopped`, **stop**. Ask the operator to run
`docker.desktop.start` themselves — the agent should not be the one to
boot the host's primary service.

### Tail logs without flooding context

```text
docker.desktop.logs --tail 200
docker.desktop.logs --since 2026-09-29T10:00:00Z
```

Prefer `--tail` over `--follow`. The wrapper does not yet implement
`follow`, and the agent should not run unbounded streams from a single
shell call.

### Diagnose a broken daemon

```text
docker.desktop.diagnose --no-upload     # write bundle locally only
```

Surface the bundle path to the operator. Do not upload. Do not attempt
to read the bundle — its contents may include credentials cached locally
and are out of scope for the agent.

### Apply an update

```text
docker.desktop.update.check      # confirm an update is available
docker.desktop.update.apply      # ask operator, then run
```

`update.apply` will restart Docker Desktop as part of the update flow.
Warn the operator that any running container or MCP server will be
stopped.

### Manage beta features

```text
docker.desktop.feature.ls
docker.desktop.feature.enable mcp-toolkit
docker.desktop.feature.disable mcp-toolkit
```

Changing features restarts Docker Desktop. Confirm with the operator
before invoking `enable` or `disable`. Some features are
`docker.desktop.engine` or platform-gated — the wrapper surfaces the
gate through the response.

## Maintenance patterns

These are routine patterns the operator may ask for. None should run
without an instruction in the current session.

- **Prune dangling images:** prefer `docker image prune` over restarting
  Docker Desktop. Restarting does not free disk space.
- **Free up the VM disk on macOS:** use the in-Desktop "Clean / Purge"
  action. There is no `docker.desktop.purge` subcommand; the only
  in-scope cleanup is `diagnose` for support bundles.
- **Reset to factory defaults:** there is no `docker.desktop.reset`
  subcommand. Recommend the operator use the in-Desktop **Troubleshoot**
  menu. Do not attempt destructive resets through the wrapper.
- **Log rotation:** Docker Desktop rotates internally. Use
  `docker.desktop.logs --tail N` to keep context bounded instead of
  trying to clear the log file.

## Troubleshooting

| Symptom | Likely cause | First action |
| --- | --- | --- |
| `docker.desktop.status` returns `stopped` | App quit, reboot, or kernel panic | Ask operator to start Docker Desktop; do not auto-start |
| `docker mcp --version` not found | Plugin path missing in `~/.docker/cli-plugins/` | Read the F4 plan migration step and surface the install command |
| `docker.desktop.engine.use` fails on Linux/macOS | Windows-only subcommand | Surface "not applicable on this platform"; do not retry |
| `docker.desktop.update.apply` hangs at prompt | TTY without `--yes` passed | Surface the operator to run it interactively |
| `docker.desktop.diagnose` exits 1 with permission error | Diagnostics cannot write to bundle directory | Surface the bundle path; ask operator to free disk |
| `docker.desktop.feature.enable` does not survive restart | Feature requires a paid plan | Surface the message; do not loop the call |
| MCP servers failing after restart | Activation lock not yet released by stale flock | Wait 30s; rerun `mcp-docker profile show` to confirm; then retry `profile activate` |

When the symptom is "an MCP server is misbehaving", prefer the
`mcp-docker-workflow` skill — that surface runs `docker mcp` and
container diagnostics. Reach for `docker.desktop.*` only when the host
process itself is suspect.

## Boundaries

- **Never** run `docker.desktop.*` outside the capability table. The
  `positronic-mcp-docker` package owns the surface.
- **Never** install, remove, or replace Docker Desktop from the agent.
  Installation is operator-only.
- **Never** use `docker.desktop.*` to bypass audit logging on
  `docker.mcp.*` calls. The two surfaces write to separate audit log
  streams and both must be intact for the audit trail to be useful.
- **Never** assume `docker.desktop.kubernetes.status` is relevant to the
  MCP workflow. The bundled K8s cluster is independent of the MCP
  Gateway and most MCP servers do not use it.
- **Never** invent subcommands. If a request maps to a subcommand that
  does not exist in the table, say so plainly and ask the operator how
  they would like to proceed.
- Do not propose destructive host changes (factory reset, full uninstall)
  through the wrapper. There is no capability for them; route the
  operator to the in-Desktop UI.

## Verify and hand off

Before finishing:

1. Call `docker.desktop.status` and confirm the post-action state
   matches the operator's request.
2. Call `docker.desktop.version` and confirm the wrapper is talking to
   Docker Desktop 4.62+ (the minimum for full MCP Catalog support).
3. If a mutating subcommand ran, read the corresponding audit entry
   through the runtime's audit endpoint and confirm `exit_code: 0` and
   `duration_ms` is reasonable (under 60s for `restart`, under 120s for
   `update`).
4. If the operator asked for an action the wrapper does not support,
   surface the missing capability, not a guess at how to fake it.

Return a short summary: which subcommand ran, before/after state, the
audit id for any mutating call, and the next recommended action (usually
"operator runs `/mcp` to confirm MCP profiles reactivated").