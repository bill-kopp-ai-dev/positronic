---
name: mcp-docker-workflow
description: Install and manage Positronic MCP servers from local Docker images, assign Global or Local scope, and configure tool access.
---

# Positronic MCP workflow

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

The TUI can select an image in the local Docker Engine or accept a full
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
command did not create an installation in the isolated D10 smoke; use the TUI
for a fresh install until that CLI path is corrected and re-exercised.

```bash
positronic mcp server list
positronic mcp server show <id> [--project <project>]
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
