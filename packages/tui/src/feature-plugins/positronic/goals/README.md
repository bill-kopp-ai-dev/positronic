# Goal Workshop

The Goal Workshop is the operator-facing read/pause/resume/clear surface
for the alternative-positronic durable goal of the active session. It
replaces the previous `/goal` slash command with a dedicated TUI route
(`/goal-workshop`) and keeps the conversational `/goal` for create-or-edit
only.

## Boundary

```
TUI keymap   ─►  GoalWorkshopLayout  ─►  api.request  ─►  Instance HTTP API
                                                       └─  experimental.positronic.goal.{read,pause,resume,clear}
```

The workshop **never** spawns `opencode goal ...` and does not import
`@positronic/goal` directly. Every mutation goes through
`TuiPluginApi.request` so the TUI stays a thin renderer over the
published HTTP contract (§2.5 of
`positronic/docs/plans/closed/POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN.md`).

## State model

`GoalWorkshopState` (`goals/types.ts`) is intentionally minimal:

- `pane: "list" | "detail"` — summary vs detail focus; below 80 columns only the focused pane is rendered.
- `detailTab: "status" | "lifecycle" | "meta"`.
- `mode: "browse" | "help" | "confirm-pause" | "confirm-resume" | "confirm-clear"`.
- `pauseReason`, `confirmInput` — input fields.
- `mutation: "idle" | "loading" | "error"` plus `mutationError`.

There is no `selectedIndex` or array of goals. The workshop is bounded
to zero or one goal. Its left pane summarizes status, project, limits used,
and available actions; the full objective appears once in the detail pane.
The unavailable History tab is omitted until the API exposes events.

## Action table

`goals/actions.ts` is a pure function `evaluate(goal, op) → ActionResult`
covering the five statuses × three operations (`pause`, `resume`,
`clear`) — **15 combinations**. Each result is either:

- `{ kind: "confirm", intent: ... }` — opens a confirm modal.
- `{ kind: "disabled", reason: string }` — the key is absent from the
  current browse keymap; direct dispatch still surfaces the reason and
  never issues a request.

`complete` and `block` are intentionally absent: they remain
agent-only capabilities.

## Bindings

`goals/bindings.ts` is pure data per `Mode`. The dispatcher in
`layout.tsx` dispatches via
`useGoalBindings(mode, goal, actions)`:

- `browse`: `?` help, `q/esc` close, `↵`/`tab` switch summary and detail,
  `1..3` jump to a detail tab. Mutation keys follow the current status:
  active exposes `p`/`c`; paused, blocked, or budget-limited expose `r`/`c`;
  complete exposes `c`.
- `help`: `?`, `q`, `esc` close help (not the route).
- `confirm-*`: `↵` confirm (clear requires the typed phrase), `esc`
  cancel; `q` is intentionally **not** bound to `confirm.submit`.

## HTTP contract

| Capability | Method and path | Body | Success |
|---|---|---|---|
| `experimental.positronic.goal.read` | `GET /experimental/positronic/goal/:sessionID` | — | `{ goal?: GoalRecord }` |
| `experimental.positronic.goal.pause` | `POST /experimental/positronic/goal/:sessionID/pause` | `{ reason?: string }` | `{ goal: GoalRecord }` |
| `experimental.positronic.goal.resume` | `POST /experimental/positronic/goal/:sessionID/resume` | — | `{ goal: GoalRecord }` |
| `experimental.positronic.goal.clear` | `DELETE /experimental/positronic/goal/:sessionID` | — | `{ cleared: boolean }` |

`GoalError.reason → HTTP`:

- `invalid-input` → 400
- `missing` → 404
- `invalid-transition` / `active-goal-exists` → 409
- `corrupt-state` / `io` / `evidence-required` → 500

## Conversational slash and CLI

- `/goal <objective>` (or `/goal` empty to inspect) is the only
  conversational entry. The template lives at
  `packages/opencode/src/command/template/positronic/goal.txt`.
- `opencode goal edit --session <ses> --objective "..."` is the CLI
  counterpart and is the only new subcommand; `create`, `status`,
  `pause`, `resume`, and `clear` remain available for parity but the
  workshop is the operator-directed surface.
