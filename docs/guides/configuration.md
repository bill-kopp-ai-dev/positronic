# Configuration

The installed native deployment records its settings in `~/.config/positronic/native.json`; treat this file and its referenced credentials as private. The installer chooses the Positronic home, project parent, server port, profile and optional OpenCode configuration. For a new installation see [Installation](../getting-started/installation.md). For an existing one, inspect its effective settings and preserve its paths and credentials before making changes.

| Setting | Purpose | Default for a new native installation |
| --- | --- | --- |
| Positronic home | Identity, journal, memory and runtime state | Set explicitly with `--home` |
| Projects parent | Registered projects live under `Projects/` | Account home; set with `--projects` |
| Port | Local server listener | `4096`; set with `--port` |
| Profile | `standalone` or Docker-backed MCP management | `docker`; set with `--profile` |
| OpenCode config | Model, provider and other application settings | Release example when no explicit file exists |

To supply an existing OpenCode configuration, use the installer's `--opencode-config` with its absolute path. Use `/connect` and `/models` in the TUI to configure a provider and select a model. Do not paste API keys into documentation, issue reports or command transcripts.

The example application configuration permits several agent tools by default. Project templates also use a permissive policy. Review effective permissions and grants for your environment; see [Security and trust](../concepts/security-and-trust.md). Memory defaults to Graphify; the example leaves recall disabled. Heartbeat and Dream are opt-in, and managed MCPs require their own configuration and activation. See [MCP bind mounts](mcp.md) and the [capability reference](../reference/capabilities/README.md).

Changing source files in a checkout does not change an installed release. Upgrades and configuration changes affecting an existing deployment require preserving its current authority and recovery path.
