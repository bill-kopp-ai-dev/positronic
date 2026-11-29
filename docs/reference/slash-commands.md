# Positronic TUI slash command guide

This reference describes commands entered after `/` in the TUI. Available commands depend on the current route, configuration and server version.

Commands operate against the configured server. A command may open a screen, execute a local action, or send a prompt for the agent to interpret; a prompt does not guarantee that an action succeeds.

- **Screen commands** open an interface. Actions taken within a screen can change state.
- **Conversation commands** send instructions to the agent, which interprets them using available tools and permissions.
- **Session commands** are available when a session is open.

Enter `/` on the home screen for the complete list.

---

<a id="projetos"></a>
## Projects

There are three distinct project states: the local target for the next session on Home, the current conversation's effective selection, and the operator's persisted global selection. The TUI labels these states separately.

### `/projects-navigator`

Opens the project navigator, the main way to view, open and close projects. This is not a conversation command: the panel opens directly. The list first highlights the route's effective selection: the conversation binding in Chat or the explicit next-session target on Home. The operator's persisted global selection appears in its own section; the cursor only inspects.

In Chat, Enter first binds the project to the conversation and only then opens the same project in the global selection. On Home, a confirmed global open is reflected in the local target. If one step succeeds and the next fails, the panel shows the partial result and allows reconciliation or retry only of what has not yet been confirmed.

Shortcut: `ctrl+shift+p`

### `/projects-list`

Deterministically lists projects in the active instance's registry without consulting the model or falling back to session context. It accepts no arguments or flags. The response preserves summaries and unreadable capsule entries (`projectRoot` and `issue`); the session's effective selection remains subject to ADR 0007 precedence.

### `/project-open`

Deterministically opens a project by name, key or absolute path in the local operator interface. Ordinary HTTP attach is refused; the model is not given a tool for this mutation. The response separates confirmation of the operator's persisted selection from authorized Journal reading. The effective selection of a session already associated with another capsule may remain different.

Example: `/project-open my-project`

With an open session, the selection is sent for the current `sessionID` with an expected revision and an idempotent request ID. History stays in the same session and the effective location changes only after durable confirmation. If the session is busy, the revision is stale or the capsule unavailable, the command preserves the text for retry and shows the error; it does not report success based on the submitted name. If placement is confirmed but the capsule becomes unavailable, or Journal fails after commit, the TUI reports the partial result without undoing the selection. On Home, the command prepares the next session's target and does not write the global selection; that deliberate write occurs when confirming Enter in the Navigator.

### `/project-close`

Closes the current effective selection. In an open session, it records an explicit durable selection (`global`) on the same `sessionID`, retaining history and HOME location; on Home, it only clears the next session's target. The command accepts no arguments and does not delete the operator's persisted global selection. Closing is not reversed by fallback to that selection.

### `/project-create`

Creates a new project and interactively configures the R&D brief in conversation with the agent.

### `/projects-clone`

Clones a repository and configures it as a Positronic R&D project.

### `/project-delete`

Permanently deletes a project directory and everything inside it. **This cannot be undone.** Use with care.

---

<a id="journal-e-memory"></a>
## Journal and Memory

### `/journal-navigator`

Opens the Journal navigator, with a list of notes and maintenance mode.

Shortcut: `ctrl+shift+j` — the `/journal` alias also works

### `/journal-add`

Asks the agent to write a Journal note. You provide the text and it writes the note in the appropriate format.

Example: `/journal-add decided to use Bun 1.4.2 because of the .txt resolution bug`

### `/journal-read`

Reads Journal notes.

Accepts: `--target name/key/global`, `--text`, `--note`, `--cursor`, `--limit`

Example: `/journal-read --limit 5`

### `/memory-care`

Reviews Journal and Memory maintenance conversationally.

### `/memory-navigator`

Opens the Memory navigator.

Shortcut: `ctrl+shift+e`

---

<a id="objetivos-e-rotinas"></a>
## Goals and schedules

### `/goal-workshop`

Opens the Goal Workshop to create or edit the session goal. The workshop shows continuation opt-in and state; opening it does not trigger a review.

Shortcut: `ctrl+shift+g`

### `/goal`

Creates or edits the active session goal through conversation.

### `/schedule-workshop`

Opens the schedule workshop.

Shortcut: `ctrl+shift+s`

### `/schedule-add`

Creates a durable schedule: by cron, interval, or a single occurrence.

Example: `/schedule-add review the metrics every day at 9`

