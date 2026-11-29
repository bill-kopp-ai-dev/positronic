# Preparing MCP bind mounts

This guide covers **MCP server** containers, which continue to use Docker including when the agent runs natively.
The available manager and its readiness depend on the installed release and configuration. Do not modify Percival containers
through the Positronic manager.

The broker checks whether a path exists and whether its own user can access it.
This does not prove access by the container user. Before saving a profile,
identify the deployment's Engine and inspect the image pinned there:

```sh
docker image inspect IMAGE --format '{{.Config.User}}'
```

Prepare the directory and existing files for the image's effective UID/GID,
respecting the Engine's user namespaces and the entrypoint's contract. Source
paths must be absolute and visible to the Engine host; a path available only in
the containerized agent's private filesystem is not a valid source for a host
Engine. Do not grant global access or run the image as root to work around this.
If the entrypoint changes user, consult its documentation as well. A writable
mount requires read, write and traversal access to the directory.

In the Notes image from issue 0017, `Config.User` is `65532:65532`. For a
**new, empty vault** on a local Docker Engine without UID remapping, a specific
ACL allows the directory to be shared without granting access to other users:

```sh
getfacl -p /path/to/vault > vault-acl.backup
setfacl -m u:65532:rwx /path/to/vault
```

Existing files may need their own ACL; do not apply changes recursively without
reviewing the contents and intended permissions. Preserve the previous ACL and
use `setfacl --restore=vault-acl.backup` to revert. The ACL mask can cause `stat`
to display additional group bits; `getfacl` is the evidence of who received
access. The broker does not automatically change ACLs, ownership or mode.

Use **Discover tools** to validate the handshake with these mounts, then
**Reconnect** to reconcile the instance. `Setup complete` proves configuration
completeness; `Ready` requires the client, catalog and container of the current
generation. Vault denial appears as `container-vault-access-denied (initialize)`.
The audit retains this recognized message after cleanup. Arbitrary stderr is
drained and discarded; only the byte count and stage code are published when
the message is not recognized.

Containers with `percival.mcp-docker.*` produce `legacy-label-schema`. They are
neither adopted nor removed and do not prove Positronic broker availability.

<a id="arquivos-de-segredo"></a>
## Secret files

For an MCP that declares support for `*_FILE`, configure a reference to an
existing file without copying its contents into the environment or configuration:

```sh
positronic mcp server configure agentmail <revision> \
  --network bridge \
  --secret-file AGENTMAIL_API_KEY=/home/user/.config/agentmail/api_key \
  --secret-file AGENTMAIL_INBOX_ID=/home/user/.config/agentmail/inbox_id \
  --tools mail_get_status
```

The manager validates regular, non-symlink files, mounts them read-only at
`/app/.secrets/<lowercase-name>` and derives `AGENTMAIL_API_KEY_FILE` and
`AGENTMAIL_INBOX_ID_FILE`. Adding a file reference removes a previously saved
literal value for the same secret and preserves other environment variables.
The configuration saves only host paths and `*_FILE` variables; do not use
`--env` to provide secret values. The file must be readable by the image's
effective UID/GID; the manager does not change ownership, ACLs or mode. Replace the example server, revision, paths and tool name with values for your installation.
