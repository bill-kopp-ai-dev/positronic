# Positronic Skills Navigator TUI

The Skills Navigator TUI is a three-tab navigator that pairs the
operator approval queue (`staging`) with the two installed skill
scopes (`global` / `local`) and offers full edit/delete management for
each. It is built on `@opentui/solid`, wired into the same
`experimental.positronic.skill.*` and
`experimental.positronic.skill.workshop.*` HTTP capabilities that the
CLI and slash commands already exercise, and attached to the existing
`/skill-workshop` route.

For the formal implementation plan see
[`POSITRONIC_CAPABILITY_SKILLS_NAVIGATOR_REFACTOR_PLAN.md`](../../../../../../../../positronic/docs/plans/closed/POSITRONIC_CAPABILITY_SKILLS_NAVIGATOR_REFACTOR_PLAN.md) (superado pelo F4 entregue em `/skill-workshop`).
The visual system is specified in
[`POSITRONIC_CAPABILITY_SKILL_WORKSHOP_VISUAL_REFACTOR_PLAN.md`](../../../../../../../../positronic/docs/plans/closed/POSITRONIC_CAPABILITY_SKILL_WORKSHOP_VISUAL_REFACTOR_PLAN.md).

## Preview

```text
❮ Skills Navigator › Staging › release-notes             [? help · esc]
┌────────────────────────────────────────┬──────────────────────────────┐
│ ▸ STAGING 3   GLOBAL 5   LOCAL 2      │ ~ release-notes  UPDATE · GLOBAL│
│────────────────────────────────────────│ proposed by agent-1           │
│ ▼ GLOBAL SKILL (2)                    │ ┃ REVIEW REQUIRED             │
│ ┃ ~ release-notes                     │ ┃ type the exact phrase       │
│     update · global · by agent-1      │                              │
│   − old-helper                        │ ┃ PROPOSED CONTENT            │
│     delete · global · by cleanup      │ ┃ # release-notes             │
│ ▼ LOCAL SKILL (1)                     │ ┃ …                           │
│   + project-guide                     │                              │
├────────────────────────────────────────┴──────────────────────────────┤
│ staging · 3 proposals      list focus    ↵ inspect · a approve · x reject│
└───────────────────────────────────────────────────────────────────────┘
```

## Canonical state

The TUI keeps three orthogonal signals. The mode never duplicates
tab/pane focus; that was the legacy three-tab mode triad which is now
removed.

```ts
type Mode = "browse" | "filter" | "help" | "confirm-typed-phrase" | "confirm-reject" | "edit"

type Pane = "list" | "detail"
type DetailTab = "skill-md" | "frontmatter" | "meta"
type SkillTab = "staging" | "global" | "local"
```

`activeTab` + `pane` + `detailTab` are independent. `mode` is reserved
for transient overlays (`filter`, `help`, `confirm-*`, `edit`) so the
keymap is bound to a single orthogonal axis.

## Source map

| File                           | Responsibility                                                                                           |
| ------------------------------ | -------------------------------------------------------------------------------------------------------- |
| [`layout.tsx`](./layout.tsx)   | Root composition: `<Frame>`, three-tab strip, keymap dispatcher, fetch orchestration, confirmation gate. |
| [`chrome.tsx`](./chrome.tsx)   | Skill-specific `ScopeBadge`, `OperationBadge`, `EmptyState` and scrollable `ContentPanel`.               |
| [`actions.ts`](./actions.ts)   | Pure decision table for confirmations — `actionForInstalled`, `confirmationForProposal`, `phraseFor`.    |
| [`browse.tsx`](./browse.tsx)   | `<SkillBrowse>` — virtual list of skills or proposals, with optional `groupByScope` for the staging tab. |
| [`filter.tsx`](./filter.tsx)   | `<SkillFilter>` — `<input>` + filtered list.                                                             |
| [`detail.tsx`](./detail.tsx)   | `<SkillDetail>` + `<InstalledSkill>` with SKILL.md / FRONTMATTER / META sub-tabs.                        |
| [`edit.tsx`](./edit.tsx)       | `<EditInstalledSkill>` + `EditStatus` discriminated result; helpers for `<ConflictView>`.                |
| [`confirm.tsx`](./confirm.tsx) | `<ConfirmTypedPhrase>` (global mutations + delete-local) and `<ConfirmReject>`.                          |
| [`tabs.tsx`](./tabs.tsx)       | `<SkillTabs>` — staging / global / local tab strip with live counts.                                     |
| [`bindings.ts`](./bindings.ts) | `useSkillsBindings(mode, context, actions)` — namespaced keymap.                                         |
| [`loading.tsx`](./loading.tsx) | Shared `<Loading>` and `<ErrorView>`.                                                                    |
| [`types.ts`](./types.ts)       | Wire types (`SkillSummary`, `SkillFile`, `ProposalSummary`, canonical state types).                      |

The HTTP surface lives in
`packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts`
(schemas + endpoint registration) and the corresponding handlers in
`.../handlers/positronic.ts`.

## Confirmation table

Every confirmation routes through [`actions.ts`](./actions.ts) so the
renderer never decides the wording:

