/** @jsxImportSource @opentui/solid */
import { useTerminalDimensions } from "@opentui/solid"
import { createEffect, createMemo, createSignal, Match, onCleanup, onMount, Show, Switch } from "solid-js"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { Frame, navigateToReturnRoute } from "../projects/frame"
import { Card } from "../projects/chrome"
import { ActivityBrowse } from "./browse"
import { ActivityDetail } from "./detail"
import { activityApi, goalEntry, MAX_SCHEDULES, runEntry, schedulesForSession } from "./api"
import { SOURCES, useActivityBindings, type ActivityBindingActions } from "./bindings"
import { scopeDetail, scopeKey, sourceState, workRow } from "./presentation"
import { actionFor, confirmedOutcome, goalWork, omittedByBound, workItems } from "./work"
import { loadOpenSession } from "../../../util/session-reference"
import type {
  ActivityAction,
  ActivityEntry,
  ActivityRow,
  ActivityScope,
  ActivitySource,
  ActivitySourceID,
  Mode,
  SessionActivity,
  WorkItem,
} from "./types"
import type { GoalRecord } from "../goals/types"

/** How often the panel rereads its sources while it is open. */
const POLL_MS = 10_000

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

function scopeOf(api: TuiPluginApi): ActivityScope | undefined {
  const value: Record<string, unknown> | undefined =
    "params" in api.route.current ? api.route.current.params : undefined
  const sessionID = typeof value?.sessionID === "string" ? value.sessionID : undefined
  if (!sessionID) return undefined
  const directory = api.state.session.get(sessionID)?.directory
  return { kind: "session", sessionID, ...(directory ? { directory } : {}) }
}

export function activityLayoutForWidth(width: number): "compact" | "split" {
  return width < 80 ? "compact" : "split"
}

export function activityNavigationWidth(width: number): number {
  return width < 100 ? 30 : 36
}

/**
 * Activity panel. It reads the sources that already have a consumer — the
 * agenda runs bound to the session and the session goal — and the evidence
 * the session itself owns: the inputs it owes, the delegations it opened and
 * the shell jobs it owns.
 *
 * The work of a session is one list. An occurrence, the input it admitted
 * and the child it opened are facets of the same row, correlated by the
 * origin identifiers, so the operator never counts one job three times. Each
 * facet keeps its own state, because a finished run with a live child is a
 * real state and not a contradiction.
 *
 * Every read is bounded and pinned to the session, and a failed refresh keeps
 * the previous entries as a stale view.
 */
