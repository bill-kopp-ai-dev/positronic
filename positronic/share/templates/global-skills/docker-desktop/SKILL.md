---
name: docker-desktop
description: Check Docker Desktop CLI availability and use only verified Desktop commands with operator authorization.
---

# Docker Desktop

Docker Desktop is optional for a standalone Docker MCP plugin. Check
`docker desktop --help` and the relevant subcommand help on the target host.
Do not promise Desktop operations when the CLI is absent. Docker Desktop
4.63+ is the baseline for the documented MCP profile workflow.

Documented read commands include `status`, `version`, `logs`,
`update --check-only`, `kubernetes status` where available, and `engine ls`
on Windows. Limit log output in the caller; the reference does not document
`logs --tail`.

Documented mutations include `start`, `stop`, `restart`, `update`,
`engine use` on Windows, `kubernetes reset-cluster`, and supported feature
subcommands. Inspect installed feature help before using one. `diagnose`
creates a local bundle; `diagnose --upload` sends it outside the machine.
Do not use `update --yes`, `update check`, `feature ls`,
`kubernetes restart` or `diagnose --no-upload` as presumed CLI contracts.
If `update` needs interaction, report `interaction-required`.

Mutations require operator authorization enforced by Positronic code in
every exposed interface. Upload requires separate explicit consent. Host
logs and diagnostic data require authentication before HTTP exposure. A
skill instruction is not an authorization gate. Until the F5 Desktop
adapter and its gate are implemented, report the capability unavailable
rather than issuing an unmediated shell command on behalf of the agent.
