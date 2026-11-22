/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { TextAttributes, type RGBA } from "@opentui/core"
import { useTerminalDimensions } from "@opentui/solid"
import { createMemo, For, Show } from "solid-js"
import { Frame } from "../projects/frame"
import type { AgentStatsController } from "./controller"
import type { McpStatsController } from "./mcp-controller"
import type { ProjectStatsController } from "./projects-controller"
import {
  clipLabel,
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
  tab: 1 | 2 | 3
  selectTab: (tab: 1 | 2 | 3) => void
  mcp: McpStatsController
  projects: ProjectStatsController
}) {
  const state = props.state
  const dimensions = useTerminalDimensions()
  const snapshot = createMemo(() => state.snapshot())
  const wide = () => dimensions().width >= 90
  const headerHint = () => {
    if (props.tab === 2) {
      if (props.mcp.paused()) return "PAUSED"
      if (props.mcp.error()) return "ERROR"
      if (!props.mcp.page()) return "Connecting…"
      return "LIVE · MCP"
    }
    if (props.tab === 3) {
      if (props.projects.error()) return "ERROR"
      if (!props.projects.page()) return "Connecting…"
      return "ON DEMAND"
    }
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
            {props.tab === 2 ? props.mcp.error() ?? (props.mcp.paused() ? "Automatic sampling paused" : props.mcp.busy() ? "Reading visible MCP page" : "MCP inventory ready") : props.tab === 3 ? props.projects.error() ?? (props.projects.busy() ? "Reading project inventory" : "Projects are measured on demand") : state.error() ?? (state.paused() ? "Automatic sampling paused" : "Automatic sampling running")}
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
                ? "1–3 Tabs · Enter Measure · r Refresh · ? Help · Esc Back"
                : "1–3 Tabs · ↑↓ Select · Enter Measure · n/p Page · r Refresh · ? Help · Esc Back"}
          </text>
        </box>
      }
    >
      <AgentTabs api={props.api} compact={!wide()} tab={props.tab} selectTab={props.selectTab} />
      <Show when={!props.helpOpen}>
        {props.tab === 1
          ? <AgentPanel api={props.api} state={state} compact={!wide()} />
          : props.tab === 2
            ? <McpPanel api={props.api} state={props.mcp} compact={!wide()} width={wide() ? Math.floor(dimensions().width * 0.48) : dimensions().width - 4} />
            : <ProjectsPanel api={props.api} state={props.projects} compact={!wide()} width={wide() ? Math.floor(dimensions().width * 0.48) : dimensions().width - 4} />}
      </Show>
      <Show when={props.helpOpen}>
        <AgentHelp api={props.api} />
      </Show>
    </Frame>
  )
}

function AgentTabs(props: { api: TuiPluginApi; compact: boolean; tab: 1 | 2 | 3; selectTab: (tab: 1 | 2 | 3) => void }) {
  return (
    <box flexDirection="row" flexShrink={0} gap={1} paddingY={props.compact ? 0 : 1} data-testid="agent-stats-tabs">
      <box flexShrink={0} paddingX={1} backgroundColor={props.api.theme.current.backgroundElement}>
        <text attributes={props.tab === 1 ? TextAttributes.BOLD : undefined} fg={props.tab === 1 ? props.api.theme.current.primary : props.api.theme.current.text} onMouseDown={() => props.selectTab(1)}>
          {`${props.tab === 1 ? "▸" : " "}1 Agent`}
        </text>
      </box>
      <box flexShrink={0} paddingX={1} backgroundColor={props.api.theme.current.backgroundElement}>
        <text attributes={props.tab === 2 ? TextAttributes.BOLD : undefined} fg={props.tab === 2 ? props.api.theme.current.primary : props.api.theme.current.text} onMouseDown={() => props.selectTab(2)}>
          {`${props.tab === 2 ? "▸" : " "}2 MCP`}
        </text>
      </box>
      <box flexShrink={0} paddingX={1} backgroundColor={props.api.theme.current.backgroundElement}>
        <text attributes={props.tab === 3 ? TextAttributes.BOLD : undefined} fg={props.tab === 3 ? props.api.theme.current.primary : props.api.theme.current.text} onMouseDown={() => props.selectTab(3)}>
          {`${props.tab === 3 ? "▸" : " "}3 Projects`}
        </text>
      </box>
    </box>
  )
}

function fitLabel(label: string, suffix: string, width: number) {
  const marker = 2
  return clipLabel(label, Math.max(4, width - marker - Bun.stringWidth(suffix)))
}

