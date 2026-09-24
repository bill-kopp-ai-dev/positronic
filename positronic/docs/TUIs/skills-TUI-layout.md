# Skills TUI — layout and wireframes (v2 — Skills Navigator)

The Skills TUI is a three-tab navigator (`staging` / `global` / `local`)
attached to the existing `/skills-navigator` route (`Ctrl+Shift+K`).
It mirrors the structure of the Projects Navigator but uses the
operator-first contract of the skill management capabilities:

- **Local** skills can be inspected, edited in place (through
  `$EDITOR`), and deleted with an `rm -I` style confirmation.
- **Global** skills require an exact typed phrase before any mutation:
  - `create global skill <name>`
  - `update global skill <name>`
  - `delete global skill <name>`
- **Staging** shows every proposal still waiting on the operator and
  groups them by scope (`Global Skill` / `Local Skill`).

## State machine

```text
                 ┌──────────────┐
                 │ mode: browse │ ← default after refresh
                 └──────┬───────┘
                        │
        activeTab ─┐    │     ┌── pane (list | detail)
                   ▼    ▼     ▼
            staging ────────────────── → confirm-typed-phrase / confirm-reject / edit
            global  ─────── DetailTab: skill-md | frontmatter | meta
            local   ───────
```

The two confirm overlays (`confirm-typed-phrase`, `confirm-reject`) and
the `edit` overlay are modal: the keymap binds only to `return` /
`escape` (or `y` / `n` after a 409).

## Wireframes

### `browse` + `staging` + proposal selected (list focus)

```text
❮ Skills Navigator › Staging › 3 staged                      [help]
┌──────────────────────────────┐┌───────────────────────────────────┐
│ [ staging (3) ] global (5) l.││ update global skill release-notes │
│ ──── Global Skill ───── 2 ──││ update · staged                    │
│ ▸ update release-notes  by a.││ by agent-1                         │
│   delete release-notes  by b.││ Approving a Global proposal       │
│ ──── Local Skill ────── 1 ──││ requires typing the phrase exactly.│
│   create project-guide by c. ││                                   │
│                              ││ ## release-notes                  │
│                              ││ (proposal body shown below)       │
├──────────────────────────────┤├───────────────────────────────────┤
│ pane:list · filter:(empty)   ││ return approve · x reject · esc   │
└──────────────────────────────┘└───────────────────────────────────┘
```

### `browse` + `global` + SKILL.md sub-tab (detail focus)

```text
❮ Skills Navigator › Global · release-notes                [help]
┌──────────────────────────────┐┌───────────────────────────────────┐
│   staging (3) [ global (5) ] ││ Global Skill · release-notes     │
│        local (2)             ││ ## release-notes                  │
├──────────────────────────────┤│ helper for the weekly release... │
│ ▸ G release-notes            ││ ## Verify                          │
│   G agent-of-the-week        ││ bun test                           │
│   G weekly-digest            ││ ## Inputs                          │
│                              ││ $EDITOR seed is SKILL.md          │
├──────────────────────────────┤├───────────────────────────────────┤
│                              ││ ▾ SKILL.md  FRONTMATTER  META     │
│                              ││ ────────────────────────────────  │
│                              ││ # body                            │
│                              ││ (markdown body rendered here)     │
├──────────────────────────────┤├───────────────────────────────────┤
│ pane:detail · 1/2/3 sub-tab   ││ 1/2/3 sub-tab · esc close         │
└──────────────────────────────┘└───────────────────────────────────┘
```

### `browse` + `global` + FRONTMATTER sub-tab

```text
❮ Skills Navigator › Global · release-notes                [help]
┌──────────────────────────────┐┌───────────────────────────────────┐
│ [ staging (3) ]  global (5)  ││ Global Skill · release-notes     │
│   local (2)                  ││ (yaml frontmatter)                │
├──────────────────────────────┤│ ────────────────────────────────  │
│ ▸ G release-notes            ││ name: release-notes               │
│   G weekly-digest            ││ description: weekly release notes │
│                              ││ tags: [weekly, draft]             │
├──────────────────────────────┤├───────────────────────────────────┤
│ pane:detail · 1/2/3 sub-tab   ││ 1/2/3 sub-tab · esc close         │
└──────────────────────────────┘└───────────────────────────────────┘
```

