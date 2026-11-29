# Skills TUI — layout and wireframes (v3)

The Skills Navigator is the visual surface opened by `/skill-workshop`.
It combines the proposal review queue (`staging`) with installed Global
and Local Skills and deliberately shares its chrome with the Projects
Navigator.

The command remains `/skill-workshop`; “Skills Navigator” is the title of
the surface. The TUI consumes the existing
`experimental.positronic.skill.*` and
`experimental.positronic.skill.workshop.*` capabilities.

## Visual contract

- navigation rail: 42 columns on terminals `>=100`, 34 columns from
  `80–99`;
- compact mode below 80 columns: only the focused pane is rendered;
- one vertical divider, no complete border around the list;
- `backgroundPanel` for navigation, `backgroundElement` for selection;
- focus-aware `┃` selection accent;
- two-line rows: identity first, description/context second;
- semantic markers: `G`/`L` for scope and `+`/`~`/`−` for operation;
- paths and file metadata appear only in the detail pane;
- tabs use a `▸` marker, bold active label and an element background;
- proposal, confirmation, conflict and metadata surfaces use the same
  `Card`, `StatusBadge` and `KeyChip` vocabulary as Projects Navigator.

## State machine

```text
activeTab: staging ───────── global ───────── local
                │               │               │
                └───────────────┴───────────────┘
                                │
pane:                       list ⇄ detail
                                │
detailTab:              skill-md | frontmatter | meta

mode: browse | filter | help | confirm-typed-phrase | confirm-reject | edit
```

`activeTab`, `pane` and `detailTab` are orthogonal. `mode` is reserved
for transient flows and never duplicates the active tab or focused pane.

## Wide layout

### Staging with a Global proposal

```text
┌──────────────────────────────────────────────────────────────────────────┐
│ ❮ Skills Navigator › Staging › release-notes          [? help · esc]    │
├──────────────────────────────────────────────────────────────────────────┤
│ ▸ STAGING 3   GLOBAL 5   LOCAL 2 │ ~ release-notes       UPDATE · GLOBAL │
│───────────────────────────────────│ proposed by agent-1                    │
│ ▼ GLOBAL SKILL (2)               │───────────────────────────────────────│
│ ┃ ~ release-notes                │ ┃ REVIEW REQUIRED                     │
│     update · global · by agent-1 │ ┃ Global approval requires the phrase.│
│   − old-helper                   │ ┃ phrase: update global skill …       │
│     delete · global · by cleanup │                                       │
│                                  │ ┃ PROPOSED CONTENT                    │
│ ▼ LOCAL SKILL (1)                │ ┃ ---                                 │
│   + project-guide                │ ┃ name: release-notes                 │
│     create · local · by bootstrap│ ┃ ---                                 │
│                                  │ ┃ # Release notes                     │
│                                  │                                       │
│                                  │ [a approve] [x reject] [esc back]     │
├───────────────────────────────────┴───────────────────────────────────────┤
│ staging · 3 proposals      list focus    ↵ inspect · a approve · x reject│
└──────────────────────────────────────────────────────────────────────────┘
```

Proposal rows do not repeat `staged`; the tab already defines the queue.
Global and Local groups use `SectionHeader`. Create, update and delete
remain distinguishable when color is unavailable.

### Installed Global Skill — `SKILL.md`

```text
┌──────────────────────────────────────────────────────────────────────────┐
│ ❮ Skills Navigator › Global › project-bootstrap       [? help · esc]    │
├──────────────────────────────────────────────────────────────────────────┤
│   STAGING 3  ▸ GLOBAL 5   LOCAL 2 │ G project-bootstrap    GLOBAL SKILL │
│───────────────────────────────────│ Configure a new Positronic project…  │
│ ┃ G project-bootstrap            │ modified 2026-09-24                  │
│     Configure a new project…     │──────────────────────────────────────│
│   G skill-creator                │ ▸ SKILL.md  FRONTMATTER  META         │
│     Create or update skills…     │──────────────────────────────────────│
│                                  │ ┃ CONTENT                             │
│                                  │ ┃ ---                                 │
│                                  │ ┃ name: project-bootstrap             │
│                                  │ ┃ ---                                 │
│                                  │ ┃ # Project bootstrap                 │
│                                  │ ┃ …                                   │
├───────────────────────────────────┴───────────────────────────────────────┤
│ global · 5 skills          detail focus   tab list · 1/2/3 view · e edit│
└──────────────────────────────────────────────────────────────────────────┘
```

The description is the secondary line in the list. The absolute path is
not rendered there.

### Installed Local Skill — `META`

```text
L project-guide                                      LOCAL SKILL · 987 B
Project bootstrap guide.
modified 2026-09-24
────────────────────────────────────────────────────────────────────────
  SKILL.md   FRONTMATTER  ▸ META
────────────────────────────────────────────────────────────────────────
┃ IDENTITY
┃ project-guide
┃ Local Skill
┃ Project bootstrap guide.

┃ LOCATION
┃ /project/.positronic/skills/project-guide/SKILL.md

┃ FILE
┃ size      987 B
┃ modified  2026-09-24
┃ mtime     1790208000000
```

