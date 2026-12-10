# Start your first session

Install and start the native service before opening the TUI. If you deferred startup or your shell finds a different `positronic`, follow the instructions for your platform. [Open Positronic](installation.md#open-positronic)

1. Run `positronic` to open the TUI connected to the configured server.
2. Enter `/connect` and follow the provider's authentication flow. Keep credentials private and review the provider's terms and costs.
3. Enter `/models` and select an available model.
4. Start with a small request, such as asking the agent to explain what it can access. Review its proposed or completed actions and the effective permissions.
5. Use `/projects-navigator` to select a registered project, or `/project-create` to create one with the agent. A session's project selection and the operator's global selection are distinct; confirm the selection shown in the TUI.

Type `/` to discover commands available in the current context. The [slash command reference](../reference/slash-commands.md) covers projects, journal, memory, schedules and skills. Exiting the TUI does not stop the native server; use `systemctl --user status positronic-broker-native.service` to inspect it.
