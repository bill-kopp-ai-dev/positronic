---
name: docker-desktop
description: Inspect Docker Desktop status and guide explicitly requested Desktop CLI maintenance; use the MCP workflow skill for digest-pinned MCP images, catalogs, servers and profiles.
---

# Docker Desktop CLI

Use this skill for Docker Desktop itself: status, updates, logs, diagnostics and
Kubernetes managed by Desktop. Use `mcp-docker-workflow` for Docker MCP
catalogs, servers, profiles and the legacy Positronic MCP image pull. Docker
Desktop maintenance is separate from Docker Engine image operations. The
standalone Docker MCP plugin can work with Docker Engine without a running
Desktop. `docker desktop status`, the selected `docker context` and
`docker mcp --version` answer different questions.

## Check the installed CLI

Run `docker desktop --help` and the relevant `docker desktop <command> --help`
before choosing a command or flag. On the verified Linux host, the CLI offers
`status`, `version`, `logs`, `start`, `stop`, `restart`, `update`, `diagnose` and
`kubernetes`; it does not offer `engine` or a top-level `feature` command.
Desktop 4.63+ is the documented baseline for MCP profiles when Desktop is the
substrate. Do not infer that Desktop is required when a standalone MCP plugin
and Docker Engine are available.

For inspection, use the commands the installed CLI supports:

| Need | Command |
| --- | --- |
| Desktop state and CLI version | `docker desktop status`; `docker desktop version` |
| Available Desktop update | `docker desktop update --check-only` |
| Desktop Kubernetes state | `docker desktop kubernetes status` |
| Desktop logs | `docker desktop logs` |

Bound log output in the caller and treat it as host-sensitive data. Do not
invent `logs --tail`. Use `docker context ls` or `docker info` separately to
check Engine connectivity; a stopped Desktop status alone does not establish
whether `docker mcp` works. If the Desktop CLI is absent, report Desktop
operations unavailable without treating the MCP capability as unavailable.

The current Positronic capability has no general image list, build, remove or
prune operation. Its `mcp pull <manifest>` command pulls only a registered
F2.1 MCP image pinned by `@sha256:`. F5 profile validation checks the catalog
content digest and the server's pinned image; it does not manage arbitrary
Docker images. Use the MCP workflow skill for either path.

## Changes to Desktop

The Positronic Desktop adapter and its authorization gate are not implemented
yet. Direct `docker desktop` execution is a host operation outside Positronic's
MCP policy and audit. Perform it only for an explicit operator request through
the normal shell authorization path; do not present it as a `docker.desktop.*`
capability or expose it for autonomous agent invocation.

Installed commands include `start`, `stop`, `restart`, `update`,
`kubernetes reset-cluster` and `diagnose`. `diagnose` creates a local bundle;
`diagnose --upload` sends it outside the host and needs a separate explicit
request. `update --quiet` can apply an update without interaction, so use it
only when that behavior was requested. If `update` asks for interaction,
report that it needs the operator. Check help before any platform-specific
`engine` or feature action. Do not assume `update --yes`, `update check`,
`kubernetes restart` or `diagnose --no-upload` exist.

Do not expose logs or diagnostics over HTTP until server-side authentication
is implemented. Skill instructions do not provide an authorization gate.
