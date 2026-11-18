# Positronic Projects TUI

The Projects Navigator is a split-pane TUI for managing Positronic
project capsules (`.positronic/`), built on `@opentui/solid` and wired
into the same `experimental.positronic.project.*` HTTP capabilities
that the CLI and slash commands already exercise.

This document is the entry point for operators and contributors who
land in the source tree. For the original design rationale see
[`projects-TUI.md`](../../../../../../positronic/docs/TUIs/projects-TUI.md);
for the formal implementation plan see
[`POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md`](../../../../../../positronic/docs/TUIs/POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md)
and
[`projects-TUI-layout.md`](../../../../../../positronic/docs/TUIs/projects-TUI-layout.md).

## Preview

```text
Positronic Projects                                       q close
┌──────────────────────────────────────────────────────────┐
│ * alternative-positronic [full]      ~/Projects/alterna.. │
│   demo                  [default]    ~/Projects/demo       │
│ ! _broken                              ~/Projects/_broken    │
│   ... (scroll)                                             │
├────────────────────────┬─────────────────────────────────┤
│ alternative-positronic │ [ PROJECT.md ]  policy.json  journal│
│ trust: full            │ # alternative-positronic             │
│ opened: yes (2h ago)   │ ## Stack                              │
│ journal: 3 entries     │ - bun + effect + opencode               │
│                        │ ## Verify                              │
│                        │ bun test                                │
├────────────────────────┴─────────────────────────────────┤
│ ↑/↓ move | enter open | / filter | c close | e edit | ? help│
└─────────────────────────────────────────────────────────┘
```

The full ASCII preview (state `browse + project selected`) lives in
[`projects-TUI-preview.txt`](../../../../../../positronic/docs/TUIs/projects-TUI-preview.txt).

## What the TUI does (v1)

- **Browse the project registry** — left pane, scrollable, with
  `*` (open), ` ` (closed) and `!` (orphan / broken capsule) indicators.
- **Open and close projects** — `enter` opens the selected project;
  `c` starts an inline `[Y/n]` confirmation prompt in the right pane.
- **Route-scoped selection** — in a chat route, opening or closing a project
  transitions the current session through the authenticated session-placement
  endpoint. The Navigator displays the session's effective project first and
  labels the persisted operator selection separately; Home displays an
  explicit next-session destination or its absence. Confirming Enter also
  opens that project in the operator's global selection; a failed response
  after one confirmed step preserves that partial result for reconciliation.
- **Filter the list** — `/` enters `filter` mode with a live search
  input; `esc` exits.
- **Inspect a project** — right pane shows metadata, three sub-tabs
  (`PROJECT.md` / `policy.json` / `journal`), and a contextual footer
  hint.
- **Edit PROJECT.md and policy.json** — `e` spawns the operator's
  `$EDITOR` on a tmp file seeded with the server-side content; on
  exit 0 the file is persisted via `POST projectFile` with the
  captured `expectedMtime`. 409 conflicts surface a reload/diff/cancel
  prompt.
- **Browse the projectRoot tree** — when a project is selected the
  left pane switches to a depth-bounded file tree that honours
  gitignore, `policy.sensitivePaths` and hard excludes
  (`node_modules`, `.git`, `dist`, `.cache`, `.positronic/journal`).
- **Edit arbitrary files from the tree** — `e` on a tree row opens
  the file in `$EDITOR` with the trust gate applied (see §4.1 of
  `projects-TUI-layout.md` for the full `trust × sensitive` table).
- **Loading and error states** — every async resource is rendered
  through the shared `<Loading>` / `<ErrorView>` components (see
  [`loading.tsx`](./loading.tsx)).

Session transitions use the durable revision and request receipt. Busy sessions,
revision conflicts, missing/unavailable capsules, registry failures and
persistence failures remain recoverable UI states; a failed transition does not
invent a selection or discard the operator's input. A lost response is
reconciled by request ID, and stale responses from another chat are ignored.

## Descriptive metadata

Press `4` in the tabs view to inspect `project.json`, then `e` to edit display
name and description. The server validates the capsule and preserves identity,
creation timestamp and other author fields. The editor uses the captured mtime;
a conflict opens a choice to reload the current file, reopen the draft against
the latest mtime, or discard it. When keeping a metadata draft, only fields
changed in that draft are applied, preserving concurrent changes to other
fields. This changes descriptive metadata; credentials and execution policy
remain on the host. The equivalent CLI is
`projects read-metadata <name>` followed by
`projects update-metadata <name> --file <patch.json> --expected-mtime <mtime>`.

## Source map

