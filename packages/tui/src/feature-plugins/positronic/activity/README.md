# Activity Panel

The activity panel is the operator-facing read surface for the work that
belongs to a session: the agenda occurrences that produced it and the goal
that drives it. It is a TUI route (`/activity-panel`) opened from the
session footer or by `ctrl+shift+v`.

Phase 1 of
[Plano 23](../../../positronic/docs/plans/23-POSITRONIC_TUI_ACTIVITY_PANEL_PLAN.md)
covers the two sources that already have a consumer. The other sources —
inbox, session shell, subagents — and every action enter the panel only
after their server operation is qualified.

## Boundary

```
TUI keymap   ─►  ActivityPanelLayout  ─►  api.request  ─►  Instance HTTP API
                                                       ├─  experimental.positronic.goal.read
                                                       └─  experimental.positronic.schedule.{list,history}
```

The panel **only reads**. Opening it, closing it, refreshing it and moving
the selection never review, promote, wake or spawn anything. It never
imports `@positronic/schedule` or `@positronic/goal` directly: every
answer comes from the published HTTP contract through
`TuiPluginApi.request`.

## Scope

The panel shows one scope at a time and names it in the list pane and in
the footer. Phase 1 reads the session scope:

- the session id comes from the route parameters;
- the directory comes from the session, so the run read carries the
  `directory` query the routing middleware reads and the goal read names
  the session in the path.

The project scope is not wired yet. A panel opened without a session says
so instead of guessing a project.

## Sources

| Source | Read | Bounded by |
|---|---|---|
| `agenda` | `GET /experimental/positronic/schedule` filtered by the session target, then `GET /experimental/positronic/schedule/:name/runs` for each matching schedule | 5 schedules, 10 runs each |
| `goal` | `GET /experimental/positronic/goal/:sessionID` | one goal |

The schedule list is filtered by the session before any history is read:
a V2 target names the parent session and the dispatcher opens one child
per occurrence, a legacy `sessionID` names the session directly. The
panel never reads the history of the schedules that do not belong to the
scope. When more schedules match than the cap allows, the panel says how
many were left out instead of reading them all.

## State model

Every source carries its entries, the error of the last read, the moment
of the last read and whether a read is pending. `sourceState` derives the
state the operator sees:

- `loading` — a read is pending and nothing was read yet;
- `empty` — the source answered and has nothing for this scope;
- `unavailable` — the read failed and there is nothing to show;
- `stale` — the read failed and the previous entries are kept, marked with
  the failure and the age of the data;
- `ready` — the source answered with entries.

`empty`, `unavailable` and `stale` read differently on purpose: an empty
list is a fact, an unavailable source is a fault, and a stale view is a
fault over data that is still on screen.

## Bindings

`activity/bindings.ts` is plain data per mode, dispatched by
`useActivityBindings`:

- `browse`: `1` agenda, `2` goal, `↑`/`↓` (or `k`/`j`) move the
  selection, `tab` switches list and detail, `↵` opens the workshop of the
  selected entry, `w` opens the Schedule Workshop, `g` opens the Goal
  Workshop, `r`/`f5` refresh, `?` help, `q`/`esc` close;
- `help`: `?`, `q`, `esc` close the help, not the route.

The Workshop shortcuts exist because the server exposes the run history by
schedule name only. Until a query scoped to the session exists, the panel
points at the Workshop that owns the full history.