### `browse` + `local` + META sub-tab

```text
❮ Skills Navigator › Local · project-guide                  [help]
┌──────────────────────────────┐┌───────────────────────────────────┐
│ [ staging (3) ]  global (5)  ││ Local Skill · project-guide       │
│ [ local (2) ]                ││ path: /…/skills/project-guide/... │
├──────────────────────────────┤│ ────────────────────────────────  │
│ ▸ L project-guide            ││ IDENTITY                          │
│   L runbook                  ││ Local Skill                       │
│                              ││ project-guide                     │
│                              ││ description: project bootstrap …  │
│                              ││ ────────────────────────────────  │
│                              ││ META                              │
│                              ││ path: /…/skills/project-guide/... │
│                              ││ mtime: 1700000000000              │
│                              ││ size: 987 B                       │
├──────────────────────────────┤├───────────────────────────────────┤
│ pane:detail · 1/2/3 sub-tab   ││ 1/2/3 sub-tab · esc close         │
└──────────────────────────────┘└───────────────────────────────────┘
```

### `confirm-typed-phrase` overlay (delete a Global Skill)

```text
❮ Skills Navigator › Global · release-notes · confirm       [help]
┌──────────────────────────────┐┌───────────────────────────────────┐
│   staging (3) [ global (5) ]  ││ delete global skill "release-notes│
│        local (2)             ││ type the phrase to confirm:       │
├──────────────────────────────┤│ delete global skill release-notes │
│ ▸ G release-notes            ││ [_________________________________]│
│                              ││                                   │
│                              ││ return confirm · esc cancel       │
├──────────────────────────────┤├───────────────────────────────────┤
│ pane:list · mode:confirm     ││                                   │
└──────────────────────────────┘└───────────────────────────────────┘
```

### `confirm-typed-phrase` overlay (delete a Local Skill, rm-I)

```text
❮ Skills Navigator › Local · project-guide · confirm        [help]
┌──────────────────────────────┐┌───────────────────────────────────┐
│ [ staging (3) ]  global (5)  ││ Delete local skill "project-guide"│
│ [ local (2) ]                ││ Type the name to confirm:         │
├──────────────────────────────┤│ [_________________________________]│
│ ▸ L project-guide            ││                                   │
│                              ││ return confirm · esc cancel       │
├──────────────────────────────┤├───────────────────────────────────┤
│ pane:list · mode:confirm     ││                                   │
└──────────────────────────────┘└───────────────────────────────────┘
```

### `edit` + local skill + 409 conflict

```text
❮ Skills Navigator › Local · project-guide · edit · conflict[help]
┌──────────────────────────────┐┌───────────────────────────────────┐
│ [ staging (3) ]  global (5)  ││ the skill file changed on disk    │
│ [ local (2) ]                ││ since you opened it. what would    │
├──────────────────────────────┤│ you like to do?                   │
│ ▸ L project-guide            ││                                   │
│                              ││ current (server @ mtime 1700…):  │
│                              ││ <server content here>             │
│                              ││                                   │
│                              ││ draft (your $EDITOR exit):        │
│                              ││ <draft content here>              │
│                              ││                                   │
│                              ││ y reload · n keep my draft · esc  │
├──────────────────────────────┤├───────────────────────────────────┤
│ pane:list · mode:edit        ││                                   │
└──────────────────────────────┘└───────────────────────────────────┘
```

### `edit` + global skill + ok (staged update)

```text
❮ Skills Navigator › Global · release-notes · edit         [help]
┌──────────────────────────────┐┌───────────────────────────────────┐
│ [ staging (3) ]  global (5)  ││ Global Skill (stage update):      │
│        local (2)             ││ release-notes                     │
├──────────────────────────────┤│ update proposal staged. approve in │
│ ▸ G release-notes            ││ /skills-navigator.                │
│                              ││                                   │
│                              ││ esc back                          │
├──────────────────────────────┤├───────────────────────────────────┤
│ pane:list · mode:edit        ││                                   │
└──────────────────────────────┘└───────────────────────────────────┘
```

