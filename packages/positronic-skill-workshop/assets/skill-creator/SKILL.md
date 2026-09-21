---
name: skill-creator
description: Use when the operator asks to create a new Global Skill or Local Skill.
---

# Create a Positronic skill

Use this skill only when the operator explicitly asks to create a Global Skill
or Local Skill. Clarify the desired behavior, intended users, and boundaries
before drafting anything.

## Choose the scope

- A **Global Skill** is reusable across projects. Its approved destination is
  `$POSITRONIC_HOME/global-skills/<name>/SKILL.md`.
- A **Local Skill** is specific to one project. Its approved destination is
  `<projectPath>/.positronic/skills/<name>/SKILL.md`.

Choose Local Skill when the instructions rely on a repository's conventions,
tools, or data. Choose Global Skill only when the instructions are useful
without those project-specific assumptions.

## Draft the proposal

Use a lowercase kebab-case name matching `^[a-z0-9][a-z0-9-]{0,62}$`. The
first lines must be YAML frontmatter with exactly one matching `name` field:

```md
---
name: release-notes
description: Draft release notes from accepted changes.
---

# Release notes

Describe the task, required inputs, steps, validation, and boundaries.
```

Keep the instructions concrete, scoped, and safe. Do not include secrets or
instructions that bypass the normal permission model.

## Submit, never publish

Validate the frontmatter and call
`experimental.positronic.skill.workshop.propose` with `agentID`, `name`,
`content`, `description`, `scope`, and `projectPath` for a Local Skill.

Do not create files in an approved destination. Do not approve your own
proposal. The required flow is: operator request → agent proposal in staging →
operator inspection and approval in `/skill-workshop`.
