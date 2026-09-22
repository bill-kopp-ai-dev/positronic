# Positronic Skill Workshop TUI

The Skill Workshop TUI is a three-tab navigator that pairs the operator
approval queue (`staging`) with the two installed skill scopes
(`global` / `local`). It is built on `@opentui/solid`, wired into the
same `experimental.positronic.skill.*` and
`experimental.positronic.skill.workshop.*` HTTP capabilities that the
CLI and slash commands already exercise, and attached to the existing
`/skill-workshop` route (`Ctrl+Shift+K`).

For the formal implementation plan see
[`POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md`](../../../../../../../positronic/docs/plans/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md)
and
[`POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md`](../../../../../../../positronic/docs/TUIs/POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md).

## Preview

```text
Positronic Skill Workshop                                 q close
┌──────────────────────────────────────────────────────────┐
│ [ staging (3) ]  global (5)  local (2)                   │
├──────────────────────────────────┬───────────────────────┤
│ * create global skill release-.. │ Global Skill · release│
│   update global skill release-.. │ approve (global)...   │
│ ! delete global skill release-.. │ ## Verify             │
│                                  │ bun test              │
├──────────────────────────────────┴───────────────────────┤
│ enter approve · x reject · r refresh · q close           │
└──────────────────────────────────────────────────────────┘
```

The full ASCII preview (state `tab-staging + proposal selected`) lives
in
[`skills-TUI-preview.txt`](../../../../../../../positronic/docs/TUIs/skills-TUI-preview.txt).

## What the TUI does (v1)

- **Three tabs.** `staging` (review queue), `global` (installed
  Global Skills), `local` (installed Local Skills). Switch with `1`,
  `2`, `3`, the mouse, or `tab`/`shift+tab`.
- **Approve / reject staging proposals.** On the staging tab `enter`
  approves the selected proposal; `x` opens the rejection prompt that
  collects a reason.
- **Inspect skills.** On the global/local tabs `enter` opens
  SKILL.md in the right pane with YAML frontmatter + body.
- **Edit local skills.** `e` on the local tab loads SKILL.md for
  editing through `$EDITOR`. The server-side `expectedMtime` guard
  prevents stale writes.
- **Stage global mutations.** `e` and `d` on the global tab open the
  `ConfirmGlobal` overlay that requires the operator to type
  `update global skill <name>` or `delete global skill <name>`
  exactly. The same `--i-understand-this-is-global` policy is enforced
  in the service layer (HTTP 403 `forbidden-global-action` otherwise).
- **Filter.** `/` enters `filter` mode; `esc` returns to the active
  tab.
- **Loading and error states.** Every async resource renders through
  the shared `<Loading>` / `<ErrorView>` components.

## Source map

| File | Responsibility |
|------|----------------|
| [`layout.tsx`](./layout.tsx) | Root composition: `<Frame>`, tabs, mode machine, key bindings, fetch orchestration. |
| [`browse.tsx`](./browse.tsx) | `<SkillBrowse>` — virtual list of skills or proposals. |
| [`filter.tsx`](./filter.tsx) | `<SkillFilter>` — `<input>` + filtered list. |
| [`detail.tsx`](./detail.tsx) | `<SkillDetail>` — installed skill or proposal detail. |
| [`tabs.tsx`](./tabs.tsx) | `<SkillTabs>` — staging / global / local tabs. |
| [`confirm.tsx`](./confirm.tsx) | `<ConfirmGlobal>` and `<ConfirmReject>` — phrase / reason prompts. |
| [`bindings.ts`](./bindings.ts) | `useSkillsBindings(mode, ...)` — namespaced keymap. |
| [`loading.tsx`](./loading.tsx) | Shared `<Loading>` and `<ErrorView>`. |
| [`types.ts`](./types.ts) | Wire types (`SkillSummary`, `SkillFile`, `ProposalSummary`, `Mode`). |

The HTTP surface lives in
`packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts`
(schemas + endpoint registration) and the corresponding handlers in
`.../handlers/positronic.ts`.

## Keymap (quick reference)

The full table lives in [`bindings.ts`](./bindings.ts). Highlights:

| Mode | Key | Action |
|------|-----|--------|
| `tabs` | `1` / `2` / `3` | switch to staging / global / local |
| `tabs` | `e` | edit (local: direct, global: stage update) |
| `tabs` | `d` | delete (local: direct, global: stage delete) |
| `tab-staging` | `↑` / `↓` | move cursor in proposals |
| `tab-staging` | `enter` | approve selected proposal |
| `tab-staging` | `x` | open reject prompt |
| `tab-global` / `tab-local` | `↑` / `↓` | move cursor in skills |
| `tab-global` / `tab-local` | `enter` | show SKILL.md |
| `tab-global` | `e` / `d` | stage update / delete (requires phrase) |
| `tab-local` | `e` / `d` | edit / delete in place |
| `confirm-global` | `return` | confirm phrase |
| `confirm-global` | `escape` | cancel |
| `confirm-reject` | `return` | confirm rejection |
| `confirm-reject` | `escape` | cancel |
| any | `r` | refresh |
| any | `/` | enter filter mode |
| any | `q` | leave the route |

## Asymmetric protection

Every Global mutation routes through the service-layer guard in
[`protect.ts`](../../../../../packages/positronic-skill-workshop/src/protect.ts):

- The HTTP handler forwards the operator's typed phrase via
  `acknowledgeGlobal: true`.
- The CLI forwards `--i-understand-this-is-global`.
- The TUI requires the operator to type `update global skill <name>`
  (or `delete` / `create`) exactly.

Any bypass returns `WorkshopError({ reason: "forbidden-global-action" })`
mapped to HTTP 403, CLI exit 4, and a red banner in the TUI.

## Related documents

- [Plan formal](file:///home/bill/Projects/alternative-positronic/positronic/docs/plans/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md)
- [Wireframes by state](file:///home/bill/Projects/alternative-positronic/positronic/docs/TUIs/skills-TUI-layout.md)
- [ADR 0018 — Skills management](file:///home/bill/Projects/alternative-positronic/positronic/docs/decisions/0018-skill-management.md)