### `help` overlay (any pane)

```text
❮ Skills Navigator · help                                   [help]
┌───────────────────────────────────────────────────────────┐
│ Skills Navigator · Keybindings                             │
│ ↑↓     move selection                                      │
│ return open / approve                                      │
│ e      edit skill                                          │
│ d      delete skill                                         │
│ x      reject proposal                                      │
│ 1/2/3   primary tab in list focus · sub-tab in detail focus│
│ /      filter                                              │
│ r      refresh                                              │
│ ?      toggle this help                                      │
│ tab    focus list <-> detail                                 │
│ esc    cancel / close                                        │
│ q      close Skills Navigator                                │
└───────────────────────────────────────────────────────────┘
```

## Keymap

The full table lives in
[`bindings.ts`](../../source/opencode/packages/tui/src/feature-plugins/positronic/skills/bindings.ts).
Highlights:

| Mode | Pane | Key | Action |
|------|------|-----|--------|
| `browse` | `list` | `1` / `2` / `3` | switch staging / global / local |
| `browse` | `detail` | `1` / `2` / `3` | sub-tab SKILL.md / FRONTMATTER / META |
| `browse` | `list` | `↑` / `↓` | move selection |
| `browse` | — | `tab` / `shift+tab` | focus list ↔ detail |
| `browse` | `list` (`staging`) | `return` / `x` | approve / reject proposal |
| `browse` | `list` (`global` / `local`) | `return` | open detail |
| `browse` | `list` (`global` / `local`) | `e` | edit (Local: direct, Global: gate) |
| `browse` | `list` (`global` / `local`) | `d` | delete (Local: rm-I, Global: gate) |
| `browse` | — | `/` | enter filter mode |
| `browse` | — | `r` | refresh |
| `browse` | — | `?` | toggle help overlay |
| `browse` | — | `q` / `esc` | close Skills Navigator |
| `filter` | — | `escape` | exit filter (preserves query) |
| `filter` | — | `return` | open first filtered match |
| `help` | — | `escape` / `?` / `q` | close help |
| `confirm-typed-phrase` | — | `return` | confirm typed phrase |
| `confirm-typed-phrase` | — | `escape` | cancel |
| `confirm-reject` | — | `return` | confirm rejection |
| `confirm-reject` | — | `escape` | cancel rejection |
| `edit` (post-conflict) | — | `y` / `n` / `escape` | reload / keep-draft / cancel |

## Asymmetric protection

Every Global mutation routes through the service-layer guard in
[`protect.ts`](../../source/opencode/packages/positronic-skill-workshop/src/protect.ts):

- HTTP handler forwards `acknowledgeGlobal: true`.
- CLI forwards `--i-understand-this-is-global`.
- TUI requires the operator to type `<op> global skill <name>`
  exactly.

Any bypass returns `WorkshopError({ reason: "forbidden-global-action" })`
mapped to HTTP 403, CLI exit 4, and a red banner in the TUI.

## Conflict flow (Local edit)

A 409 from `POST /experimental/positronic/skill/edit` triggers:

1. **Refetch** the latest SKILL.md (`GET skill/show`) before rendering
   so the operator sees the actual current content.
2. The right pane shows the refreshed server content alongside the
   `$EDITOR` exit draft with three hints:
   - `y` reload — reopen `$EDITOR` seeded with the freshly refetched
     content.
   - `n` keep-draft — reopen `$EDITOR` seeded with the draft and use
     the refetched mtime for the next `expectedMtime`.
   - `esc` cancel the whole edit.
3. On `y` / `n` the dispatcher opens `$EDITOR` again with the chosen
   seed and `POST`s a fresh edit. On a new 409 the same view appears
   with the strategy switched.

## Related documents

- [Skills Navigator TUI README](../../source/opencode/packages/tui/src/feature-plugins/positronic/skills/README.md)
- [Skills Navigator refactor plan](../plans/POSITRONIC_CAPABILITY_SKILLS_NAVIGATOR_REFACTOR_PLAN.md)
- [Capability skills](../capabilities/skills.md)
- [ADR 0018 — Skills management](../decisions/0018-skill-management.md)
