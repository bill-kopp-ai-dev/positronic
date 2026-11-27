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
import { scopeDetail, sourceState } from "./presentation"
import type { ActivityEntry, ActivityScope, ActivitySource, ActivitySourceID, Mode } from "./types"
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
 * agenda runs bound to the session and the session goal — and shows them
 * under one scope. Every read is bounded and pinned to the session, and a
 * failed refresh keeps the previous entries as a stale view.
 */
export function ActivityPanelLayout(props: { api: TuiPluginApi }) {
  const dimensions = useTerminalDimensions()
  const scope = createMemo(() => scopeOf(props.api))

  const [source, setSource] = createSignal<ActivitySourceID>("agenda")
  const [mode, setMode] = createSignal<Mode>("browse")
  const [focus, setFocus] = createSignal<"list" | "detail">("list")
  const [index, setIndex] = createSignal(0)
  const [agenda, setAgenda] = createSignal<ActivitySource>({ entries: [], pending: true })
  const [goal, setGoal] = createSignal<ActivitySource>({ entries: [], pending: true })
  const [goalRecord, setGoalRecord] = createSignal<GoalRecord | undefined>()
  const [notice, setNotice] = createSignal("")

  const entries = createMemo<readonly ActivityEntry[]>(() =>
    source() === "agenda" ? agenda().entries : goal().entries,
  )
  const active = createMemo<ActivitySource>(() => (source() === "agenda" ? agenda() : goal()))
  const state = createMemo(() => sourceState(active()))
  const selected = createMemo(() => entries()[index()])

  // A refresh that returns fewer entries must not leave the selection past
  // the end of the list.
  createEffect(() => {
    const total = entries().length
    if (total === 0) return
    if (index() >= total) setIndex(total - 1)
  })

  const load = async (): Promise<void> => {
    const current = scope()
    if (!current) {
      setAgenda({ entries: [], pending: false, error: "Open the panel from a session." })
      setGoal({ entries: [], pending: false, error: "Open the panel from a session." })
      return
    }
    setAgenda((previous) => ({ ...previous, pending: true }))
    setGoal((previous) => ({ ...previous, pending: true }))

    try {
      const listed = await activityApi.schedules(props.api)
      const bound = schedulesForSession(listed.schedules, current.sessionID)
      const capped = bound.slice(0, MAX_SCHEDULES)
      const settled = await Promise.allSettled(
        capped.map((item) => activityApi.runs(props.api, item.schedule.name, current)),
      )
      const collected: ActivityEntry[] = []
      let failure: string | undefined
      settled.forEach((result, position) => {
        const schedule = capped[position]!
        if (result.status === "fulfilled")
          collected.push(...result.value.runs.map((run) => runEntry(schedule, run)))
        else failure = failure ?? errorMessage(result.reason)
      })
      collected.sort((left, right) => (right.at ?? 0) - (left.at ?? 0))
      setAgenda({
        entries: collected,
        pending: false,
        fetchedAt: Date.now(),
        omitted: bound.length - capped.length,
        ...(failure ? { error: failure } : {}),
      })
    } catch (cause) {
      setAgenda((previous) => ({ ...previous, pending: false, error: errorMessage(cause) }))
    }

    try {
      const response = await activityApi.goal(props.api, current)
      const record = response.goal
      setGoalRecord(record)
      setGoal({
        entries: record ? [goalEntry(record)] : [],
        pending: false,
        fetchedAt: Date.now(),
      })
    } catch (cause) {
      setGoal((previous) => ({ ...previous, pending: false, error: errorMessage(cause) }))
    }
  }

  onMount(() => {
    void load()
    const timer = setInterval(() => {
      if (mode() === "browse") void load()
    }, POLL_MS)
    onCleanup(() => clearInterval(timer))
  })

  const select = (offset: number) => {
    const total = entries().length
    if (total === 0) return
    setIndex(Math.min(Math.max(index() + offset, 0), total - 1))
  }

  const openWorkshop = (name: "positronic.schedule-workshop.open" | "positronic.goal-workshop.open") => {
    props.api.keymap.dispatchCommand(name)
  }

  const actions: ActivityBindingActions = {
    "help.toggle": () => setMode((current) => (current === "help" ? "browse" : "help")),
    "help.close": () => setMode("browse"),
    "route.close": () => navigateToReturnRoute(props.api),
    "source.agenda": () => {
      setSource("agenda")
      setIndex(0)
    },
    "source.goal": () => {
      setSource("goal")
      setIndex(0)
    },
    previous: () => select(-1),
    next: () => select(1),
    "focus.toggle": () => setFocus((current) => (current === "list" ? "detail" : "list")),
    open: () => openWorkshop(source() === "goal" ? "positronic.goal-workshop.open" : "positronic.schedule-workshop.open"),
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
        ? "1 agenda · 2 goal · ↑/↓ select · ↵ open the Goal Workshop · r refresh · ? help"
        : "1 agenda · 2 goal · ↑/↓ select · ↵ open the Schedule Workshop · w workshop · r refresh · ? help",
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
            <text>1 agenda · 2 goal · Tab list/detail · ↑/↓ select · ↵ open the workshop of the selected entry</text>
            <text>w Schedule Workshop · g Goal Workshop · r refresh · ? help · esc close</text>
            <text fg={props.api.theme.current.textMuted}>
              The panel only reads. Opening it, closing it and refreshing it never review, promote, wake or spawn.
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
                    entries={entries()}
                    selected={index()}
                    focused
                  />
                </Show>
                <Show when={focus() === "detail"}>
                  <ActivityDetail api={props.api} entry={selected()} goal={goalRecord()} />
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
                  entries={entries()}
                  selected={index()}
                  focused={focus() === "list"}
                />
              </box>
              <box flexGrow={1} minHeight={0} flexDirection="column" alignItems="center" paddingLeft={2}>
                <ActivityDetail api={props.api} entry={selected()} goal={goalRecord()} />
              </box>
            </box>
          </Show>
        </Show>
      </Frame>
    </box>
  )
}
