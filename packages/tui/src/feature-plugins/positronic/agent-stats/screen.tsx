/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { TextAttributes, type RGBA } from "@opentui/core"
import { useTerminalDimensions } from "@opentui/solid"
import { createMemo, For, Show } from "solid-js"
import { Frame } from "../projects/frame"
import type { AgentStatsController } from "./controller"
import {
  formatAge,
  formatBytes,
  formatPercent,
  REASON_LABELS,
  SCOPE_LABELS,
  SOURCE_LABELS,
  sparkline,
} from "./presentation"

const SPARK_COLUMNS = 32

export function AgentStatsScreen(props: {
  api: TuiPluginApi
  state: AgentStatsController
  help: () => void
  helpOpen: boolean
}) {
  const state = props.state
  const dimensions = useTerminalDimensions()
  const snapshot = createMemo(() => state.snapshot())
  const wide = () => dimensions().width >= 90
  const headerHint = () => {
    if (state.paused()) return "PAUSED"
    if (state.error()) return "ERROR"
    if (!snapshot()) return "Connecting…"
    return `LIVE · sample ${formatAge(state.age())}`
  }
  return (
    <Frame
      api={props.api}
      title="Agent Stats"
      compact
      headerHint={headerHint()}
      footer={
        <box flexDirection="column" width="100%">
          <box flexDirection="row" justifyContent="space-between" width="100%">
            <text fg={state.error() ? props.api.theme.current.warning : props.api.theme.current.text}>
              {state.error() ?? (state.paused() ? "Automatic sampling paused" : "Automatic sampling running")}
            </text>
            <text fg={props.api.theme.current.text}>
              {snapshot()
                ? `${SCOPE_LABELS[snapshot()!.scope]} · ${SOURCE_LABELS[snapshot()!.source]}`
                : "No sample yet"}
            </text>
          </box>
          <text fg={props.api.theme.current.text} wrapMode="word">
            {props.helpOpen
              ? "?/q/Esc Close help"
              : wide()
                ? "1 Agent · Space Pause · r Refresh · ? Help · Esc Back"
                : "Space Pause · r Refresh · ? Help · Esc Back"}
          </text>
        </box>
      }
    >
      <AgentTabs api={props.api} compact={!wide()} />
      <Show when={!props.helpOpen}>
        <AgentPanel api={props.api} state={state} compact={!wide()} />
      </Show>
      <Show when={props.helpOpen}>
        <AgentHelp api={props.api} />
      </Show>
    </Frame>
  )
}

function AgentTabs(props: { api: TuiPluginApi; compact: boolean }) {
  return (
    <box flexDirection="row" flexShrink={0} gap={1} paddingY={props.compact ? 0 : 1} data-testid="agent-stats-tabs">
      <box flexShrink={0} paddingX={1} backgroundColor={props.api.theme.current.backgroundElement}>
        <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>
          {"▸1 Agent"}
        </text>
      </box>
    </box>
  )
}

