/** @jsxImportSource @opentui/solid */
import { useTerminalDimensions } from "@opentui/solid"
import { createSignal, Match, onMount, Show, Switch } from "solid-js"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { Frame, navigateToReturnRoute } from "../projects/frame"
import { GoalBrowse } from "./browse"
import { ConfirmGoal } from "./confirm"
import { GoalDetail } from "./detail"
import { GoalTabs } from "./tabs"
import { Loading, ErrorView, errorMessage } from "./loading"
import { evaluate, type GoalConfirmationIntent } from "./actions"
import type {
  DetailTab,
  GoalClearResponse,
  GoalMutationResponse,
  GoalPauseRequest,
  GoalReadResponse,
  GoalRecord,
  Mode,
  Pane,
} from "./types"

type AsyncState<T> = { pending: boolean; error?: unknown; value?: T }

export class RequestError extends Error {
  readonly status: number
  constructor(status: number, statusText: string, message: string) {
    super(message)
    this.name = "RequestError"
    this.status = status
    this.message = message || `${status} ${statusText}`
  }
}

async function safeBody(response: Response): Promise<string> {
  try {
    return await response.text()
  } catch {
    return ""
  }
}

async function request<T>(api: TuiPluginApi, path: string, init?: RequestInit): Promise<T> {
  const response = await api.request(path, init)
  if (!response.ok) {
    throw new RequestError(response.status, response.statusText, await safeBody(response))
  }
  return (await response.json()) as T
}

function sessionID(api: TuiPluginApi): string | undefined {
  const value: Record<string, unknown> | undefined =
    "params" in api.route.current ? api.route.current.params : undefined
  return typeof value?.sessionID === "string" ? value.sessionID : undefined
}

export function goalsLayoutForWidth(width: number): "compact" | "split" {
  return width < 80 ? "compact" : "split"
}

export function goalsNavigationWidth(width: number): number {
  return width < 100 ? 34 : 42
}

/**
 * Goal Workshop entry point. Loads the single goal bound to the route's
 * `sessionID` and renders either zero or one row in the browse pane.
 *
 * Mutations go through `dispatchOp`, which resolves to a confirm intent
 * (or a disabled reason) using the pure action table; the dispatcher
 * then issues the corresponding HTTP request through `api.request`,
 * never through `opencode goal ...`.
 */
