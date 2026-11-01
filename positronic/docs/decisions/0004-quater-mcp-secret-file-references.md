# ADR 0004-quater — MCP secret-file references

- **Status:** Accepted by Bill Kopp on 2026-10-31 for local implementation.
- **Scope:** Positronic Native MCP Manager configuration; no existing server is
  reconfigured or activated by this decision.
- **Related:** ADR 0004-ter, AgentMail Stage-2 R-18/A-008.

## Decision

When an MCP supports a `*_FILE` configuration variable, the operator supplies
an absolute path to an existing host file. The manager stores the path reference
in its private MCP configuration, verifies that the source is a regular
non-symlink file, and mounts it read-only at `/app/.secrets/<lowercase-name>`.
The launched MCP receives `<NAME>_FILE` pointing to that in-container target;
the manager does not read, copy, or place the file contents in environment
values, command arguments, previews, or audit records.

Use the dedicated `--secret-file NAME=/absolute/host/path` configuration
option. Its mapping is typed as a secret mount, and the corresponding
`NAME_FILE` variable is derived from the declared target. A literal `NAME`
environment value cannot coexist with that mapping. Host ownership/ACLs still
need to permit the image's effective UID to read the file; the manager must not
change host permissions automatically.

## Consequences and verification

- The path is private manager configuration, not a secret value; read-only
  container access does not alter host-side ownership or permissions.
- Existing generic mount configurations remain valid. No secret file, path,
  mount or environment value is inferred from metadata alone.
- Local tests must verify command projection, redaction, read-only mode, regular
  file/symlink rejection and that no literal content is read or emitted.
- Runtime verification remains disabled until the operator configures an
  explicit file reference through the supported Positronic interface. This ADR
  does not authorize installation, activation, publication, or production
  mutation of AgentMail.
