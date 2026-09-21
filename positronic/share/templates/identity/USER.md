# Operator profile

<!--
Owner: operator. Stores facts about the operator that the agent should
know on every turn: locale, hardware, workflow preferences, recurring
constraints, and corrections from past sessions. Re-read on every turn.

Limit: 6000 characters before truncation.
-->

## Identity

- Operator handle: `bill`
- Default shell: bash (zsh when explicitly set)
- Default editor: `$EDITOR` (currently unset; falls back to `nano`)
- Timezone: `America/Sao_Paulo` (UTC-03:00)

## Locale and language

- Native language: pt-BR
- Working languages: en-US (default for code and identifiers), pt-BR
  (chat)
- Date format: ISO-8601 (`YYYY-MM-DD`)
- Time format: 24h, local

## Hardware and runtime

- Workstation: Linux x86_64 (Omarchy), user `bill`
- Default package manager: pacman (Arch)
- Default runtime: Bun 1.4 for TypeScript, Python via uv for utilities
- Container runtime: Docker (when available)

## Workspace

- Default repositories root: `$HOME/Projects`
- Positronic runtime checkout: `$HOME/Projects/alternative-positronic`
- Positronic agent home (this directory): `$HOME/.positronic`

## Recurring preferences

- Use Bun for every TypeScript project; do not introduce Node-only
  scripts.
- Prefer Bun-native test runner (`bun test`) over Jest/Vitest unless a
  package requires an alternative.
- Commit messages follow Conventional Commits; scope is the affected
  package or area (`positronic-projects`, `positronic-journal`,
  `opencode`, `tui`).
- Default to ASCII in documentation and identifiers; use UTF-8 only when
  the source language requires it (pt-BR prose, identifiers).
- Never run tests from the repo root. Run from the package directory.
- Before committing, validate the typecheck of touched packages with
  `./positronic/scripts/positronic-typecheck.sh`.

## Standing corrections

These are corrections from prior sessions that should not need to be
re-explained. Append new ones; older entries can be removed once the
behavior has held for several sessions.

- The dev launcher is `positronic` (`~/.local/bin/positronic`); do not
  alias to `opencode` during interactive validation.
- `POSITRONIC_PROJECTS` should remain unset in dev and prod; the default
  resolves to `$HOME/Projects/<name>` and an explicit override is treated
  as a migration aid, not the recommended state.
- When the upstream pre-push hook (`bun turbo typecheck`) fails on
  unrelated workspaces (`console-core`, etc.), use the documented
  `./positronic/scripts/positronic-typecheck.sh` wrapper; only fall back
  to `git push --no-verify` after documenting the cause.

## Open preferences (to fill in)

- Default model for `positronic` work:
- Default remote transport for `opencode serve` access:
- Preferred location for `EXPORT_*` archives:

---

## Operator scratchpad (safe to delete)