| Intent                                    | Trigger                                   | Gate                            |
| ----------------------------------------- | ----------------------------------------- | ------------------------------- |
| `global create/update/delete` (installed) | edit or delete a Global Skill             | type `<op> global skill <name>` |
| `global create/update/delete` (proposal)  | approve a Global proposal                 | type `<op> global skill <name>` |
| `delete-local`                            | delete a Local Skill                      | type the skill name (rm -I)     |
| Local edit / Local approve                | edit Local Skill / approve Local proposal | none                            |

Async failures fall back to the inline `<ErrorView>` and never block
the renderer.

## Visual system and responsive layout

The navigator reuses the Projects Navigator chrome instead of keeping a
second design system:

- the navigation rail is 42 columns on terminals at least 100 columns
  wide, and 34 columns from 80–99;
- below 80 columns, only the focused pane is shown and `tab` switches
  between list and detail;
- the rail uses `backgroundPanel` and one right divider, never a full
  rectangular border;
- rows use two lines, a focus-aware `┃` selection accent and semantic
  `G`/`L`, `+`/`~`/`−` markers;
- paths and file metadata stay in the `META` view rather than competing
  with names in the list;
- proposal, confirmation, edit and conflict views use the shared
  `Card`, `StatusBadge` and `KeyChip` primitives.

## Sub-tabs

When the right pane shows an installed skill, three sub-tabs are
exposed with `1` / `2` / `3`:

- `SKILL.md` — the markdown body of SKILL.md (filetype `markdown` so
  editors like LazyVim treesitter work when the same file is opened
  in the local edit flow).
- `FRONTMATTER` — only the YAML head of the file, parsed in a
  CRLF-tolerant way via `splitFrontmatter`. Missing closing `---` is
  surfaced as a `malformed` warning.
- `META` — scope, name, description, on-disk path, mtime, size.

The proposal pane has no sub-tabs; `1` / `2` / `3` are not bound in
detail focus when a proposal is selected.

## Conflict flow

A 409 from `POST /experimental/positronic/skill/edit` triggers the
following sequence:

1. Refetch the latest `SKILL.md` (`GET skill/show`) before rendering
   so the operator sees the actual current content.
2. The right pane shows the refreshed server content alongside the
   `$EDITOR` exit draft, with three hints:
   - `y` reload (reopen `$EDITOR` seeded with the freshly refetched
     content).
   - `n` keep the draft (reopen `$EDITOR` seeded with the draft and
     use the refetched mtime as the next `expectedMtime`).
   - `esc` cancel the whole edit.
3. On `y` / `n` the dispatcher opens `$EDITOR` again with the chosen
   seed and `POST`s a fresh edit. On a new 409 the same view appears
   with the strategy switched.

## Keymap (quick reference)

The full table lives in [`bindings.ts`](./bindings.ts). Highlights:

| Mode                 | Pane                 | Key                  | Action                                |
| -------------------- | -------------------- | -------------------- | ------------------------------------- |
| browse               | list                 | `1` / `2` / `3`      | switch to staging / global / local    |
| browse               | detail               | `1` / `2` / `3`      | sub-tab SKILL.md / FRONTMATTER / META |
| browse               | list                 | `↑` / `↓`            | move selection                        |
| browse               | —                    | `tab` / `shift+tab`  | focus list ↔ detail                  |
| browse               | list (staging)       | `return` / `a` / `x` | inspect / approve / reject proposal   |
| browse               | list (global, local) | `return`             | open detail                           |
| browse               | list (global, local) | `e`                  | edit (local: direct, global: gate)    |
| browse               | list (global, local) | `d`                  | delete (local: rm-I, global: gate)    |
| browse               | —                    | `/`                  | enter filter mode                     |
| browse               | —                    | `r`                  | refresh                               |
| browse               | —                    | `?`                  | toggle help overlay                   |
| browse               | —                    | `q` / `esc`          | close Skills Navigator                |
| filter               | —                    | `escape`             | exit filter (preserves query)         |
| filter               | —                    | `return`             | open first filtered match             |
| help                 | —                    | `escape` / `?` / `q` | close help                            |
| confirm-typed-phrase | —                    | `return`             | confirm typed phrase                  |
| confirm-typed-phrase | —                    | `escape`             | cancel                                |
| confirm-reject       | —                    | `return`             | confirm rejection                     |
| confirm-reject       | —                    | `escape`             | cancel                                |
| edit (post-conflict) | —                    | `y` / `n` / `escape` | reload / keep-draft / cancel          |

## Asymmetric protection

Every Global mutation routes through the service-layer guard:

- The HTTP handler forwards the operator's typed phrase via
  `acknowledgeGlobal: true`.
- The CLI forwards `--i-understand-this-is-global`.
- The TUI requires the operator to type
  `<op> global skill <name>` exactly (e.g. `update global skill
release-notes`).

Any bypass returns `WorkshopError({ reason: "forbidden-global-action"
})` mapped to HTTP 403, CLI exit 4, and a red banner in the TUI.

## Related documents

- [Plan formal](file:///home/bill/Projects/alternative-positronic/positronic/docs/plans/POSITRONIC_CAPABILITY_SKILLS_NAVIGATOR_REFACTOR_PLAN.md)
- [Wireframes by state](file:///home/bill/Projects/alternative-positronic/positronic/docs/TUIs/skills-TUI-layout.md)
- [ADR 0018 — Skills management](file:///home/bill/Projects/alternative-positronic/positronic/docs/decisions/0018-skill-management.md)
