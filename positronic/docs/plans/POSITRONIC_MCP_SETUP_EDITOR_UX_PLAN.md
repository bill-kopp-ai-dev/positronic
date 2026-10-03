# MCP setup editor: guided configuration

## Goal

Complete a Local or Global MCP profile in one editor. Show available choices, discover tools from the unsaved network and mount draft, and make the result of saving explicit.

## Flow

1. Open setup for one project, every pending project, or Global. Preload the selected profile. Show the destination project roots and whether a writable mount will be shared.
2. Choose exactly one network mode: `none` (default, isolated), `bridge` (network access), or `host` (host networking, advanced).
3. Add zero or more mounts as separate rows. Each row has a host source path, a container target path, and a read-only/read-write choice. Offer relevant existing paths, including the current project root and the documented Notes vault; allow browsing host paths and manual entry. Validate paths before discovery or save.
4. Run tool discovery using the unsaved network and mounts. Show each returned name and description as an unchecked checkbox, preserving previously allowed names when editing. If discovery fails, reveal an advanced field for known tool names. Selecting no tools is allowed as a saved draft, clearly labeled as incomplete.
5. Show a live summary of project count, network, mounts and allowed tools. Save the complete profile once per destination. Confirm only when the same writable source is about to be shared across multiple projects.
6. Refresh the MCP overview and report the resulting state. A profile with no tools stays at `pending-tools`; never call it complete.

## Backend contract

- Extend the operator-only discover command with an optional network/mount draft. Validate its shape, mount sources and image before starting Docker; do not persist the draft.
- Return tool names and descriptions from `tools/list`.
- Add an operator-only path browser that returns entry names and kinds, never file contents. Keep browsing bounded and resolve absolute paths on the broker host.
- Preserve the existing revision checks and `save-config` behavior; no storage schema change.

## Verification

- Service tests: draft command validation and unchanged persisted profile.
- TUI tests: initial values, network/mount choices, tool checkbox selection, draft labeling, validation and final payload.
- API contract tests for discovery response and path browser, package typechecks, and an isolated smoke if Docker is available.

## Execution (2026-10-02)

- The editor now exposes network choices, mount rows with a host path browser, contextual source suggestions, tool discovery with checkboxes and descriptions, an advanced manual fallback, and a live summary. Saving with no tools is labeled as a draft.
- The operator-only command discovers tools from unsaved network and mounts. It reports expected validation failures in the editor and does not alter the saved profile. The path browser returns file names and kinds only.
- Focused verification: 26 managed service tests, 5 TUI tests, and 14 HTTP contract/authorization tests passed. The scoped typecheck for 12 packages passed. `git diff --check` passed.
- An isolated smoke used the local `positronic/notes:0.1.5-local` image, a temporary writable vault, `network: none`, and no saved profile. `tools/list` returned 12 tools, including `notes_get_status`; the profile remained absent. Temporary files were removed.

## Follow-up fixes (2026-10-02)

- MCP discovery now discards the child process stderr so server diagnostics cannot overwrite the interactive TUI. Tool descriptions are ANSI-stripped and shown as a one-line preview.
- The allowed-tools list has a Select all/Clear selection action. Permissions remain unchecked until the user selects them.
- The setup scroll area is sized to its content within terminal limits and returns to the top when focus returns to the network choices.
