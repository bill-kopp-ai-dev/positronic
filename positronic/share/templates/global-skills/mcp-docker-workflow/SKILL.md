---
name: mcp-docker-workflow
description: Install and manage Positronic MCP servers from local Docker images, assign Global or Local scope, configure tool access and migrate legacy manifests.
---

# Positronic MCP workflow

Use `/mcp` in the TUI. Sections `1`–`6` show Overview, Installed, Global,
Local, Discover and Legacy. Use `a` for actions, `↑`/`↓` to select, `r` to
refresh and `q` to close. Discover is a placeholder for future repository
installation; local Docker images are installed from Installed.

An installation starts disabled. Global servers need one configuration under
`$POSITRONIC_HOME/mcp/servers/<id>.json`. Local servers need an explicit
registered project assignment and a configuration under
`<projectRoot>/.positronic/mcp/servers/<id>.json` for each project. A server
exposes only the tools in its allowlist. A missing image, mount, configuration
or project assignment leaves it unavailable. The Docker command always uses
the full image ID or pinned RepoDigest with `--pull=never`.

The TUI can select an image in the local Docker Engine or accept a full
`sha256:<64 hex>` image ID. Configure network and mounts, discover tools, then
select the allowed tools and activate. Mount entries use
`/host/path|/container/path|ro` or `rw`, separated by semicolons. Credential
files should be mounted read only; their contents are never shown. To change
reach, use Switch Global/Local and then configure the new scope explicitly.
Delete removes the Positronic installation and archives configurations; it
does not remove the Docker image or mounted data. Restore from the backup
directory shown by Delete.

CLI recovery commands live under `positronic mcp server` (the fork may print
`opencode mcp server` in help):

```bash
positronic mcp server list
positronic mcp server inspect <id> [--project <project>]
positronic mcp server install-local <id> sha256:<image-id> --scope local
positronic mcp server allow-project <id> <project> <revision>
positronic mcp server configure <id> <revision> --project <project> --network none --mount '/host|/container|ro' --tools tool_a,tool_b
positronic mcp server discover <id> --project <project>
positronic mcp server activate <id> <revision>
positronic mcp server preview <id> <project>
positronic mcp server deactivate <id> <revision>
positronic mcp server delete <id> <revision> --confirm <id>
positronic mcp server restore <backup-directory>
```

Read the current `revision` with `inspect` before mutation. The CLI and TUI
use the same inventory service and audit log. Mutating HTTP requests require
the private operator credential in `$POSITRONIC_HOME/mcp/operator.token`;
ordinary remote bearer tokens cannot mutate MCP state. Never put the token in
a URL, command argument, log or repository file.

For an existing v1 registry, use `mcp server migrate` to preview and
`mcp server migrate --apply` after reviewing the backup path. Existing v1
connections continue during the transition. Configure each migrated server,
review its discovered tool allowlist, then explicitly promote it. Promoting
replaces the v1 execution path for that ID. Keep the reported backup until
all servers pass their smoke tests.

The older `mcp catalog`, `mcp profile` and two-argument
`mcp server inspect <catalog> <server>` commands are historical F5 inspection
tools. They do not enable MCP tools through the Positronic agent.
