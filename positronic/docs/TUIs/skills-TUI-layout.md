# Skills TUI — layout and wireframes

The Skills TUI is a three-tab navigator (`staging` / `global` / `local`)
attached to the existing `/skill-workshop` route. It mirrors the
structure of the Projects Navigator but uses the operator-first
contract of the skill management capabilities:

- **Local** skills can be inspected, edited, and deleted in place.
- **Global** skills require an exact confirmation phrase
  (`create global skill <name>`, `update global skill <name>`,
  `delete global skill <name>`) before any mutation is staged.
- **Staging** shows every proposal still waiting on the operator.

## State machine

```text
                   ┌──────────────┐
                   │   tabs (id)  │ ← default after refresh
                   └──────┬───────┘
        ┌─────────────────┼─────────────────┐
        │                 │                 │
┌───────▼─────┐  ┌────────▼────────┐  ┌─────▼───────┐
│ tab-staging │  │   tab-global    │  │  tab-local  │
│  (review)   │  │ (Global Skills) │  │ (Local)     │
└──────┬──────┘  └────────┬────────┘  └─────┬───────┘
       │                  │                 │
       │ 1/2/3           │ 1/2/3           │ 1/2/3
       ▼                  ▼                 ▼
   switch tab         switch tab         switch tab
```

The two confirm overlays (`confirm-global`, `confirm-reject`) are
modal: the left pane is replaced and the keymap binds only to
`return` / `escape`.

## Wireframes

### `browse` + `tabs` (initial)

```text
Positronic Skill Workshop                                 q close
┌──────────────────────────────────────────────────────────┐
│ [ staging (3) ]  global (5)  local (2)                   │
├──────────────────────────────────────────────────────────┤
│ staged  create global skill release-notes  by agent-1    │
│ staged  update global skill release-notes  by agent-1    │
│ staged  delete global skill release-notes  by agent-1    │
├──────────────────────────────────────────────────────────┤
│ Select a skill or staged proposal.                       │
└──────────────────────────────────────────────────────────┘
```

### `tab-staging` + proposal selected

```text
Positronic Skill Workshop                                 q close
┌──────────────────────────────────────────────────────────┐
│ [ staging (3) ]  global (5)  local (2)                   │
├─────────────────────────────┬────────────────────────────┤
│   create global skill …     │ Global Skill · release-…   │
│ * update global skill …     │ update · staged             │
│   delete global skill …     │ by agent-1                  │
│                             │ Approving a Global proposal│
│                             │ requires --i-understand…   │
├─────────────────────────────┴────────────────────────────┤
│ enter approve · x reject · r refresh · q close           │
└──────────────────────────────────────────────────────────┘
```

### `tab-global` + skill selected

```text
Positronic Skill Workshop                                 q close
┌──────────────────────────────────────────────────────────┐
│ [ staging (3) ]  [ global (5) ]  local (2)               │
├─────────────────────────────┬────────────────────────────┤
│ G release-notes             │ Global Skill · release-no… │
│ G agent-of-the-week         │ ## Verify                   │
│ G weekly-digest             │ bun test                    │
├─────────────────────────────┴────────────────────────────┤
│ e stage update · d stage delete (--i-understand-…) · en… │
└──────────────────────────────────────────────────────────┘
```

### `confirm-global` overlay (delete)

```text
Positronic Skill Workshop                                 q close
┌──────────────────────────────────────────────────────────┐
│ [ staging (3) ]  [ global (5) ]  local (2)               │
├─────────────────────────────┬────────────────────────────┤
│ G release-notes             │ Confirm global mutation:   │
│ G agent-of-the-week         │ delete release-notes       │
│ G weekly-digest             │ Type exactly:               │
│                             │ delete global skill        │
│                             │ release-notes              │
│                             │ [________________________] │
├─────────────────────────────┴────────────────────────────┤
│ return confirm · esc cancel                              │
└──────────────────────────────────────────────────────────┘
```

### `tab-local` + skill selected

```text
Positronic Skill Workshop                                 q close
┌──────────────────────────────────────────────────────────┐
│ [ staging (3) ]  global (5)  [ local (2) ]               │
├─────────────────────────────┬────────────────────────────┤
│ L project-guide             │ Local Skill · project-gui… │
│ L runbook                   │ # project-guide             │
│                             │ ## Stack                    │
│                             │ - bun + effect + opencode    │
├─────────────────────────────┴────────────────────────────┤
│ e edit in place · d delete in place · enter show         │
└──────────────────────────────────────────────────────────┘
```

## Keymap

The full table lives in
[`bindings.ts`](../../source/opencode/packages/tui/src/feature-plugins/positronic/skills/bindings.ts).
Highlights:

| Mode | Key | Action |
|------|-----|--------|
| `tabs` | `1` / `2` / `3` | switch to staging / global / local |
| `tabs` | `e` | edit (Local: direct, Global: stage update) |
| `tabs` | `d` | delete (Local: direct, Global: stage delete) |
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

## Related documents

- [Skill Workshop TUI README](../../source/opencode/packages/tui/src/feature-plugins/positronic/skills/README.md)
- [Capability skills](../capabilities/skills.md)
- [ADR 0018](../decisions/0018-skill-management.md)
