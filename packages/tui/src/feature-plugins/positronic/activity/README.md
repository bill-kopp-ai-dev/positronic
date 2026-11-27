# Activity Panel

The activity panel is the operator-facing read surface for the work that
belongs to a session: the agenda occurrences that produced it, the inputs the
session still owes, the children it opened, the shell jobs it owns and the
goal that drives it. It is a TUI route (`/activity-panel`) opened from the
session footer or by `ctrl+shift+v`.

Phase 2 of
[Plano 23](../../../positronic/docs/plans/23-POSITRONIC_TUI_ACTIVITY_PANEL_PLAN.md)
adds the evidence the session owns and the correlation between the sources.
Phase 3 adds the action of each source: the panel cancels the work through the
operation of its owner and then reports the outcome the sources confirm.
Phase 4 verifies the panel against `opencode serve` and fixes what the
verification found: the scope of a read and the cut of the history cap.

## Boundary

```
TUI keymap   ─►  ActivityPanelLayout  ─►  api.request  ─►  Instance HTTP API
                                                       ├─  experimental.positronic.goal.read
                                                       ├─  experimental.positronic.schedule.{list,history}
                                                       ├─  experimental.positronic.session.activity.read
                                                       ├─  experimental.positronic.schedule.run.cancel
                                                       ├─  experimental.positronic.session.delegation.cancel
                                                       └─  experimental.positronic.session.process.cancel
```

The panel **only reads** until `x` is pressed. Opening it, closing it,
refreshing it and moving the selection never review, promote, wake or spawn
anything. The one action it offers is a cancel, sent to the operation of the
source that owns the work. It never imports `@positronic/schedule` or
`@positronic/goal` directly: every answer comes from the published HTTP
contract through `TuiPluginApi.request`.

## Scope

The panel shows one scope at a time and names it in the list pane and in
the footer. It reads the session scope:

- the session id comes from the route parameters;
- the directory comes from the session, so the run read carries the
  `directory` query the routing middleware reads and the goal read names
  the session in the path.

The project scope is not wired yet. A panel opened without a session says
so instead of guessing a project.

Every read belongs to the scope it was asked for. The panel keeps the
identity of the scope whose entries are on screen, drops the answer of a read
that a newer read superseded, and rereads when the session or the project
changes. The entries of the old scope leave the screen with it, so the work
of one session never appears under the header of another.

## Sources

| Source | Read | Bounded by |
|---|---|---|
| `work` | `GET /experimental/positronic/schedule` filtered by the session target, then `GET /experimental/positronic/schedule/:name/runs` for each matching schedule, and `GET /experimental/positronic/session/:sessionID/activity` | 5 schedules, 10 runs each, 20 entries per activity list |
| `goal` | `GET /experimental/positronic/goal/:sessionID` | one goal |

The schedule list is filtered by the session before any history is read:
a V2 target names the parent session and the dispatcher opens one child
per occurrence, a legacy `sessionID` names the session directly. The
panel never reads the history of the schedules that do not belong to the
scope. When more schedules match than the cap allows, the panel says how
many were left out instead of reading them all.

The run history is capped too, and the server says how many occurrences the
schedule has next to the capped list. The panel turns that into the count of
the occurrences the cap left out (`omittedByBound` in `work/work.ts`). A
server that does not send the total leaves the cut unknown, and the panel
claims none.

The session activity read returns the evidence the session owns:

- the inputs it still owes and the inputs it already settled, with the
  origin that names the work that produced them;
- the delegations it owns, read by the parent link and by the Location of
  the session;
- the shell jobs it owns, read from their receipt.

## Correlation

The sources report the same piece of work from different angles. An
occurrence, the input it admitted and the child it opened are one job, so
the panel folds them into one row instead of counting three. The fold is by
origin identity: an input or a delegation that names the same `scheduleID`
and `runID` belongs to the occurrence the agenda reported. What cannot be
folded keeps its own row, because the panel then shows evidence it has and
nothing it does not have.

`work/work.ts` holds the fold, `work.ts` also derives the state of each
facet and the lifecycle of a row:

- the **lifecycle** is admission, promotion, execution and outcome, each
  with the evidence of the source that reports it, and each saying so when
  no source reports it;
- the **states** stay apart. A run can be finished while its child is still
  active, a tool can have returned while work is pending, and a cancel can
  be requested while the work continues. The panel shows every state on its
  own line and marks the divergence instead of collapsing it into one
  verdict.

## Actions

`x` cancels the selected work, and the action belongs to the source that owns
the evidence:

| Work | Action | Operation |
|---|---|---|
| occurrence of the agenda, and the child it opened | cancel the agenda run and its child | `POST /experimental/positronic/schedule/:name/runs/:runID/cancel` |
| delegation the session opened itself | cancel the delegation | `POST /experimental/positronic/session/:sessionID/delegation/:delegationID/cancel` |
| shell job the session owns | stop the shell job | `POST /experimental/positronic/session/:sessionID/process/:jobID/cancel` |

A work with no owner of its own, such as a pending input of a human, has no
action and the panel says so.

The answer of the operation is not the outcome. The panel rereads the sources
after the action and reports the state of the **original identity**: the run,
the delegation or the job. A cancel that the owner did not honour is reported
as requested, never as done. When the answer is lost, the panel still shows
the confirmed state and names the failure, so the operator never reads a lost
answer as a cancellation.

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

- `browse`: `1` work, `2` goal, `↑`/`↓` (or `k`/`j`) move the selection,
  `tab` switches list and detail, `↵` opens the destination of the selected
  work, `x` cancels the selected work, `w` opens the Schedule Workshop,
  `g` opens the Goal Workshop, `r`/`f5` refresh, `?` help, `q`/`esc` close;
- `help`: `?`, `q`, `esc` close the help, not the route.

`↵` opens the child session when the selected work has one. The child
belongs to the same Location as the session the panel reads, so the
navigation stays inside the scope the panel was authorized for. Everything
else opens the workshop that owns the evidence.

The Workshop shortcuts exist because the server exposes the run history by
schedule name only. Until a query scoped to the session exists, the panel
points at the Workshop that owns the full history.