### `/schedule-list`

Lists durable schedules and their next run times.

Shortcut: `/schedule` (server alias)

### `/schedule`

A shorter alias for `/schedule-list`.

### `/schedule-pause`

Pauses a durable schedule.

---

<a id="operação-do-agente"></a>
## Agent operations

### `/agent-harness`

Opens Agent Harness: global agent identity and project context.

Shortcut: `ctrl+shift+a`

### `/agent-stats`

Opens the read-only Agent Stats panel. The `1 Agent`, `2 MCP` and `3 Projects` tabs show agent memory consumption, visible MCP instances and the project inventory. No key sends a prompt or changes the session project. `Enter` measures only the selected project. `Space` pauses sampling on the Agent or MCP tab. `Esc` returns to the originating route. Kernel peak and sampled maximum are different numbers; a missing metric appears as `—`. Availability and metrics depend on the installed release.

### `/heartbeat-monitor`

Opens the heartbeat monitor.

Shortcut: `ctrl+shift+h`

### `/heartbeat`

Manages the agent’s global heartbeat.

### `/skills`

Lists installed skills. This is the read-only counterpart to `/skill-workshop`, which opens the editing workshop.

### `/skill-workshop`

Opens the Skills Workshop to create, edit and review skills.

Shortcut: `ctrl+shift+k`

### `/skill-list`

Lists installed global and local skills.

### `/skill-show`

Displays the `SKILL.md` of a global or local skill.

### `/skill-create`

Drafts a new skill for review. A convenience shortcut to the workshop.

### `/skill-edit`

Edits a local skill in place or prepares an update to a global skill.

### `/skill-delete`

Deletes a local skill or prepares the removal of a global skill.

---

<a id="servidores-mcp"></a>
## MCP servers

MCP servers remain in Docker containers. Their management and availability depend on the Engine and the active instance configuration, including with the native target.

### `/mcp-navigator`

Opens the MCP server manager to install, remove, start and stop servers.

Shortcut: `ctrl+shift+m`

Use `/mcp-navigator` to open the Positronic manager; `/mcps` opens the separate MCP connection control.

### `/mcps`

Starts and stops MCP servers without leaving chat.

---

<a id="sessão"></a>
## Session

These commands appear only when a session is open.

### `/share`

Generates a public session link.

### `/unshare`

Revokes the public link.

### `/rename`

Changes the session title.

### `/fork`

Creates a new session from the current point.

### `/timeline`

Shows the session timeline.

### `/compact`

Summarizes the session to free context.

Shortcut: `/summarize`

### `/undo`

Undoes the last message change.

### `/redo`

Redoes the undone change.

### `/timestamps`

Shows or hides message timestamps.

### `/thinking`

Shows or hides model reasoning.

### `/copy`

Copies the last message to the clipboard.

### `/export`

Exports the session.

---

<a id="navegação-e-sessão-nova"></a>
## Navigation and new sessions

### `/sessions`

Lists sessions to switch between.

### `/new`

Starts a new session.

### `/diff`

Opens the diff viewer.

---

<a id="ambiente"></a>
## Environment

### `/agents`

Changes the agent.

### `/models`

Changes the model. Enter `/mo` as a shortcut.

### `/variants`

Changes the model variant when the model has variants.

### `/connect`

Connects a model provider.

### `/status`

Shows current status: model, project, session and servers.

### `/debug`

Shows debug information.

### `/editor`

Opens the editor.

### `/move`

Moves the session to another project directory.

### `/init`

Guides creation of a project `AGENTS.md`. The agent asks what the project does and writes the file with the agreed conventions.

### `/review`

Reviews code changes. Accepts `commit`, `branch` or `pr`; without an argument, reviews uncommitted changes.

---

<a id="sistema"></a>
## System

### `/themes`

Changes the theme.

### `/help`

Help.

### `/exit`

Exits the application. The `/q` shortcut also exits.

---

<a id="notas"></a>
## Notes

- The TUI command list is organized by its own ordering; this guide groups commands by task.
- **Some commands change meaning with context.** `/share` is available only with an open session; `/workspaces` appears only when `OPENCODE_EXPERIMENTAL_WORKSPACES` is enabled.
- **MCP server prompts do not appear in the list.** They are for the agent to use, not for you to type. They remain available to ACP and the CLI.
- **A name can exist in two places.** If the TUI and server have a command with the same name, the TUI command takes precedence. This applies to `/projects-navigator`, `/agent-harness` and `/schedule-workshop`.
