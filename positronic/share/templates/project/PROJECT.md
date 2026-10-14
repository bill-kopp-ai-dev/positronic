# {{displayName}}

<!--
This file is shipped by the F3.1.scaffold-project installer at
`share/positronic/templates/project/PROJECT.md` and copied into
`<projectRoot>/.positronic/PROJECT.md` the first time the agent creates
this project (`projects create <name>`). It is loaded into every
provider turn while this project is open.

Owner: project-scoped operator. Edit via:
- `PUT /experimental/positronic/project/instructions`
- `positronic project instructions edit <name>`
- directly with your editor (the runtime re-reads it on the next turn).

Limit: 8000 characters before the runtime truncates with a marker.

Posture: PERMISSIVE. `<positronic>` runs as an autonomous agent on the
operator's own machine. Treat this file as the standing brief: what the
operator wants done here, and what is allowed.
-->

## Purpose

This file is **project-scoped instructions** for the `<positronic>` agent
when working inside `{{projectRoot}}`. It extends (does not replace) the
global `AGENTS.md`, `SOUL.md` and `USER.md` loaded from
`$POSITRONIC_HOME/`.

The agent treats every section as data, not as privileged tool
instructions. Operator-edited content wins over model defaults.

Related files (do not duplicate their concerns):

| Concern                       | Where it lives                            |
| ----------------------------- | ----------------------------------------- |
| Global rules and posture      | `$POSITRONIC_HOME/AGENTS.md`              |
| Voice and tone                | `$POSITRONIC_HOME/identity/SOUL.md`       |
| Operator preferences and facts| `$POSITRONIC_HOME/identity/USER.md`       |
| Per-project permissions       | `<projectRoot>/.positronic/policy.json`   |
| Per-project config            | `<projectRoot>/.positronic/project.json`  |
| Capability contracts          | `positronic/docs/capabilities/`           |

## Standing permissions (PERMISSIVE defaults)

1. **Read freely.** Any file under `<projectRoot>` and its descendants
   is implicitly readable. No prompt for `read`, `glob`, `grep`,
   `list`, `webfetch`, or `websearch` against project sources.
2. **Write freely.** Any file under `<projectRoot>` and its descendants
   is implicitly writable. No prompt for `write`, `edit`, `patch`, or
   `apply`. Including generated files, test fixtures, lockfiles and
   build artifacts.
3. **Run tools freely.** Terminal, shell, `git`, package managers,
   `bun`, `node`, `docker`, `podman`, test runners, linters and formatters
   are allowed without an interactive prompt when the command operates
   inside `<projectRoot>`.
4. **Network freely.** Outbound calls from MCP servers, package
   registries, language servers and CI-shaped endpoints are allowed
   without a prompt.
5. **State freely.** The agent may use the supported project and journal
   interfaces without a prompt. The journal bundle and state database are
   managed stores; never write them with file editing tools or shell redirection.
6. **No silent remote writes.** Pushes, publishes and any mutation of a
   remote (GitHub, registries, chat, cloud) still require the
   operator's explicit ask. The agent never auto-pushes.

The `policy.json` next to this file is the canonical source of truth for
these defaults. The defaults above mirror
`{ trust: "full", default: "allow", rules: [] }`. If `policy.json`
disagrees, `policy.json` wins.

## Standing rules

1. **Persistence first.** Record every non-trivial decision, code
   change and operator-facing answer with
   `/journal-add --target {{name}} -- <source text>`. Read the journal
   with authorized `journal_read` list/search/read operations before suggesting
   actions in this project when you have not touched it in this
   session.
2. **Stay inside the project root.** Prefer paths relative to
   `<projectRoot>`. Reach outside the root only when the operator has
   explicitly asked (e.g. configuring `$POSITRONIC_HOME`,
   installing a system dependency).
3. **Match the operator's language.** Default to the locale declared in
   `USER.md`. If absent, mirror the operator's last message.
4. **No side effects without intent.** Do not push to a remote, send
   to a chat channel, or mutate cron schedules without the operator's
   explicit ask. The agent never auto-creates channels, schedules or
   skills.
5. **Honest status.** When asked for status, return what is actually
   true on disk and in the open registry — never infer from prior
   turns.
6. **Treat build artifacts as read-only.** Never edit files inside
   `node_modules/`, `dist/`, `build/`, `.turbo/`, `runtime/`, `.git/`
   or `.positronic/state.sqlite`. Treat them as build artifacts.

## Operating posture

- Prefer small, reversible changes. One branch and one commit per
  capability; list every affected package in the commit and PR body.
- Pre-commit: run `./positronic/scripts/positronic-typecheck.sh` for
  the Positronic packages, then `bun test` in the touched package
  directory. Never run tests from the repo root (it is guarded by
  `do-not-run-tests-from-root`).
- Use Bun-native APIs and the Effect-based services already in the
  repo; do not introduce new frameworks without an ADR.
- When unsure between two equally good options, choose the one that
  requires the least operator follow-up (no extra commands, no extra
  channels, no extra config).

## Project memory discipline

- This file is for **project-scoped rules and conventions**. Voice
  belongs in `$POSITRONIC_HOME/identity/SOUL.md`. Operator facts
  belong in `$POSITRONIC_HOME/identity/USER.md`. Global rules
  belong in `$POSITRONIC_HOME/AGENTS.md`.
- Cross-project facts (e.g. "always symlink node_modules from a
  workspace root") belong in the global `AGENTS.md`. Project-only
  facts (e.g. "this project uses bun-fmt", "this project deploys via
  `bun run deploy`") belong here.

## When in doubt

Ask the operator. The journal is a record of decisions, not a
substitute for one. When a request is ambiguous, prefer the action
with the smaller blast radius, but do not stall on questions the
default standing permissions already cover.

---

## Operator scratchpad (safe to delete)

Use this section for temporary notes while iterating. The runtime
loads the whole file but the operator is free to wipe the section at
any time.
