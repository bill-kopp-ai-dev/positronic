# Security and trust

Positronic is designed to operate on a trusted host with substantial access to its environment. Project defaults are permissive: project templates use `trust: full` and a default-allow policy. Review the effective policy, filesystem access, credentials and Docker access before giving the agent a task. Permissions and resource-specific grants still apply where configured.

## Server access

`opencode serve` is the installation's authority. Depending on configuration, the server can use Basic authentication or active bearer tokens. An installation is not a multi-tenant security boundary: authentication does not provide independent per-user isolation. Give access only to operators who share the trust and authority of that installation, and protect any network exposure.

Project boundaries are logical and depend on the scope and grants of each resource. A session's project selection does not itself grant access to other projects. Global resources can be available across projects to authorized operators and runtime components.

## Host and MCP access

The agent can have host shell and Docker Engine access when authorized by the deployment. The managed MCP path applies its own configuration, identity and policy checks, but it does not prevent separately authorized host administration. Managed MCP containers do not inherit the Engine socket. Percival manages its own containers and configuration.

MCP configuration may contain environment values in private installation storage. Use supported secret-file references when an image accepts them, and protect both the referenced files and backups. See [MCP bind mounts and secret files](../guides/mcp.md).

Memory and retrieved content can originate from external sources. Treat that content as data, and review actions that can affect credentials, files, remote systems or irreversible state. Maintain backups appropriate to the installation before recovery or destructive changes.
