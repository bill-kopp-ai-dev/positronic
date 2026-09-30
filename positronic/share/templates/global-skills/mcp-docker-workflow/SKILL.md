---
name: mcp-docker-workflow
description: Inspect installed Docker MCP catalogs and Positronic project profiles, then validate or reconcile a v2 profile using the commands currently implemented in the MCP capability.
---

# Docker MCP workflow

Use `positronic mcp` for the implemented capability commands (the fork may
print `opencode mcp` in help). Check `positronic mcp catalog --help`,
`positronic mcp profile --help` and `docker mcp --version` on the target host.
The F5 validation host used plugin v0.43.3; check the installed version on
each host. Docker Desktop is optional when the standalone MCP plugin and
Docker Engine are available; use `docker-desktop` for Desktop maintenance.
If the Positronic commands are absent, limit work to read-only Docker MCP
inspection and report that reconciliation through the capability is unavailable.

## Commands available now

| Task | Positronic command | Effect |
| --- | --- | --- |
| List or inspect installed catalogs | `mcp catalog list`, `mcp catalog show <ref>`, `mcp catalog servers <ref>` | Read only |
| Check exact catalog content | `mcp catalog verify <ref> sha256:<64-hex-digits>` | Read only; requires an installed catalog |
| Inspect a catalog server | `mcp server inspect <ref> <server>` | Read only |
| List or inspect Docker profiles | `mcp profile list`, `mcp profile show <id>` | Read only |
| Compose and check a project specification | `mcp profile preview <projectRoot>`, `mcp profile validate <projectRoot>` | Read only |
| Create or verify a managed Docker profile | `mcp profile reconcile <projectRoot>` | May change Docker; writes audit events after preflight and a marker for a new profile |

Prefix the table's commands with `positronic` (or this fork's `opencode`
binary, after checking its help). The current CLI has no F5 catalog pull or
publish, profile activation, tool editing or policy editing command. Do not
use the legacy `mcp activate`, `deactivate` or `pull` as F5 aliases: they act
on F2.1 manifests. Legacy `up`, `down`, `logs` and `containers` concern only
broker-owned F2.1 containers, never Gateway containers.

## Validate, reconcile and inspect

1. Identify the Positronic project root containing `.positronic/project.json`.
   V2 activation is read from `$POSITRONIC_HOME/mcp/activation.json` and the
   project's `.positronic/mcp.json`. Selected specifications live under
   `$POSITRONIC_HOME/mcp/profiles/<name>.json` or
   `<projectRoot>/.positronic/mcp/profiles/<name>.json`. Local servers override
   global servers with the same ID. Do not overwrite a v1 activation as an
   inspection step.
2. Run `mcp profile preview <projectRoot>`, then
   `mcp profile validate <projectRoot>`. Validation compares each versioned OCI
   catalog reference with its recorded **catalog content digest**, and checks
   the server's pinned local image and tool names. A catalog tag is not an
   image digest. `:latest`, unpinned images, remote servers and ambiguous tool
   ownership cannot pass this workflow. Preview and validation do not activate
   a server for the agent.
3. For an explicit operator request, run `mcp profile reconcile <projectRoot>`.
   It creates or verifies a content-addressed Docker profile, disables all
   server tools before enabling the specified allowlist, and writes
   `<projectRoot>/.positronic/mcp/gateway.json` only after verification.
   Reconciling an existing matching profile verifies it without rewriting
   the marker. Docker mutation starts only after an audit entry is persisted
   in `$POSITRONIC_HOME/logs/audit.jsonl`; validation failures before that
   point may have no audit event. If reconciliation fails, report the error
   and inspect the prior marker. Do not edit or remove an unrelated profile.
4. Read the returned profile ID and inspect it with
   `docker mcp profile show <id> --format json`. Confirm each server's image,
   catalog reference and `tools` array. `tools: null` means all server tools
   are enabled; `[]` means none. `docker mcp profile tools <id>` requires a
   mutation flag and is not an inspection command. Treat a mismatch as a
   failed reconciliation.

`policy.mcp.trustedCatalogs` requires exact `{reference, digest}` project
opt-in, with optional global and workspace restrictions. The lookup exists,
but the F5 agent discovery and call gate, Gateway injection and invocation
audit are still pending. A reconciled profile is **not** available to the
agent through F5. Docker's `dynamic-tools` may add internal tools such as
`mcp-add` even when the profile has a narrow allowlist; do not publish them
to the agent. `docker mcp tools call` and a manually started Gateway bypass
Positronic's future gate and audit. The Gateway `stdio` process is long lived
and must not use the adapter's short command timeout.
