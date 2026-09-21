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
  `projects create` already ran, or the operator pointed at an
  existing capsule that they want to reconfigure).
- The operator has not yet populated `PROJECT.md`, `policy.json` or
  `project.json` with project-specific values beyond the
  `F3.1.scaffold-project` defaults.
- The operator is available to answer questions interactively.

Do not apply when the operator wants to edit one specific field
(use the dedicated CLI commands or `/project instructions edit`),
when the project is mid-work and only needs a small tweak, or when
the operator asked to bootstrap but immediately said "skip" / "later"
/ "default".

## Inputs collected from the operator

Ask **one question at a time**, in this order, reusing the operator's
language from `USER.md` (locale fallback per `AGENTS.md` rule 6).
Never repeat a question the operator has already answered in the
current session.

1. **Project name.** Only ask if `/project-create` was invoked without
   a positional `<name>`. Capture a kebab-case slug matching
   `^[a-z0-9][a-z0-9-]{0,62}$`. If the operator types a name that
   would not pass `Paths.isDirectChild($POSITRONIC_PROJECTS/Projects, name)`,
   surface the constraint and ask again — do not create the capsule
   with an invalid name.
2. **Display name.** Default to the directory name. Accept free text;
   trim to 256 characters; persist via
   `experimental.positronic.project.config.edit` (or whatever the
   equivalent capability becomes in this build).
3. **Description.** One short line that surfaces in the `<projects>`
   listing. Persist to `project.json.description`.
4. **Trust level.** Confirm `full` (the F3.1 default) or step down to
   `minimal` / `default`. Persist via `experimental.positronic.project.policy.edit`.
5. **Primary stack.** Free form: language, runtime, key libraries.
   Append a "## Stack" section to `PROJECT.md`.
6. **Verify commands.** What runs locally to know the project is
   green (e.g. `bun test`, `bun run typecheck`, `cargo check`,
   `pytest -q`). Persist as a "## Verify" section in `PROJECT.md`.
7. **Lint and formatter.** Optional. Default to the language's
   community standard (e.g. `biome`, `prettier`, `gofmt`,
   `rustfmt`). Persist as a "## Conventions" section in `PROJECT.md`.
8. **Project MCPs.** Optional. For each MCP, ask for name, image
   (or "reuse the global registry entry"), trust level, and
   profiles. Persist each via `experimental.positronic.mcp.set`
   into `<projectRoot>/.positronic/mcp.json`.
9. **Project-scoped Local Skills.** Optional. For each skill, capture
   name, one-line description, and a draft body. Submit each via
   `experimental.positronic.skill.workshop.propose` with
   `scope: "project"` and `projectPath: <projectRoot>` so the
   operator can approve later in `/skill-workshop`.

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
  `write` tool. Always go through the listed capabilities so the
  capsule stays schema-validated and the operator's audit trail is
  preserved.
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
  continue with `/project <name>` to switch into the project, then
  `/journal` or `/goal create` as appropriate.

## Verification before exiting

Confirm the following before returning to the operator:

1. `experimental.positronic.project.info` shows the new values for
   `displayName`, `description`, and `trust`.
2. Reading `<projectRoot>/.positronic/PROJECT.md` shows the
   expected `## Stack`, `## Verify`, `## Conventions` sections
   (or notes that the operator skipped them).
3. If Local Skills were proposed, the proposal is visible in
   `/skill-workshop` for operator approval.

If any check fails, do not exit — surface the failure and ask the
operator how to proceed.