export function ActivityPanelLayout(props: { api: TuiPluginApi }) {
  const dimensions = useTerminalDimensions()
  const scope = createMemo(() => scopeOf(props.api))

  const [source, setSource] = createSignal<ActivitySourceID>("work")
  const [mode, setMode] = createSignal<Mode>("browse")
  const [focus, setFocus] = createSignal<"list" | "detail">("list")
  const [index, setIndex] = createSignal(0)
  const [agenda, setAgenda] = createSignal<ActivitySource>({ entries: [], pending: true })
  const [session, setSession] = createSignal<ActivitySource>({ entries: [], pending: true })
  const [goal, setGoal] = createSignal<ActivitySource>({ entries: [], pending: true })
  const [activity, setActivity] = createSignal<SessionActivity | undefined>()
  const [goalRecord, setGoalRecord] = createSignal<GoalRecord | undefined>()
  const [notice, setNotice] = createSignal("")
  /** The scope the entries on screen belong to. */
  const [loaded, setLoaded] = createSignal("")
  /** The number of the read in flight. An answer of an older read is late. */
  const [read, setRead] = createSignal(0)

  const work = createMemo<readonly WorkItem[]>(() =>
    workItems({ occurrences: agenda().entries, activity: activity() }),
  )

  /**
   * The work source is the union of two reads. One failing read leaves the
   * other visible, and the panel says the view is stale.
   */
  const workSource = createMemo<ActivitySource<WorkItem>>(() => {
    const occurrences = agenda()
    const evidence = session()
    const error = evidence.error ?? occurrences.error
    const fetchedAt = [occurrences.fetchedAt, evidence.fetchedAt].filter((value) => value !== undefined)
    return {
      entries: work(),
      pending: occurrences.pending || evidence.pending,
      ...(error ? { error } : {}),
      ...(fetchedAt.length > 0 ? { fetchedAt: Math.min(...fetchedAt) } : {}),
      omitted: (occurrences.omitted ?? 0) + (evidence.omitted ?? 0),
    }
  })

  const goalItems = createMemo<readonly WorkItem[]>(() => {
    const record = goalRecord()
    return record ? [goalWork(record)] : []
  })

  const items = createMemo<readonly WorkItem[]>(() => (source() === "goal" ? goalItems() : work()))
  const active = createMemo<ActivitySource<WorkItem>>(() =>
    source() === "goal"
      ? { entries: goalItems(), pending: goal().pending, ...(goal().error ? { error: goal().error } : {}) }
      : workSource(),
  )
  const state = createMemo(() => sourceState(active()))
  const rows = createMemo<readonly ActivityRow[]>(() => items().map(workRow))
  const selected = createMemo(() => items()[index()])

  // A refresh that returns fewer entries must not leave the selection past
  // the end of the list.
  createEffect(() => {
    const total = items().length
    if (total === 0) return
    if (index() >= total) setIndex(total - 1)
  })

  /**
   * The read of the sources of one scope.
   *
   * A read belongs to the scope it was asked for. When the session or the
   * project changes while a read is in flight, the answer that arrives late
   * describes the old scope and is dropped instead of overwriting the new
   * one. The entries of the old scope leave the screen with it.
   */
  const load = async (): Promise<void> => {
    const current = scope()
    const key = scopeKey(current)
    const mine = read() + 1
    setRead(mine)
    const fresh = () => read() === mine
    if (key !== loaded()) {
      setLoaded(key)
      setAgenda({ entries: [], pending: true })
      setSession({ entries: [], pending: true })
      setGoal({ entries: [], pending: true })
      setActivity(undefined)
      setGoalRecord(undefined)
      setIndex(0)
    }
    if (!current) {
      const failure = "Open the panel from a session."
      setAgenda({ entries: [], pending: false, error: failure })
      setSession({ entries: [], pending: false, error: failure })
      setGoal({ entries: [], pending: false, error: failure })
      return
    }
    setAgenda((previous) => ({ ...previous, pending: true }))
    setSession((previous) => ({ ...previous, pending: true }))
    setGoal((previous) => ({ ...previous, pending: true }))

    try {
      const listed = await activityApi.schedules(props.api)
      if (!fresh()) return
      const bound = schedulesForSession(listed.schedules, current.sessionID)
      const capped = bound.slice(0, MAX_SCHEDULES)
      const settled = await Promise.allSettled(
        capped.map((item) => activityApi.runs(props.api, item.schedule.name, current)),
      )
      if (!fresh()) return
      const collected: ActivityEntry[] = []
      let failure: string | undefined
      let omitted = bound.length - capped.length
      settled.forEach((result, position) => {
        const schedule = capped[position]!
        if (result.status === "fulfilled") {
          collected.push(...result.value.runs.map((run) => runEntry(schedule, run)))
          // The server says how many occurrences the agenda has. Without that
          // number the cut of the bound stays unknown and is not claimed.
          omitted += omittedByBound(result.value.total, result.value.runs.length)
        } else failure = failure ?? errorMessage(result.reason)
      })
      collected.sort((left, right) => (right.at ?? 0) - (left.at ?? 0))
      setAgenda({
        entries: collected,
        pending: false,
        fetchedAt: Date.now(),
        omitted,
        ...(failure ? { error: failure } : {}),
      })
    } catch (cause) {
      if (!fresh()) return
      setAgenda((previous) => ({ ...previous, pending: false, error: errorMessage(cause) }))
    }

    try {
      const response = await activityApi.activity(props.api, current)
      if (!fresh()) return
      setActivity(response)
      setSession({
        entries: [],
        pending: false,
        fetchedAt: Date.now(),
        omitted:
          response.inbox.pendingTotal -
          response.inbox.pending.length +
          (response.inbox.settledTotal - response.inbox.settled.length) +
          (response.delegationsTotal - response.delegations.length) +
          (response.processesTotal - response.processes.length),
      })
    } catch (cause) {
      if (!fresh()) return
      setSession((previous) => ({ ...previous, pending: false, error: errorMessage(cause) }))
    }

    try {
      const response = await activityApi.goal(props.api, current)
      if (!fresh()) return
      const record = response.goal
      setGoalRecord(record)
      setGoal({
        entries: record ? [goalEntry(record)] : [],
        pending: false,
        fetchedAt: Date.now(),
      })
    } catch (cause) {
      if (!fresh()) return
      setGoal((previous) => ({ ...previous, pending: false, error: errorMessage(cause) }))
    }
  }

  /**
   * The scope of the panel follows the session on screen. A change of session
   * or project reads the new scope and leaves the work of the old one out.
   */
  createEffect(() => {
    if (scopeKey(scope()) === loaded()) return
    void load()
  })

  onMount(() => {
    const timer = setInterval(() => {
      if (mode() === "browse") void load()
    }, POLL_MS)
    onCleanup(() => clearInterval(timer))
  })

  const select = (offset: number) => {
    const total = items().length
    if (total === 0) return
    setIndex(Math.min(Math.max(index() + offset, 0), total - 1))
  }

  const openWorkshop = (name: "positronic.schedule-workshop.open" | "positronic.goal-workshop.open") => {
    props.api.keymap.dispatchCommand(name)
  }

  /**
   * The destination of the selected work. A work with a child opens the
   * child session, which lives in the same Location as the session the panel
   * reads. Everything else opens the workshop that owns the evidence.
   */
  const openSelected = async () => {
    const item = selected()
    if (source() === "goal") {
      openWorkshop("positronic.goal-workshop.open")
      return
    }
    if (item?.links.childSessionID) {
      const session = await loadOpenSession({
        sessionID: item.links.childSessionID,
        get: async (sessionID) => {
          const result = await props.api.client.session.get({ sessionID }, { throwOnError: true })
          return { data: result.data }
        },
      })
      if (!session) {
        setNotice("The child session is unavailable.")
        return
      }
      props.api.route.navigate("session", { sessionID: session.id })
      return
    }
    openWorkshop("positronic.schedule-workshop.open")
  }

  const sendAction = (action: ActivityAction, current: ActivityScope) => {
    if (action.kind === "agenda")
      return activityApi.cancelAgendaRun(
        props.api,
        { scheduleName: action.scheduleName, runID: action.runID },
        current,
      )
    if (action.kind === "delegation") return activityApi.cancelDelegation(props.api, action.delegationID, current)
    return activityApi.cancelProcess(props.api, action.jobID, current)
  }

  /**
   * The action of the selected work, sent to the operation of its own
   * source. The answer is not the outcome: the panel rereads the sources and
   * reports what the original identity says afterwards. A lost answer leaves
   * the same confirmed state on screen, with the failure named.
   */
  const runAction = async (): Promise<void> => {
    const current = scope()
    const item = selected()
    const action = actionFor(item)
    if (!current || !action) {
      setNotice("This work has no action of its own.")
      return
    }
    const key = scopeKey(current)
    setNotice("Asking the owner of the work to stop it...")
    let failure: string | undefined
    try {
      await sendAction(action, current)
    } catch (cause) {
      failure = errorMessage(cause)
    }
    await load()
    if (scopeKey(scope()) !== key) {
      setNotice(failure ? `The answer was lost: ${failure}. The scope changed.` : "The scope changed.")
      return
    }
    const outcome = confirmedOutcome(work(), action)
    if (!outcome) {
      setNotice(
        failure
          ? `The answer was lost: ${failure}. The work is not in the sources anymore.`
          : "The work is not in the sources anymore.",
      )
      return
    }
    setNotice(
      failure
        ? `The answer was lost: ${failure}. The ${outcome.label} is ${outcome.status}.`
        : `The ${outcome.label} is ${outcome.status}.`,
    )
  }


  const actions: ActivityBindingActions = {
    "help.toggle": () => setMode((current) => (current === "help" ? "browse" : "help")),
    "help.close": () => setMode("browse"),
    "route.close": () => navigateToReturnRoute(props.api),
    "source.work": () => {
      setSource("work")
      setIndex(0)
    },
    "source.goal": () => {
      setSource("goal")
      setIndex(0)
    },
    previous: () => select(-1),
    next: () => select(1),
    "focus.toggle": () => setFocus((current) => (current === "list" ? "detail" : "list")),
    open: () => void openSelected(),
    "action.cancel": () => {
      void runAction()
    },
    "workshop.schedule": () => openWorkshop("positronic.schedule-workshop.open"),
    "workshop.goal": () => openWorkshop("positronic.goal-workshop.open"),
    refresh: () => {
      setNotice("Reading the sources again.")
      void load()
    },
  }

  useActivityBindings(mode, actions)

  const layout = (): "compact" | "split" => activityLayoutForWidth(dimensions().width)
  const navigationWidth = (): number => activityNavigationWidth(dimensions().width)
  const keymapHint = createMemo(() =>
    mode() === "help"
      ? "?/q/esc close help"
      : source() === "goal"
        ? "1 work · 2 goal · ↑/↓ select · ↵ open the Goal Workshop · r refresh · ? help"
        : "1 work · 2 goal · ↑/↓ select · ↵ open · x cancel · w workshop · r refresh · ? help",
  )

  return (
    <box style={{ flexGrow: 1, height: "100%" }}>
      <Frame
        api={props.api}
        title="Activity Panel"
        hint={keymapHint()}
        status={notice() || scopeDetail(scope())}
        keymap={
          mode() === "help"
            ? "esc/? close help"
            : `${SOURCES.find((item) => item.id === source())?.label.toLowerCase()} · ${state()} · ${focus()} focus`
        }
        headerHint={layout() === "compact" ? "? · esc" : "? help · esc close"}
      >
        <Show when={mode() === "help"}>
          <Card api={props.api} title="Keyboard shortcuts">
            <text>1 work · 2 goal · Tab list/detail · ↑/↓ select · ↵ open the destination of the selected work</text>
            <text>x cancel the selected work · w Schedule Workshop · g Goal Workshop · r refresh · ? help · esc close</text>
            <text fg={props.api.theme.current.textMuted}>
              The panel only reads until x is pressed. Opening, closing and refreshing never review, promote, wake or spawn.
            </text>
            <text fg={props.api.theme.current.textMuted}>
              A cancel is sent to the owner of the work, and the panel rereads the sources to report the confirmed outcome.
            </text>
          </Card>
        </Show>
        <Show when={mode() === "browse"}>
          <Show
            when={layout() === "split"}
            fallback={
              <box flexDirection="column" width="100%" height="100%">
                <Show when={focus() === "list"}>
                  <ActivityBrowse
                    api={props.api}
                    scope={scope()}
                    source={active()}
                    state={state()}
                    rows={rows()}
                    selected={index()}
                    focused
                  />
                </Show>
                <Show when={focus() === "detail"}>
                  <ActivityDetail api={props.api} item={selected()} goal={goalRecord()} />
                </Show>
              </box>
            }
          >
            <box flexDirection="row" width="100%" height="100%">
              <box
                width={navigationWidth()}
                flexDirection="column"
                border={["right"]}
                borderColor={props.api.theme.current.borderSubtle ?? props.api.theme.current.textMuted}
                backgroundColor={props.api.theme.current.backgroundPanel}
              >
                <ActivityBrowse
                  api={props.api}
                  scope={scope()}
                  source={active()}
                  state={state()}
                  rows={rows()}
                  selected={index()}
                  focused={focus() === "list"}
                />
              </box>
              <box flexGrow={1} minHeight={0} flexDirection="column" alignItems="center" paddingLeft={2}>
                <ActivityDetail api={props.api} item={selected()} goal={goalRecord()} />
              </box>
            </box>
          </Show>
        </Show>
      </Frame>
    </box>
  )
}