| File | Responsibility |
|------|----------------|
| [`layout.tsx`](./layout.tsx) | Root composition: `<Frame>`, left + right panes, mode machine, key bindings, fetch orchestration. |
| [`browse.tsx`](./browse.tsx) | `<ProjectsBrowse>` — virtual list of projects with empty/loading/error states. |
| [`filter.tsx`](./filter.tsx) | `<ProjectsFilter>` — `<input>` + filtered list. |
| [`tree.tsx`](./tree.tsx) | `<ProjectTree>` — depth-bounded file tree + trust-aware footer hint. |
| [`detail.tsx`](./detail.tsx) | `<ProjectDetail>` — left-pane summary (displayName, trust, opened, journal). |
| [`tabs.tsx`](./tabs.tsx) | `<ProjectTabs>` — `PROJECT.md` / `policy.json` / `journal` sub-tabs. |
| [`confirm.tsx`](./confirm.tsx) | `<ConfirmClose>` and `<ConfirmEdit>` — inline `[Y/n]` prompts. |
| [`edit.tsx`](./edit.tsx) | `<EditArbitrary>` and `<EditStructured>` + `spawnEditorOnTmp`. |
| [`loading.tsx`](./loading.tsx) | Shared `<Loading>` and `<ErrorView>` (Épico 9). |
| [`trust.ts`](./trust.ts) | `actionFor(trust, sensitive)` and `footerHint(...)` — pure UX rules (Épico 8). |
| [`bindings.ts`](./bindings.ts) | `useProjectsBindings(mode, ...)` — namespaced keymap. |
| [`frame.tsx`](./frame.tsx) | `<Frame>` — chrome (title, breadcrumb, footer). |
| [`types.ts`](./types.ts) | Wire types (`ProjectListItem`, `TreeNode`, `JournalResponse`, ...). |

The HTTP surface lives in the submodule's positronic-projects
package: `packages/positronic-projects/src/tree.ts` (the walker +
`GitignoreMatcher`), `packages/positronic-projects/src/registry.ts`
(the `tree`/`readFile`/`writeFile` Effect API) and
`packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts`
(the schema + endpoint registration).

## Keymap (quick reference)

The full table lives in `bindings.ts`. The footer keymap string the
operator sees on the bottom-right of the chrome changes based on the
focused pane and the active mode:

