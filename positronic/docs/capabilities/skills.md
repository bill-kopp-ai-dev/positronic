---
name: skills
title: Skills management
tldr: Skill Workshop + Skill Management split, with `/skill-*` slash
  commands, `positronic skill …` CLI, a robust `/skill-workshop` TUI,
  and a uniform `--i-understand-this-is-global` policy.
adr: 0018
audience: operators
status: implemented
---

# Skills management

Skills in Positronic are split into two cooperating capabilities:

- **Skill Workshop** (`@positronic/skill-workshop`) — the staging area
  for agent-authored skills. Operators review and approve/reject
  proposals before they reach a destination.
- **Skill Management** (`@positronic/skill-workshop/manage`) — the
  surface for inspecting and mutating installed skills. Local Skills
  are edited/deleted directly; Global Skills always go through the
  Workshop staging layer with the `--i-understand-this-is-global`
  policy.

Discovering a `SKILL.md` does not register a human slash command. Skills stay
available to the agent through the `skill` tool, skill listing, and
`available_skills` context. To provide a human command that uses a skill,
register that command explicitly in configuration or another intentional
command surface. Previously generated slash commands from discovered skills
are removed, including from ACP command announcements.

## Operator entry points

| Surface | What it does |
|---------|--------------|
| `/skill-list <scope>` | List installed Global Skills or Local Skills. |
| `/skill-show <scope> <name>` | Read SKILL.md content plus metadata. |
| `/skill-create <scope> <name>` | Stage a new skill (the agent fills the content). |
| `/skill-edit <scope> <name>` | Edit Local Skills in place; stage update for Global. |
| `/skill-delete <scope> <name>` | Delete Local Skills in place; stage delete for Global. |
| `/skill-workshop` | Open the three-tab TUI (staging / global / local). |
| `positronic skill list` | CLI mirror of `/skill-list`. |
| `positronic skill show` | CLI mirror of `/skill-show`. |
| `positronic skill create` | CLI mirror of `/skill-create`. |
| `positronic skill edit` | CLI mirror of `/skill-edit`. |
| `positronic skill delete` | CLI mirror of `/skill-delete`. |
| `positronic skill-workshop approve <agent> <proposal>` | Approve a staged proposal. `--i-understand-this-is-global` is required for global mutations. |

## Asymmetric protection

Every Global mutation goes through
[`assertGlobalMutationAcknowledged`](../../source/opencode/packages/positronic-skill-workshop/src/protect.ts),
which is the **last gate** in the service layer. Slash commands,
CLI, TUI, and HTTP handlers cannot bypass it.

| Layer | Acknowledgement form |
|-------|----------------------|
| Slash (`/skill-create`, `/skill-edit`, `/skill-delete`) | The agent prompts the operator; no skill is published without approval. |
| CLI | `--i-understand-this-is-global` flag on `positronic skill-workshop approve`, `positronic skill create`, `positronic skill edit`, and `positronic skill delete`. |
| TUI | The operator types `create global skill <name>`, `update global skill <name>`, or `delete global skill <name>` exactly. |
| HTTP | `acknowledgeGlobal: true` on the request payload. |

The guard returns `WorkshopError({ reason: "forbidden-global-action" })`
when the acknowledgement is missing — HTTP 403, CLI exit 4, TUI red
banner.

## HTTP surface

| Endpoint | Identifier | Purpose |
|----------|------------|---------|
| `GET /experimental/positronic/workshop` | `experimental.positronic.skill.workshop.list` | List proposals (metadata only). |
| `GET /experimental/positronic/workshop/:agentID/:proposalID` | `experimental.positronic.skill.workshop.inspect` | Inspect one proposal. |
| `POST /experimental/positronic/workshop/:agentID/:proposalID/approve` | `experimental.positronic.skill.workshop.approve` | Approve a proposal (atomic publish/replace/remove). |
| `POST /experimental/positronic/workshop/:agentID/:proposalID/reject` | `experimental.positronic.skill.workshop.reject` | Reject a proposal with reason. |
| `GET /experimental/positronic/skill/list?scope=…` | `experimental.positronic.skill.list` | List installed skills. |
| `GET /experimental/positronic/skill/show` | `experimental.positronic.skill.show` | Show one installed skill. |
| `POST /experimental/positronic/skill/edit` | `experimental.positronic.skill.edit` | Edit Local Skills in place or stage Global updates. |
| `POST /experimental/positronic/skill/delete` | `experimental.positronic.skill.delete` | Delete Local Skills in place or stage Global deletes. |

## Storage

- **Global Skills** — `$POSITRONIC_HOME/global-skills/<name>/SKILL.md`
  (legacy root `$POSITRONIC_HOME/skills/<name>/SKILL.md` is still
  scanned but not written to).
- **Local Skills** — `<projectPath>/.positronic/skills/<name>/SKILL.md`.
- **Staging** — `$POSITRONIC_HOME/agents/<agentID>/workshop/<proposalID>/`.

Each proposal directory carries `proposal.json` (schema v2) and
`SKILL.md` (the staged content). Approvals are atomic: temp + rename
so an interrupted approval never leaves a partial skill behind.

## Schema evolution

Workshop `proposal.json` ships at v2. The decoder promotes v1
proposals (`schemaVersion: 1`) on first read so historical staging
material keeps working without manual intervention. v1 proposals are
treated as `operation: "create"`.

## Related documents

- [Plan formal](../plans/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_PLAN.md)
- [Execution plan](../plans/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md)
- [ADR 0018](../decisions/0018-skill-management.md)
- [TUI for skills](../TUIs/skills-TUI-layout.md)
- [Skill Workshop TUI README](../../source/opencode/packages/tui/src/feature-plugins/positronic/skills/README.md)
- [Service layer](../../source/opencode/packages/positronic-skill-workshop/src/service.ts)
