---
name: skill-creator
description: Create or improve a Positronic Global Skill or Local Skill through the reviewed Skill Workshop flow.
---

# Skill creator

Use this workflow when the operator explicitly asks to create, evolve, or
capture a repeatable procedure as a Positronic skill. It turns an operator
request into an inspectable proposal; it does not publish a skill.

## Understand the request

Before drafting, identify the repeated outcome, intended users, inputs,
constraints, tools or files it may require, and how success can be checked.
Ask only for information that materially changes the skill. Do not make a
skill for a one-off answer, a generic capability, or rules that already belong
in `AGENTS.md`, `SOUL.md`, `USER.md`, or a project's `PROJECT.md`.

## Choose the scope

- A **Global Skill** is reusable across projects. Its approved destination is
  `$POSITRONIC_HOME/global-skills/<name>/SKILL.md`.
- A **Local Skill** is specific to one project. Its approved destination is
  `<projectPath>/.positronic/skills/<name>/SKILL.md`.

Choose Local Skill when the instructions rely on a repository's conventions,
tools, or data. Choose Global Skill only when the instructions are useful
without those project-specific assumptions.

## Design the skill

Give the skill one focused job. Begin with the smallest useful `SKILL.md` and
add `references/`, `templates/`, `scripts/`, or `assets/` only when they are
reused and materially improve execution. Keep the entrypoint short; point to
supporting material only at the moment it is needed.

- Use a concise, discriminating description that says what the skill does and
  when it applies.
- State non-obvious constraints, decision criteria, safety boundaries, and
  verification that change the agent's behavior.
- For scientific or engineering procedures, distinguish inputs from evidence,
  preserve provenance and reproducibility requirements, and identify when
  qualified safety, ethics, clinical, or regulatory review is required. Keep
  project-specific methods and facts in the project's `PROJECT.md`.
- Prefer adaptable guidance to a rigid recipe unless a fixed sequence is
  genuinely required for correctness or safety.
- Do not copy long source material, invent unavailable tools or commands,
  include credentials, or widen the operator's authority.

## Draft the proposal

Use a lowercase kebab-case name matching `^[a-z0-9][a-z0-9-]{0,62}$`. The
first lines must be YAML frontmatter with exactly one matching `name` field:

```md
---
name: release-notes
description: Draft release notes from accepted changes.
---

# Release notes

Describe the outcome, necessary inputs, decision rules, procedure,
verification, and boundaries.
```

Use clear Markdown headings. Put detailed conditional material in focused
supporting files rather than duplicating it in the entrypoint. For an update,
preserve the existing skill's purpose and make the smallest change that solves
the demonstrated problem.

## Check before proposing

Confirm that the frontmatter name matches the requested slug, the description
matches the actual trigger, instructions are self-contained enough to execute,
and every referenced local file is included in the proposal. Check that the
skill has a concrete verification step when the work can be verified.

## Submit, never publish

Validate the frontmatter and call
`experimental.positronic.skill.workshop.propose` with `agentID`, `name`,
`content`, `description`, `scope`, and `projectPath` for a Local Skill.

Do not create files in an approved destination. Do not approve your own
proposal. The required flow is: operator request → agent proposal in staging →
operator inspection and approval in `/skill-workshop`.