- **`browse` + list-focus** — `↑/↓ move · ↵ open · l tabs · c close · D delete · n new · r refresh · H hidden · I ignored · ? help · q close · tab focus`
- **`browse` + tree-focus** — `↑/↓ move · ↵ open · l expand · h back · e edit · D delete · R refresh · H hidden · I ignored · tab focus`
- **`filter`** — `esc clear · ↵ open · q exit filter`
- **`tabs`** — `1/2/3 switch · e edit · h back · q close · <tab name> · …`
- **`confirm-close` / `confirm-edit`** — `y confirm · n/esc cancel`
- **`confirm-delete`** — `↵ submit typed name · esc/ctrl+c cancel` (operator must type the project name to confirm; see §[confirm-delete](#confirm-delete-rm-1--i-style-double-check))
- **`edit-structured` / `edit-arbitrary`** — `$EDITOR owns terminal · …`

Every key in the [`Keymap (full)`](#keymap-full) table below works
regardless of which pane owns the keyboard (cross-pane). The footer
just surfaces the most useful subset for the current context. To
verify the wiring, run `bun test …/projects-keymap-smoke.test.ts`.

Highlights:

| Mode | Key | Action |
|------|-----|--------|
| `browse` | `↑` / `↓` | move cursor |
| `browse` | `enter` | open the selected project |
| `browse` | `/` | enter filter mode |
| `browse` | `c` | start close confirmation |
| `browse` | `D` (shift+d) | start delete confirmation (refuses if project is open) |
| `browse` | `n` | hint to open `/project-create` |
| `browse` | `r` | refetch the list |
| `browse` | `?` | show help hint in footer |
| `browse` | `q` | leave the route |
| `filter` | `enter` | open the highlighted match |
| `filter` | `esc` | exit filter mode |
| `confirm-close` | `y` | confirm close |
| `confirm-close` | `n` / `esc` | cancel |
| `confirm-delete` | `↵` (after typing the project name) | submit typed name; deletes only if it matches `displayName` exactly |
| `confirm-delete` | `esc` / `ctrl+c` | cancel |
| `confirm-edit` | `y` | confirm + spawn `$EDITOR` |
| `confirm-edit` | `n` / `esc` | cancel |
| `tabs` | `1` / `2` / `3` | switch to PROJECT.md / policy.json / journal |
| `tabs` | `e` | edit the active tab (`PROJECT.md` or `policy.json`) |
| `tree` | `↑` / `↓` | move cursor in the tree |
| `tree` | `enter` | open dir (toggle) or open file in `$EDITOR` |
| `tree` | `l` | expand directory |
| `tree` | `h` | collapse directory / back to root |
| `tree` | `e` | edit the selected file (trust-gated) |
| `tree` | `R` | refresh tree |
| `tree` | `H` | toggle hidden files |
| `tree` | `I` | toggle gitignored files |
| `tree` | `esc` / `q` | back to `tabs` |
| `edit-*` | `ctrl+c` | cancel the in-flight `$EDITOR` |

## Confirm-delete: `rm(1) -I`-style double check

`confirm-delete` is the only mode that does **not** accept a single
keystroke to confirm. Because the action is destructive and irreversible
(`fs.remove({ recursive: true, force: true })`), the operator must type
the full project name before the server-side delete is allowed to fire:

1. Press `D` (shift+d) on a closed project — the dialog opens with an
   empty input box pre-focused.
2. Type the project name character-by-character. The `[↵] Delete
   project` chip turns red the moment the buffer equals
   `displayName` exactly; otherwise it stays muted and a press of
   `↵` clears the buffer and surfaces the "typed name does not match"
   error inline.
3. Press `↵` to fire `DELETE .../delete`. Press `Esc` or `Ctrl+C` at
   any time to abort.

This mirrors `rm(1) -I` semantics: there is no single-key shortcut, so a
muscle-memory `y` (or a stray `Enter`) cannot trigger a delete by
itself. The CLI command mirrors the same safeguard via
`@clack/prompts.text` with a `validate` callback, and the slash
command template instructs the agent to ask the operator to type the
name before calling the capability.

## Editor helper contract

The TUI never spawns `$EDITOR` directly. It calls
[`openEditor`](../../../editor.ts), which returns a discriminated
`OpenEditorResult`:

```ts
type OpenEditorResult =
  | { _tag: "ok"; value: string; tmpfile: string }
  | { _tag: "no-editor"; message: string }
  | { _tag: "exit"; code: number | null; signal: NodeJS.Signals | null }
  | { _tag: "spawn-error"; cause: Error }
  | { _tag: "read-error"; message: string }
```

The renderer is always resumed in `finally`, even when the subsequent
`POST projectFile` call fails. 409 conflicts are mapped to
`EditStatus._tag === "conflict"` and offer a reload/diff/cancel
prompt.

## Trust × sensitive UX table

From [`trust.ts`](./trust.ts):

| Trust | Sensitive? | Action |
|-------|------------|--------|
| `full` | any | direct edit |
| `default` | false | direct edit |
| `default` | true | confirm-edit prompt |
| `minimal` | false | confirm-edit prompt |
| `minimal` | true | **blocked** — hint only |

Trust is UX, not authorization. The server still validates
`relpath` (no `..`, no absolute, no NUL, no symlinks), enforces
1 MiB max content, and returns 409 on `expectedMtime` mismatch.

## Test coverage

`bun test` in `packages/tui/test/feature-plugins/positronic/`
(`projects*.test.tsx`) covers:

- the 8 wireframes at 80x24 in [`projects-wireframes.test.tsx`](../../../../test/feature-plugins/positronic/projects-wireframes.test.tsx)
- the trust × sensitive table in [`projects-trust.test.ts`](../../../../test/feature-plugins/positronic/projects-trust.test.ts)
- the `<Loading>` / `<ErrorView>` reuse in
  [`projects-loading.test.tsx`](../../../../test/feature-plugins/positronic/projects-loading.test.tsx)
  and
  [`projects-loading-integration.test.tsx`](../../../../test/feature-plugins/positronic/projects-loading-integration.test.tsx)
- the tree, browse, filter, confirm, edit, journal components
  individually

The HTTP surface is covered in `packages/positronic-projects/test/`:
`tree.test.ts` (walker + `GitignoreMatcher`) and `capsule.test.ts`
(`ProjectPolicy`, `sensitivePaths`, validation).

## Related documents

- [Plan formal](file:///home/bill/Projects/alternative-positronic/positronic/docs/TUIs/POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md)
- [Wireframes by state](file:///home/bill/Projects/alternative-positronic/positronic/docs/TUIs/projects-TUI-layout.md)
- [ASCII preview](file:///home/bill/Projects/alternative-positronic/positronic/docs/TUIs/projects-TUI-preview.txt)
- [Capability document](file:///home/bill/Projects/alternative-positronic/positronic/docs/capabilities/project.md)
- [ADR 0007 — Projects registry](file:///home/bill/Projects/alternative-positronic/positronic/docs/decisions/0007-projects-registry.md)
- [TEST-GUIDE §TUI de projetos](file:///home/bill/Projects/alternative-positronic/TEST-GUIDE.md#tui-de-projetos)