export function GoalWorkshopLayout(props: { api: TuiPluginApi }) {
  const dimensions = useTerminalDimensions()
  const id = (): string | undefined => sessionID(props.api)

  const [state, setState] = createSignal<AsyncState<GoalReadResponse>>({ pending: true })

  const refetch = async (): Promise<void> => {
    const session = id()
    if (!session) {
      setState({ pending: false, value: { goal: undefined } })
      return
    }
    setState({ pending: true })
    try {
      const value = await request<GoalReadResponse>(
        props.api,
        `/experimental/positronic/goal/${encodeURIComponent(session)}`,
      )
      setState({ pending: false, value })
    } catch (cause) {
      setState({ pending: false, error: cause })
    }
  }

  onMount(() => {
    void refetch()
  })

  const goal = (): GoalRecord | undefined => state().value?.goal
  const error = (): unknown => state().error

  const [pane, setPane] = createSignal<Pane>("list")
  const [detailTab, setDetailTab] = createSignal<DetailTab>("status")
  const [mode, setMode] = createSignal<Mode>("browse")
  const [pauseReason, setPauseReason] = createSignal("")
  const [confirmInput, setConfirmInput] = createSignal("")
  const [mutation, setMutation] = createSignal<"idle" | "loading" | "error">("idle")
  const [mutationError, setMutationError] = createSignal<string | undefined>(undefined)
  const [pendingIntent, setPendingIntent] = createSignal<GoalConfirmationIntent | undefined>(undefined)

  const dispatchOp = (op: "pause" | "resume" | "clear"): boolean => {
    const current = goal()
    if (!current) return false
    const result = evaluate(current, op)
    if (result.kind === "disabled") {
      setMutationError(result.reason)
      setMutation("error")
      return false
    }
    setPendingIntent(result.intent)
    setConfirmInput("")
    setMode(op === "pause" ? "confirm-pause" : op === "resume" ? "confirm-resume" : "confirm-clear")
    return true
  }

  const submitMutation = async (): Promise<void> => {
    const session = id()
    const intent = pendingIntent()
    if (!session || !intent) return
    setMutation("loading")
    setMutationError(undefined)
    try {
      if (intent.kind === "pause") {
        const body: GoalPauseRequest = pauseReason().trim()
          ? { reason: pauseReason().trim() }
          : {}
        await request<GoalMutationResponse>(
          props.api,
          `/experimental/positronic/goal/${encodeURIComponent(session)}/pause`,
          { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
        )
      } else if (intent.kind === "resume") {
        await request<GoalMutationResponse>(
          props.api,
          `/experimental/positronic/goal/${encodeURIComponent(session)}/resume`,
          { method: "POST" },
        )
      } else {
        await request<GoalClearResponse>(
          props.api,
          `/experimental/positronic/goal/${encodeURIComponent(session)}`,
          { method: "DELETE" },
        )
      }
      setPendingIntent(undefined)
      setPauseReason("")
      setConfirmInput("")
      setMode("browse")
      setMutation("idle")
      await refetch()
    } catch (cause) {
      setMutation("error")
      setMutationError(errorMessage(cause))
    }
  }

  const layout = (): "compact" | "split" => goalsLayoutForWidth(dimensions().width)
  const navigationWidth = (): number => goalsNavigationWidth(dimensions().width)
  const keymapHint = (): string =>
    mode() === "help"
      ? "?/q/esc close help"
      : mode() === "browse"
        ? "↵ inspect · p pause · r resume · c clear · ? help"
        : "↵ confirm · esc cancel"

  const closeRoute = (): void => navigateToReturnRoute(props.api)

  // Surface dispatcher actions through a stable imperative surface so
  // the surrounding keymap (registered by `routes.tsx`) can drive the
  // layout without needing `onKey` handlers on internal boxes.
  ;(props.api as unknown as { __positronic_goal_workshop_dispatch__?: unknown }).__positronic_goal_workshop_dispatch__ =
    {
      close: closeRoute,
      help: () => setMode((m) => (m === "help" ? "browse" : "help")),
      inspect: () => setPane((p) => (p === "detail" ? "list" : "detail")),
      tab: (next: DetailTab) => {
        setDetailTab(next)
        setPane("detail")
      },
      op: dispatchOp,
      confirm: () => void submitMutation(),
      cancel: () => {
        setPendingIntent(undefined)
        setPauseReason("")
        setConfirmInput("")
        setMode("browse")
      },
      setPauseReason,
      setConfirmInput,
      phrase: () => `clear goal ${goal()?.sessionID ?? ""}`,
      ready: () => mode() === "confirm-clear" && confirmInput() === `clear goal ${goal()?.sessionID ?? ""}`,
    }

  return (
    <box style={{ flexGrow: 1, height: "100%" }}>
      <Frame
        api={props.api}
        title="Goal Workshop"
        hint={keymapHint()}
        status={mutation() === "error" ? mutationError() ?? "error" : ""}
        keymap={`${layout()} · ${goal() ? "1 goal" : "0 goals"}`}
        headerHint="? help · esc close"
      >
        <Show
          when={id()}
          fallback={<text fg={props.api.theme.current.textMuted}>Open from a session context.</text>}
        >
          <Show when={!state().pending} fallback={<Loading api={props.api} label="goal" />}>
            <Show
              when={!error()}
              fallback={<ErrorView api={props.api} label="goal" error={error()} retry={() => void refetch()} />}
            >
              <Switch>
                <Match when={mode() === "help"}>
                  <HelpView api={props.api} />
                </Match>
                <Match when={mode().startsWith("confirm-") && pendingIntent()}>
                  {(intent) => (
                    <ConfirmGoal
                      api={props.api}
                      intent={intent()}
                      reasonInput={pauseReason()}
                      onReasonChange={setPauseReason}
                      confirmInput={confirmInput()}
                      onConfirmInputChange={setConfirmInput}
                      status={mutation()}
                      errorMessage={mutationError()}
                    />
                  )}
                </Match>
                <Match when={mode() === "browse"}>
                  <Show
                    when={layout() === "split"}
                    fallback={
                      <box flexDirection="column" width="100%" height="100%">
                        <GoalBrowse api={props.api} goal={goal()} focused={pane() === "list"} />
                        <Show when={goal() && pane() === "detail" ? goal() : undefined}>
                          {(g) => (
                            <box flexDirection="column" paddingTop={1}>
                              <GoalTabs api={props.api} active={detailTab()} onSelect={setDetailTab} />
                              <GoalDetail api={props.api} goal={g()} tab={detailTab()} />
                            </box>
                          )}
                        </Show>
                      </box>
                    }
                  >
                    <box flexDirection="row" width="100%" height="100%">
                      <box width={navigationWidth()} flexDirection="column">
                        <GoalBrowse api={props.api} goal={goal()} focused={pane() === "list"} />
                      </box>
                      <box flexGrow={1} minHeight={0} flexDirection="column" paddingLeft={2}>
                        <Show when={goal()}>
                          {(g) => (
                            <>
                              <GoalTabs api={props.api} active={detailTab()} onSelect={setDetailTab} />
                              <GoalDetail api={props.api} goal={g()} tab={detailTab()} />
                            </>
                          )}
                        </Show>
                      </box>
                    </box>
                  </Show>
                </Match>
              </Switch>
            </Show>
          </Show>
        </Show>
      </Frame>
    </box>
  )
}

function HelpView(props: { api: TuiPluginApi }) {
  return (
    <box data-testid="goals-help" flexDirection="column" paddingLeft={1}>
      <text attributes={3 /* TextAttributes.BOLD */} fg={props.api.theme.current.primary}>
        Goal Workshop — keys
      </text>
      <text>↵ inspect the goal · p pause · r resume · c clear</text>
      <text>1..4 jump to a detail tab · tab switch pane focus</text>
      <text>? toggle help · q/esc close</text>
      <text fg={props.api.theme.current.textMuted}>
        In a confirmation: ↵ confirm · esc cancel · q is not bound to confirm.
      </text>
    </box>
  )
}
