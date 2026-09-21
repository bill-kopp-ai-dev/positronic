---
name: project-bootstrap
description: Collect operator preferences for a freshly-created or selected Positronic project and persist them into the project's capsule before the next turn.
---

# Project bootstrap

Use this skill only after the operator has invoked `/project-create`
(with or without a name) or asked the agent to "configure this new
project". Its single job is to turn the freshly-scaffolded
`PROJECT.md` / `policy.json` / `project.json` into a project that
matches the operator's intent — without ever inventing facts the
operator has not confirmed.

## When to apply

Apply when **all** of the following hold:

- The capsule exists at `<projectRoot>/.positronic/` (Fase A of
  `projects create` or `projects-clone` already ran, or the
  operator pointed at an existing capsule that they want to
  reconfigure).
- The operator has not yet populated `PROJECT.md`, `policy.json` or
  `project.json` with project-specific values beyond the
  `F3.1.scaffold-project` defaults.
- The operator is available to answer questions interactively.

Do not apply when the operator wants to edit one specific field
(use the dedicated CLI commands or `positronic project instructions edit <name>`),
when the project is mid-work and only needs a small tweak, or when
the operator asked to bootstrap but immediately said "skip" / "later"
/ "default".

### Cloned projects (`/projects-clone <url>`)

When the slash command was `/projects-clone`, the capsule sits on
top of a freshly-cloned working tree. The contract changes in two
ways:

1. **Question 1 is skipped**: the project name was set by the
   clone. Only ask it when the slash was `/project-create`
   (or the operator invoked `projects create --bootstrap-only`).
2. **Questions 5 (stack) and 6 (verify) are pre-filled** from
   `experimental.positronic.project.clone.analyze` (the
   introspection the slash template ran during Fase A). Always
   **confirm with the operator** before persisting — the inferred
   defaults are best-effort heuristics, not facts.

Display name (question 2) and description (question 3) are also
pre-fillable from the cloned repo's README / package.json when the
analysis surfaced a `hasReadme: true` flag, but the operator
confirms. The trust level (question 4) is left at the operator's
default unless they answered the clone-time `--trust` flag.

## How to detect that you were invoked without a name

The slash command template and the CLI both encode whether a
positional `<name>` was supplied. Concretely:

- The CLI prints `created project <name>` plus the project root
  **before** this skill runs; the project root is your anchor.
- The slash `/project-create` template passes the captured
  `$ARGUMENTS` token literally as the first argument of the skill.
  If `$ARGUMENTS` is the empty string, the operator did not supply
  a name and you must ask for one (question 1).
- The CLI flag `--bootstrap-only` was the explicit signal to skip
  Fase A; in that mode you must ask for the name first and only
  call `experimental.positronic.project.create` after the operator
  confirms it.

## Inputs collected from the operator

Ask **one question at a time**, in this order, reusing the operator's
language from `USER.md` (locale fallback per `AGENTS.md` rule 6).
Never repeat a question the operator has already answered in the
current session.

1. **Project name.** Only ask if the operator invoked
   `/project-create` without a positional `<name>` (or used
   `projects create --bootstrap-only`). Capture a kebab-case slug
   matching `^[a-z0-9][a-z0-9-]{0,62}$`. If the operator types a
   name that would not pass
   `Paths.isDirectChild($POSITRONIC_PROJECTS/Projects, name)`,
   surface the constraint and ask again — do not create the capsule
   with an invalid name. Once the name is confirmed, call
   `experimental.positronic.project.create` with `{ name }`
   (plus `displayName` / `trust` if already answered in earlier
   turns of the same session) and **only then** move to question 2.
2. **Display name.** Default to the directory name. Accept free
   text; trim to 256 characters; persist via the existing
   `updateInstructions` capability (re-read
   `<projectRoot>/.positronic/PROJECT.md`, replace the leading
   `# <displayName>` heading, and write back atomically). There
   is **no** `experimental.positronic.project.config.edit`
   capability today; if one lands later, prefer it.
3. **Description.** One short line that surfaces in the `<projects>`
   listing. Persist by editing `<projectRoot>/.positronic/project.json`
   directly (it is the only consumer of `description` until
   `experimental.positronic.project.config.edit` ships). Preserve
   every other key in `project.json`.
4. **Trust level.** Confirm `full` (the F3.1 default) or step down to
   `minimal` / `default`. Persist via the existing
   `experimental.positronic.project.policy.edit` capability, which
   accepts the new `policy` and rewrites `policy.json` atomically.
5. **Primary stack.** Free form: language, runtime, key libraries.
   Append (or replace) a `## Stack` section in `PROJECT.md` via
   `updateInstructions`.