function ProjectsPanel(props: { api: TuiPluginApi; state: ProjectStatsController; compact: boolean; width: number }) {
  const page = () => props.state.page()
  const result = () => props.state.measurement()
  const detail = () => props.compact && props.state.detailOpen()
  const item = () => props.state.selectedItem()
  const formatted = () => {
    const bytes = result()?.logicalBytes
    if (bytes === undefined) return "—"
    const units = ["B", "KiB", "MiB", "GiB", "TiB"]
    let value = bytes
    let unit = 0
    while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++ }
    return `${value.toFixed(unit === 0 ? 0 : 2)} ${units[unit]}`
  }
  return (
    <box flexDirection={props.compact && !detail() ? "column" : "row"} flexGrow={1} minHeight={0} gap={1} data-testid="agent-stats-projects">
      <box flexDirection="column" width={props.compact && !detail() ? "100%" : "48%"} flexShrink={0}>
        <text fg={props.api.theme.current.textMuted}>{page() ? `${page()!.total} registered projects` : "Registered projects"}</text>
        <Show when={props.state.error()}><text fg={props.api.theme.current.warning}>{props.state.error()}</text></Show>
        <Show when={!page() && !props.state.error()}><text fg={props.api.theme.current.text}>Loading project list…</text></Show>
        <Show when={page() && page()!.items.length === 0}><text fg={props.api.theme.current.text}>No registered projects</text></Show>
        <For each={page()?.items ?? []}>{(project) => {
          const session = page()?.effectiveProjectKey === project.projectKey ? " · Session" : ""
          const label = fitLabel(project.label, session, props.width)
          return (
          <text fg={props.state.selected() === project.projectKey ? props.api.theme.current.primary : props.api.theme.current.text} attributes={props.state.selected() === project.projectKey ? TextAttributes.BOLD : undefined} onMouseDown={() => props.state.select(project.projectKey)} onMouseUp={() => { if (props.compact) props.state.toggleDetail() }}>
            {`${props.state.selected() === project.projectKey ? "▸" : " "} ${label}${session}`}
          </text>
          )
        }}</For>
        <Show when={page() && page()!.total > page()!.limit}><text fg={props.api.theme.current.textMuted}>{`Page ${Math.floor(page()!.offset / page()!.limit) + 1} · ${page()!.offset + 1}–${Math.min(page()!.offset + page()!.limit, page()!.total)} of ${page()!.total}`}</text></Show>
      </box>
      <Show when={Boolean(item()) && (!props.compact || detail())} fallback={null}>
        <box flexDirection="column" flexGrow={1}>
          <text fg={props.api.theme.current.primary} attributes={TextAttributes.BOLD}>{item()!.label}</text>
          <Show when={!result()}><text fg={props.api.theme.current.text}>{props.compact ? "Enter opens details and measures" : "Not measured · Enter to measure"}</text></Show>
          <Show when={result()}>{(measurement) => (
            <>
              <text fg={props.api.theme.current.text}>{measurement().status === "busy" ? "Busy · another measurement is running" : `${measurement().coverage === "complete" ? "Complete" : measurement().coverage === "partial" ? "Partial" : "Unavailable"} · Logical size ${formatted()}`}</text>
              <Show when={measurement().status === "measured"}><text fg={props.api.theme.current.text}>{`${measurement().files} files · ${measurement().directories} directories · ${measurement().entriesVisited} entries · ${Math.round(measurement().durationMs ?? 0)} ms`}</text></Show>
              <Show when={measurement().reason}><text fg={props.api.theme.current.warning}>{`Coverage: ${measurement().reason}`}</text></Show>
              <Show when={measurement().observedAt}><text fg={props.api.theme.current.textMuted}>{`Measured ${formatAge(Math.max(0, Date.now() - Date.parse(measurement().observedAt!)))}`}</text></Show>
            </>
          )}</Show>
          <text fg={props.api.theme.current.textMuted} wrapMode="word">Logical size sums regular file st_size values. Exclusions apply; partial results cover only visited entries.</text>
        </box>
      </Show>
    </box>
  )
}

