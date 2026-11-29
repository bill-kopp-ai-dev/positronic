# Positronic security

The agent uses the host permissions, credentials, and services available to its process. Product policies control operations within that environment. Use operating-system isolation where the deployment requires a security boundary.

- Protect the configured server endpoint and its credentials. Prefer loopback for local use and configure authentication before exposing a server. [Security and trust](docs/concepts/security-and-trust.md)
- Treat administrative access to a rootful Docker Engine as privileged host access. Managed MCP containers do not inherit the Engine socket. Review the access, mounts, and data each MCP needs. [MCP configuration](docs/guides/mcp.md)
- Protect Positronic HOME, configuration, and backups. Use the procedure that matches your installed release and deployment. [Installation and recovery](docs/README.md#operate-and-recover)

## Reporting a vulnerability

Positronic has yet to designate a public vulnerability disclosure channel. OpenCode's reporting process covers upstream OpenCode. Keep credentials and private deployment details out of public reports.