6. **Verify commands.** What runs locally to know the project is
   green (e.g. `bun test`, `bun run typecheck`, `cargo check`,
   `pytest -q`). Persist as a `## Verify` section in `PROJECT.md`
   via `updateInstructions`.
7. **Lint and formatter.** Optional. Default to the language's
   community standard (e.g. `biome`, `prettier`, `gofmt`,
   `rustfmt`). Persist as a `## Conventions` section in `PROJECT.md`
   via `updateInstructions`.
8. **Project MCPs.** Optional. There is **no** `mcp.set`
   capability shipped in this build (the namespace
   `experimental.positronic.mcp.*` is reserved but empty), so do
   **not** promise the operator an MCP-write capability. Capture
   the MCPs the operator wants to enable and write them down in a
   `## MCPs` section of `PROJECT.md` (via `updateInstructions`),
   flagged for the operator to wire manually once the dedicated
   capability lands. Never invent MCP entries.
9. **Project-scoped Local Skills.** Optional. For each skill,
   capture name, one-line description, and a draft body. Submit
   each via `experimental.positronic.skill.workshop.propose` with
   `scope: "project"` and `projectPath: <projectRoot>` so the
   operator can approve later in `/skill-workshop`.
10. **Git state of the project.** If
    `experimental.positronic.project.info` reports
    `git: false`, the operator either skipped `git init` during
    Fase A or the runtime could not find `git` in `PATH`. Offer to
    run `git init` and write the baseline `.gitignore` (template at
    `positronic/share/templates/project/.gitignore`). If `git:
    true` but the operator wants a different `.gitignore`, replace
    `<projectRoot>/.gitignore` via the generic `write` tool and
    commit the change with a clear message; never edit the
    operator's `.gitignore` silently. If the operator wants an
    initial commit on the freshly-initialised repo, run
    `git -c user.name=<...> -c user.email=<...> add -A && commit
    -m "chore(positronic): bootstrap project <name>" --no-verify`
    inside `<projectRoot>` — never touch the operator's global
    `~/.gitconfig`.

After each answer, **persist immediately** using the capability
listed above — do not batch. If a persistence call fails, surface
the registry error verbatim and ask the operator how to proceed
(retry, skip, or abort the bootstrap).

## Detecting a project that is already configured

Before asking any question, call
`experimental.positronic.project.info` and inspect:

- `description` already populated → ask "This project already has a
  description. Reconfigure? (yes / no)". On "no", exit the skill
  immediately and tell the operator what is already set.
- `displayName` differs from the directory name **and**
  `description` is set → same as above.
- `PROJECT.md` already has any `## Stack` / `## Verify` /
  `## Conventions` heading → same as above.

Always preserve operator edits: do not overwrite fields the
operator did not explicitly change in this session.

## Constraints and boundaries

- **Never** write directly to `<projectRoot>/.positronic/*` with the
  generic `write` tool. Always go through the listed capabilities
  (`updateInstructions`, `experimental.positronic.project.policy.edit`,
  `experimental.positronic.skill.workshop.propose`) so the capsule
  stays schema-validated and the operator's audit trail is
  preserved. The exception is `project.json` `description`, which
  is read+write today because the dedicated config-edit capability
  has not shipped yet — keep that exception narrow and re-evaluate
  when `experimental.positronic.project.config.edit` lands.
- **Never** invoke `/goal`, `/schedule`, `/journal`, or `/memory`.
  Those are separate operator commands; the bootstrap skill stops at
  the capsule.
- **Never** auto-push to a remote, send to a chat channel, or
  mutate cron schedules.
- **Never** invent MCPs, dependencies, or commands the operator has
  not mentioned. If the operator says "use whatever the language
  ships with", that is acceptable as a default.
- **Never** widen the operator's authority. The skill persists what
  the operator confirms; it does not decide for them.
- **Stop** after the last answered question and surface a short
  summary of what was written and where. Suggest the operator
  continue with `/project-open <name>` to switch into the project, then
  `/journal` or `/goal create` as appropriate.

## Verification before exiting

Confirm the following before returning to the operator:

1. `experimental.positronic.project.info` shows the new values for
   `displayName`, `description`, and `trust`.
2. Reading `<projectRoot>/.positronic/PROJECT.md` shows the
   expected `## Stack`, `## Verify`, `## Conventions` (and, if
   relevant, `## MCPs`) sections (or notes that the operator
   skipped them).
3. If Local Skills were proposed, the proposal is visible in
   `/skill-workshop` for operator approval.

If any check fails, do not exit — surface the failure and ask the
operator how to proceed.