function AgentPanel(props: { api: TuiPluginApi; state: AgentStatsController; compact: boolean }) {
  const state = props.state
  const snapshot = createMemo(() => state.snapshot())
  const spark = createMemo(() => sparkline(state.series(), SPARK_COLUMNS))
  const delta = () => state.eventDelta()
  return (
    <box flexDirection="column" flexGrow={1} minHeight={0} data-testid="agent-stats-panel">
      <Show
        when={snapshot()}
        fallback={
          <box flexDirection="column">
            <text fg={props.api.theme.current.text}>{state.error() ?? "Reading the first sample…"}</text>
            <Show when={state.error()}>
              <text fg={props.api.theme.current.warning}>The panel keeps retrying on its own cadence.</text>
            </Show>
          </box>
        }
      >
        {(value) => (
          <>
            <box flexDirection="row" justifyContent="space-between" flexShrink={0}>
              <box flexDirection="row" gap={1}>
                <text fg={props.api.theme.current.primary} attributes={TextAttributes.BOLD}>
                  {formatBytes(value().metrics.current)}
                </text>
                <text fg={props.api.theme.current.text}>Memory now</text>
                <Show when={state.stale()}>
                  <text fg={props.api.theme.current.warning}>stale</text>
                </Show>
              </box>
              <text fg={props.api.theme.current.textMuted}>
                {props.compact
                  ? SOURCE_LABELS[value().source]
                  : `scope: ${SCOPE_LABELS[value().scope]} · ${SOURCE_LABELS[value().source]}`}
              </text>
            </box>
            <box flexDirection="row" justifyContent="space-between" flexShrink={0} marginTop={props.compact ? 0 : 1}>
              <box flexDirection="row" gap={1}>
                <text fg={props.api.theme.current.text}>{spark()}</text>
                <Show when={!props.compact}>
                  <text fg={props.api.theme.current.textMuted}>Since open</text>
                </Show>
              </box>
              <box flexDirection="column" alignItems="flex-end">
                <text fg={props.api.theme.current.text}>{`kernel peak  ${formatBytes(value().metrics.peak)}`}</text>
                <text fg={props.api.theme.current.text}>{`observed max ${formatBytes(state.observedMax())}`}</text>
              </box>
            </box>
            <box flexDirection="row" flexGrow={1} minHeight={0} marginTop={props.compact ? 0 : 1}>
              <box
                flexDirection="column"
                flexShrink={0}
                width={props.compact ? "48%" : "40%"}
                paddingRight={2}
                data-testid="agent-stats-composition"
              >
                <text fg={props.api.theme.current.textMuted} attributes={TextAttributes.BOLD}>
                  COMPOSITION
                </text>
                <CompositionRow label="anon" value={value().metrics.anon} color={props.api.theme.current.text} />
                <CompositionRow label="file" value={value().metrics.file} color={props.api.theme.current.text} />
                <CompositionRow label="kernel" value={value().metrics.kernel} color={props.api.theme.current.text} />
                <CompositionRow label="swap" value={value().metrics.swapCurrent} color={props.api.theme.current.text} />
              </box>
              <box
                flexDirection="column"
                flexShrink={0}
                width={props.compact ? "52%" : "60%"}
                data-testid="agent-stats-pressure"
              >
                <text fg={props.api.theme.current.textMuted} attributes={TextAttributes.BOLD}>
                  PRESSURE &amp; EVENTS
                </text>
                <text fg={props.api.theme.current.text}>
                  {`PSI some ${formatPercent(value().pressure.someAvg10)} · full ${formatPercent(value().pressure.fullAvg10)}`}
                </text>
                <For each={["high", "max", "oom", "oomKill"] as const}>
                  {(counter) => (
                    <text fg={props.api.theme.current.text}>
                      {`${counter === "oomKill" ? "OOM kills" : counter} +${delta()[counter] ?? 0} since open`}
                    </text>
                  )}
                </For>
              </box>
            </box>
            <box flexDirection="column" flexShrink={0}>
              <Show when={!props.compact}>
                <text fg={props.api.theme.current.textMuted} wrapMode="word">
                  {value().boundary}
                </text>
              </Show>
              <text fg={props.api.theme.current.text} wrapMode="word">
                {`TUI local ${formatBytes(state.tuiRss())} · measured on this client, not part of the group above`}
              </text>
              <Show when={value().reason}>
                {(reason) => (
                  <text fg={props.api.theme.current.warning} wrapMode="word">
                    {`Degraded: ${REASON_LABELS[reason()] ?? reason()}`}
                  </text>
                )}
              </Show>
            </box>
          </>
        )}
      </Show>
    </box>
  )
}

function CompositionRow(props: { label: string; value: number | undefined; color: RGBA }) {
  return <text fg={props.color}>{`${props.label}  ${formatBytes(props.value)}`}</text>
}

function AgentHelp(props: { api: TuiPluginApi }) {
  const sections = [
    [
      "What is measured",
      "The authority reads the Linux cgroup v2 group that holds its own processes. The scope line names the perimeter: Agent service for a verified service or scope group, Agent container for a container cgroup, Server process when no group is attributable to the agent.\nKernel peak is the counter read from the cgroup and may predate this panel. Observed max is the largest sample retained in the graph, so it is a lower bound of the real peak.\nThe TUI line is the resident memory of this local client. It is never added to the group above.",
    ],
    [
      "Missing values",
      "A metric that could not be read stays absent and is shown as a dash. Zero is a measured value and is shown as zero.\nThe graph starts when the panel opens. A pause or a failed sample leaves a visible gap; no point is interpolated.",
    ],
    [
      "Keys",
      "1 shows the Agent tab. Space pauses and resumes the automatic sampling. r reads a new sample now. ? opens this help. q or Esc returns to the previous screen.",
    ],
  ]
  return (
    <box flexDirection="column" width="100%" maxWidth={96}>
      <text fg={props.api.theme.current.primary} attributes={TextAttributes.BOLD}>
        Help · Agent Stats
      </text>
      <For each={sections}>
        {(section) => (
          <box flexDirection="column" marginTop={1} flexShrink={0}>
            <text fg={props.api.theme.current.primary} attributes={TextAttributes.BOLD}>
              {section[0]}
            </text>
            <text fg={props.api.theme.current.text} wrapMode="word">
              {section[1]}
            </text>
          </box>
        )}
      </For>
    </box>
  )
}