function McpPanel(props: { api: TuiPluginApi; state: McpStatsController; compact: boolean; width: number }) {
  const page = () => props.state.page()
  const selected = () => props.state.row()
  const age = (observedAt?: string) => {
    if (!observedAt) return "never"
    const seconds = Math.max(0, Math.round((Date.now() - Date.parse(observedAt)) / 1000))
    return seconds < 60 ? `${seconds}s ago` : `${Math.floor(seconds / 60)}m ago`
  }
  const memoryReason = (reason?: string) => ({
    "not-observed": "No running owned container was observed",
    "identity-mismatch": "Container ownership changed during the read",
    "engine-unavailable": "The selected Engine could not be reached",
    "container-unavailable": "The owned container could not be inspected",
    "container-not-running": "The owned container is not running",
    "cgroup-unavailable": "Container cgroup v2 is not visible to the authority",
    "cgroup-unreadable": "Container cgroup memory is unavailable",
    "engine-memory-unavailable": "The selected Engine did not return raw memory usage",
    fixture: "Measurement unavailable in this fixture",
  }[reason ?? ""] ?? "No attributable memory sample")
  return (
    <box flexDirection={props.compact ? "column" : "row"} flexGrow={1} minHeight={0} gap={1} data-testid="agent-stats-mcp">
      <box flexDirection="column" width={props.compact ? "100%" : "48%"} flexShrink={0}>
        <text fg={props.api.theme.current.textMuted}>{page() ? `${page()!.location} · ${page()!.total} instances` : "Visible instances"}</text>
        <Show when={page()?.reason === "registry-unavailable"}><text fg={props.api.theme.current.warning}>MCP registry unavailable</text></Show>
        <Show when={!page() && !props.state.error()}><text fg={props.api.theme.current.text}>Loading visible instances…</text></Show>
        <Show when={page() && page()!.rows.length === 0}><text fg={props.api.theme.current.text}>No visible MCP instances</text></Show>
        <For each={page()?.rows ?? []}>{(row) => {
          const suffix = ` · ${row.scope === "global" ? "Global" : "Local"} · ${row.state === "connected" ? "Connected" : row.state === "degraded" ? "Degraded" : "Not observed"} · ${row.memory?.status === "available" ? formatBytes(row.memory.bytes) : "—"}`
          return (
          <text fg={props.state.selected() === row.key ? props.api.theme.current.primary : props.api.theme.current.text} attributes={props.state.selected() === row.key ? TextAttributes.BOLD : undefined} onMouseDown={() => props.state.select(row.key)}>
            {`${props.state.selected() === row.key ? "▸" : " "} ${fitLabel(row.label, suffix, props.width)}${suffix}`}
          </text>
          )
        }}</For>
        <Show when={page() && page()!.total > page()!.limit}><text fg={props.api.theme.current.textMuted}>{`Page ${Math.floor(page()!.offset / page()!.limit) + 1} · ${page()!.offset + 1}–${Math.min(page()!.offset + page()!.limit, page()!.total)} of ${page()!.total}`}</text></Show>
      </box>
      <Show when={selected()}>{(row) => (
        <box flexDirection="column" flexGrow={1}>
          <text fg={props.api.theme.current.primary} attributes={TextAttributes.BOLD}>{row().label}</text>
          <text fg={props.api.theme.current.text}>{`${row().state === "connected" ? "Connected" : row().state === "degraded" ? "Degraded" : "Not observed"} · ${row().scope === "global" ? "Global" : "Local"} · ${row().location}`}</text>
          <Show when={row().reason}><text fg={props.api.theme.current.warning}>{`Status: ${row().reason}`}</text></Show>
          <Show when={row().memory?.status === "available"} fallback={<text fg={props.api.theme.current.text}>{`Memory unavailable · ${memoryReason(row().memory?.reason)}`}</text>}>
            <text fg={props.api.theme.current.text}>{`Memory: ${formatBytes(row().memory?.bytes)} · ${row().memory?.source === "container-cgroup-v2" ? "Container cgroup v2" : "Docker Engine API raw usage"}`}</text>
          </Show>
          <Show when={row().memory}><text fg={props.api.theme.current.textMuted}>{`Memory sample ${age(row().memory?.observedAt)}`}</text></Show>
          <text fg={props.api.theme.current.textMuted} wrapMode="word">Remote, stdio-only, stopped, or unowned instances have no isolated container cgroup measurement.</text>
        </box>
      )}</Show>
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
            <Show when={state.error() && !state.terminal()}>
              <text fg={props.api.theme.current.warning}>The panel keeps retrying on its own cadence.</text>
            </Show>
            <Show when={state.terminal()}>
              <text fg={props.api.theme.current.warning}>Automatic sampling stopped for this server.</text>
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
      "Measured",
      "Bytes use B, MiB or GiB. Kernel peak may predate the panel. Observed max is the graph's lower bound. TUI RSS is separate. MCP memory is not summed in. Logical size prunes .git, node_modules, caches, sensitive paths and internal branches. Partial covers the visited subset. A dash means absent. A missing endpoint stops sampling.",
    ],
    [
      "Keys",
      "1–3 tabs. Arrows select. Space pauses. r refreshes. Enter measures. Esc closes help, then returns.",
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