`META` uses cards for identity, location and file facts. `SKILL.md` and
`FRONTMATTER` use a scrollable `ContentPanel` with one semantic left edge.

## Compact layout

At fewer than 80 columns, the split is replaced by one focused pane:

```text
list focus                         detail focus
┌──────────────────────────────┐   ┌──────────────────────────────┐
│ ▸ STAGING 3  GLOBAL 5 LOCAL 2│   │ G project-bootstrap          │
│──────────────────────────────│   │ ▸ SKILL.md FRONTMATTER META  │
│ ▼ GLOBAL SKILL (2)           │ ⇄ │ ┃ CONTENT                    │
│ ┃ ~ release-notes            │tab│ ┃ # Project bootstrap        │
│     update · global · by a.  │   │ ┃ …                          │
└──────────────────────────────┘   └──────────────────────────────┘
```

Confirmation and edit modes always show the detail pane in compact mode,
even when the action originated in list focus.

## Empty, loading and error states

Empty states have a title plus one actionable line:

```text
No skill selected
↑/↓ choose · ↵ open details
```

- staging: `No staged proposals` / `New proposals from agents appear here.`;
- global: `No Global Skills installed`;
- local: `No Local Skills in this project`;
- filter: `No matches` / `Try a broader name, scope or agent.`.

Loading and error resources remain independent per collection. A failed
Local request never turns into an empty list and never blocks Global or
staging.

## Confirmations

Global mutations and Local deletes use a centered, width-limited surface:

```text
Confirm destructive action

┃ DANGER
┃ Delete local skill "project-guide" — type the name to confirm:
┃ Type exactly: project-guide

[ project-guide____________________________________________ ]

[↵ confirm] [esc cancel]
```

- Global mutation: warning card, or danger card for delete;
- Local delete: danger card;
- rejection: decision-note card and required reason input;
- errors use `theme.error`, never a hardcoded color;
- server-side protection and typed phrases are unchanged.

## Edit and conflict

Edit status uses cards with semantic badges. A successful Global edit
states that the update proposal is available in `/skill-workshop`.

On HTTP 409, the right pane shows:

```text
┃ CONFLICT DETECTED
┃ The skill file changed on disk since you opened it.
┃ Choose which version should seed the next editor session.

current (server @ mtime …):
<server content>

draft (your $EDITOR exit):
<draft content>

[y reload] [n keep draft] [esc cancel]
```

The resolution behavior is unchanged: `y` seeds the latest server
content, `n` retains the draft with the newest mtime, and `esc` cancels.

## Help overlay

Help is centered and grouped instead of being an unstructured command
list:

```text
Skills Navigator · Keybindings

NAVIGATION
↑↓ move selection · return open
1/2/3 tabs or detail views · tab change focus
/ filter · r refresh

ACTIONS
a approve · x reject
e edit · d delete

VIEW
? toggle help · esc cancel/close · q close
```

## Keymap

| Mode | Pane | Key | Action |
|---|---|---|---|
| browse | list | `1` / `2` / `3` | switch staging / global / local |
| browse | detail | `1` / `2` / `3` | switch SKILL.md / FRONTMATTER / META |
| browse | list | `↑` / `↓` | move selection |
| browse | — | `tab` / `shift+tab` | focus list ⇄ detail |
| browse | staging | `return` / `a` / `x` | inspect / approve / reject |
| browse | global/local | `return` | load detail |
| browse | global/local | `e` / `d` | edit / delete with scope gate |
| browse | — | `/` / `r` / `?` | filter / refresh / help |
| browse | — | `q` / `esc` | close Skills Navigator |
| filter | — | `return` / `escape` | open match / clear filter |
| confirm-* | — | `return` / `escape` | commit / cancel |
| edit conflict | — | `y` / `n` / `escape` | reload / keep draft / cancel |

## Test matrix

The component snapshots cover 80×24 and a composed 120×36 staging
screen. Pure tests pin responsive boundaries at 79, 80, 99 and 100
columns. Regression tests for the shared Projects `Frame` and wireframes
must be run whenever shared chrome changes.

## Related documents

- [Visual refactor plan](../../plans/closed/POSITRONIC_CAPABILITY_SKILL_WORKSHOP_VISUAL_REFACTOR_PLAN.md)
- [Functional refactor plan](../../plans/closed/POSITRONIC_CAPABILITY_SKILLS_NAVIGATOR_REFACTOR_PLAN.md) (superado pelo F4 entregue em `/skill-workshop`)
- [Skills capability](../../../../docs/reference/capabilities/skills.md)
- [ADR 0018 — Skills management](../../decisions/0018-skill-management.md)
