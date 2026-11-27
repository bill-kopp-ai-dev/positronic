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
  compositionBar,
  compositionScale,
  formatAge,
  formatBytes,
  formatCompared,
  mcpColumnLayout,
  padEndWidth,
  padStartWidth,
  pressureSummary,
  projectColumnLayout,
  projectCoverage,
  REASON_LABELS,
  SCOPE_LABELS,
  SOURCE_LABELS,
  sparkColumns,
  sparkTrack,
} from "./presentation"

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
  const footerError = () => (props.tab === 2 ? props.mcp.error() : props.tab === 3 ? props.projects.error() : state.error())
  const footerStatus = () => {
    if (props.tab === 2) {
      return props.mcp.error() ?? (props.mcp.paused() ? "Automatic sampling paused" : props.mcp.busy() ? "Reading visible MCP page" : "MCP inventory ready")
    }
    if (props.tab === 3) {
      return props.projects.error() ?? (props.projects.busy() ? "Reading project inventory" : "Projects are measured on demand")
    }
    return state.error() ?? (state.paused() ? "Automatic sampling paused" : state.terminal() ? "Automatic sampling stopped" : "Automatic sampling running")
  }
  const keyHint = () => {
    if (props.helpOpen) return "?/q/Esc Close help"
    if (props.tab === 2) return "1–3 Tabs · ↑↓ Select · n/p Page · Space Pause · r Refresh · ? Help · Esc Back"
    if (props.tab === 3) return "1–3 Tabs · ↑↓ Select · Enter Measure · n/p Page · r Refresh · ? Help · Esc Back"
    return "1–3 Tabs · Space Pause · r Refresh · ? Help · Esc Back"
  }
  return (
    <Frame
      api={props.api}
      title="Agent Stats"
      compact
      headerHint={headerHint()}
      footer={
        <box flexDirection="column" width="100%">
          <text fg={footerError() ? props.api.theme.current.warning : props.api.theme.current.text} wrapMode="word">
            {footerStatus()}
          </text>
          <text fg={props.api.theme.current.text} wrapMode="word">
            {keyHint()}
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
  const tab = (id: 1 | 2 | 3, label: string) => {
    const active = props.tab === id
    return (
      <box flexShrink={0} paddingX={active ? 1 : 0} backgroundColor={active ? props.api.theme.current.backgroundElement : undefined}>
        <text
          attributes={active ? TextAttributes.BOLD : undefined}
          fg={active ? props.api.theme.current.primary : props.api.theme.current.text}
          onMouseDown={() => props.selectTab(id)}
        >
          {active ? `▸ ${label}` : label}
        </text>
      </box>
    )
  }
  return (
    <box flexDirection="row" flexShrink={0} gap={2} paddingY={props.compact ? 0 : 1} data-testid="agent-stats-tabs">
      {tab(1, "1 Agent")}
      {tab(2, "2 MCP")}
      {tab(3, "3 Projects")}
    </box>
  )
}

function ProjectsPanel(props: { api: TuiPluginApi; state: ProjectStatsController; compact: boolean; width: number }) {
  const page = () => props.state.page()
  const result = () => props.state.measurement()
  const detail = () => props.compact && props.state.detailOpen()
  const item = () => props.state.selectedItem()
  const items = () => page()?.items ?? []
  const columns = () => {
    const nameWidth = Math.max(0, ...items().map((project) => Bun.stringWidth(project.label)))
    return projectColumnLayout(props.width, nameWidth)
  }
  const formatted = () => {
    const bytes = result()?.logicalBytes
    if (bytes === undefined) return "—"
    const units = ["B", "KiB", "MiB", "GiB", "TiB"]
    let value = bytes
    let unit = 0
    while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++ }
    return `${value.toFixed(unit === 0 ? 0 : 2)} ${units[unit]}`
  }
  const count = (value: number | undefined) => (value ?? 0).toLocaleString("en-US")
  return (
    <box flexDirection={props.compact ? "column" : "row"} flexGrow={1} minHeight={0} gap={1} data-testid="agent-stats-projects">
      <Show when={!props.compact || !detail()}>
      <box flexDirection="column" width={props.compact ? "100%" : "48%"} flexShrink={0}>
        <text fg={props.api.theme.current.textMuted}>{page() ? `${page()!.total} registered projects` : "Registered projects"}</text>
        <Show when={props.state.error()}><text fg={props.api.theme.current.warning}>{props.state.error()}</text></Show>
        <Show when={!page() && !props.state.error()}><text fg={props.api.theme.current.text}>Loading project list…</text></Show>
        <Show when={page() && page()!.items.length === 0}><text fg={props.api.theme.current.text}>No registered projects</text></Show>
        <Show when={items().length > 0}>
          <box flexDirection="row" gap={2}>
            <text fg={props.api.theme.current.textMuted}>{` ${padEndWidth(clipLabel("Name", columns().nameWidth), columns().nameWidth)}`}</text>
            <text fg={props.api.theme.current.textMuted}>{padEndWidth("Session", columns().sessionWidth)}</text>
            <text fg={props.api.theme.current.textMuted}>{padEndWidth("Coverage", columns().coverageWidth)}</text>
          </box>
        </Show>
        <For each={items()}>{(project) => {
          const session = page()?.effectiveProjectKey === project.projectKey ? "·" : ""
          const picked = () => props.state.selected() === project.projectKey
          return (
            <box flexDirection="row" gap={2} onMouseDown={() => props.state.select(project.projectKey)} onMouseUp={() => { if (props.compact) props.state.toggleDetail() }}>
              <text fg={picked() ? props.api.theme.current.primary : props.api.theme.current.text} attributes={picked() ? TextAttributes.BOLD : undefined}>
                {`${picked() ? "▸" : " "} ${padEndWidth(clipLabel(project.label, columns().nameWidth), columns().nameWidth)}`}
              </text>
              <text fg={props.api.theme.current.text}>{padEndWidth(session, columns().sessionWidth)}</text>
              <text fg={props.api.theme.current.text}>{padEndWidth(projectCoverage(props.state.result(project.projectKey)), columns().coverageWidth)}</text>
            </box>
          )
        }}</For>
        <Show when={page() && page()!.total > page()!.limit}><text fg={props.api.theme.current.textMuted}>{`Page ${Math.floor(page()!.offset / page()!.limit) + 1} · ${page()!.offset + 1}–${Math.min(page()!.offset + page()!.limit, page()!.total)} of ${page()!.total}`}</text></Show>
      </box>
      </Show>
      <Show when={Boolean(item()) && (!props.compact || detail())} fallback={null}>
        <box flexDirection="column" flexGrow={1}>
          <text fg={props.api.theme.current.primary} attributes={TextAttributes.BOLD}>{item()!.label}</text>
          <Show when={!result()}>
            <box flexDirection="column">
              <text fg={props.api.theme.current.text}>Not measured</text>
              <text fg={props.api.theme.current.textMuted} wrapMode="word">Enter measures logical size for this project.</text>
              <text fg={props.api.theme.current.textMuted} wrapMode="word">Logical size sums regular file st_size values.</text>
              <text fg={props.api.theme.current.textMuted} wrapMode="word">Exclusions apply; partial results cover only visited entries.</text>
            </box>
          </Show>
          <Show when={result()}>{(measurement) => (
            <Show
              when={measurement().status === "measured"}
              fallback={<text fg={props.api.theme.current.warning}>Busy · another measurement is running</text>}
            >
              <box flexDirection="column">
                <box flexDirection="row" gap={1}>
                  <text fg={props.api.theme.current.primary} attributes={TextAttributes.BOLD}>{formatted()}</text>
                  <text fg={props.api.theme.current.text}>{`logical size · ${projectCoverage(measurement())}`}</text>
                </box>
                <text fg={props.api.theme.current.text}>{`${count(measurement().files)} files · ${count(measurement().directories)} directories · ${count(measurement().entriesVisited)} entries · ${Math.round(measurement().durationMs ?? 0).toLocaleString("en-US")} ms`}</text>
                <Show when={measurement().reason}><text fg={props.api.theme.current.warning}>{`Coverage: ${measurement().reason}`}</text></Show>
                <Show when={measurement().observedAt}><text fg={props.api.theme.current.textMuted}>{`Measured ${formatAge(Math.max(0, Date.now() - Date.parse(measurement().observedAt!)))}`}</text></Show>
              </box>
            </Show>
          )}</Show>
        </box>
      </Show>
    </box>
  )
}

function McpPanel(props: { api: TuiPluginApi; state: McpStatsController; compact: boolean; width: number }) {
  const page = () => props.state.page()
  const selected = () => props.state.row()
  const rows = () => page()?.rows ?? []
  const columns = () => {
    const memories = rows().map((row) => (row.memory?.status === "available" ? formatBytes(row.memory.bytes) : "—"))
    const memoryWidth = Math.max(Bun.stringWidth("Memory"), ...memories.map((value) => Bun.stringWidth(value)))
    const nameWidth = Math.max(0, ...rows().map((row) => Bun.stringWidth(row.label)))
    return mcpColumnLayout(props.width, nameWidth, memoryWidth)
  }
  const stateLabel = (state: "connected" | "degraded" | "not-observed") =>
    state === "connected" ? "Connected" : state === "degraded" ? "Degraded" : "Not observed"
  const stateColor = (state: "connected" | "degraded" | "not-observed") =>
    state === "connected" ? props.api.theme.current.success : props.api.theme.current.warning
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
  const detail = () => props.compact && props.state.detailOpen()
  return (
    <box flexDirection={props.compact ? "column" : "row"} flexGrow={1} minHeight={0} gap={1} data-testid="agent-stats-mcp">
      <Show when={!detail()}>
      <box flexDirection="column" width={props.compact ? "100%" : "48%"} flexShrink={0}>
        <text fg={props.api.theme.current.textMuted}>{page() ? `${page()!.location} · ${page()!.total} instances` : "Visible instances"}</text>
        <Show when={page()}>
          <text fg={props.api.theme.current.textMuted} wrapMode="word">Remote, stdio-only, stopped, or unowned instances have no isolated container cgroup.</text>
        </Show>
        <Show when={page()?.reason === "registry-unavailable"}><text fg={props.api.theme.current.warning}>MCP registry unavailable</text></Show>
        <Show when={!page() && !props.state.error()}><text fg={props.api.theme.current.text}>Loading visible instances…</text></Show>
        <Show when={page() && page()!.rows.length === 0}><text fg={props.api.theme.current.text}>No visible MCP instances</text></Show>
        <Show when={rows().length > 0}>
          <box flexDirection="row" gap={2}>
            <text fg={props.api.theme.current.textMuted}>{` ${padEndWidth("Name", columns().nameWidth)}`}</text>
            <Show when={columns().showScope}>
              <text fg={props.api.theme.current.textMuted}>{padEndWidth("Scope", columns().scopeWidth)}</text>
            </Show>
            <text fg={props.api.theme.current.textMuted}>{padEndWidth("State", columns().stateWidth)}</text>
            <text fg={props.api.theme.current.textMuted}>{padStartWidth("Memory", columns().memoryWidth)}</text>
          </box>
        </Show>
        <For each={rows()}>{(row) => {
          const picked = () => props.state.selected() === row.key
          const memory = row.memory?.status === "available" ? formatBytes(row.memory.bytes) : "—"
          return (
            <box flexDirection="row" gap={2} onMouseDown={() => props.state.select(row.key)} onMouseUp={() => { if (props.compact) props.state.toggleDetail() }}>
              <text fg={picked() ? props.api.theme.current.primary : props.api.theme.current.text} attributes={picked() ? TextAttributes.BOLD : undefined}>
                {`${picked() ? "▸" : " "} ${padEndWidth(clipLabel(row.label, columns().nameWidth), columns().nameWidth)}`}
              </text>
              <Show when={columns().showScope}>
                <text fg={props.api.theme.current.text}>{padEndWidth(row.scope === "global" ? "Global" : "Local", columns().scopeWidth)}</text>
              </Show>
              <text fg={stateColor(row.state)}>{padEndWidth(stateLabel(row.state), columns().stateWidth)}</text>
              <text fg={props.api.theme.current.text}>{padStartWidth(memory, columns().memoryWidth)}</text>
            </box>
          )
        }}</For>
        <Show when={page() && page()!.total > page()!.limit}><text fg={props.api.theme.current.textMuted}>{`Page ${Math.floor(page()!.offset / page()!.limit) + 1} · ${page()!.offset + 1}–${Math.min(page()!.offset + page()!.limit, page()!.total)} of ${page()!.total}`}</text></Show>
      </box>
      </Show>
      <Show when={Boolean(selected()) && (!props.compact || detail())}>
        <box flexDirection="column" flexGrow={1}>
          <text fg={props.api.theme.current.primary} attributes={TextAttributes.BOLD}>{selected()!.label}</text>
          <Show when={selected()?.reason}><text fg={props.api.theme.current.warning} wrapMode="none">{`Status: ${selected()?.reason}`}</text></Show>
          <Show
            when={selected()?.memory?.status === "available"}
            fallback={
              <box flexDirection="column">
                <text fg={props.api.theme.current.text} wrapMode="none">Memory unavailable</text>
                <text fg={props.api.theme.current.text} wrapMode="none">{memoryReason(selected()?.memory?.reason)}</text>
              </box>
            }
          >
            <text fg={props.api.theme.current.text} wrapMode="none">{selected()?.memory?.source === "container-cgroup-v2" ? "Container cgroup v2" : "Docker Engine API raw usage"}</text>
          </Show>
          <Show when={selected()?.memory}><text fg={props.api.theme.current.textMuted}>{`Memory sample ${age(selected()?.memory?.observedAt)}`}</text></Show>
        </box>
      </Show>
    </box>
  )
}

function AgentPanel(props: { api: TuiPluginApi; state: AgentStatsController; compact: boolean }) {
  const state = props.state
  const dimensions = useTerminalDimensions()
  const snapshot = createMemo(() => state.snapshot())
  const contentWidth = () => Math.max(0, dimensions().width - (props.compact ? 2 : 6))
  const spark = createMemo(() => sparkTrack(state.series(), sparkColumns(contentWidth())))
  const parts = () => {
    const value = snapshot()
    if (!value) return []
    return [value.metrics.anon, value.metrics.file, value.metrics.kernel, value.metrics.swapCurrent]
  }
  const scale = () => compositionScale(parts())
  const barWidth = () => (props.compact ? 12 : 24)
  const pressure = () => {
    const value = snapshot()
    const delta = state.eventDelta()
    return pressureSummary({
      some: value?.pressure.someAvg10,
      full: value?.pressure.fullAvg10,
      high: delta.high,
      max: delta.max,
      oom: delta.oom,
      oomKill: delta.oomKill,
    })
  }
  const compared = (bytes: number | undefined) => {
    const value = snapshot()
    return formatCompared(bytes, [value?.metrics.current, value?.metrics.peak, state.observedMax()])
  }
  return (
    <box flexDirection="column" flexGrow={1} minHeight={0} overflow="hidden" data-testid="agent-stats-panel">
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
            <Show
              when={!props.compact}
              fallback={
                <box flexDirection="column" flexShrink={0}>
                  <box flexDirection="row" gap={1}>
                    <text fg={props.api.theme.current.primary} attributes={TextAttributes.BOLD}>
                      {compared(value().metrics.current)}
                    </text>
                    <text fg={props.api.theme.current.text}>Memory now</text>
                    <Show when={state.stale()}>
                      <text fg={props.api.theme.current.warning}>stale</text>
                    </Show>
                  </box>
                  <text fg={props.api.theme.current.text}>{`kernel peak  ${compared(value().metrics.peak)}`}</text>
                  <text fg={props.api.theme.current.text}>{`observed max ${compared(state.observedMax())}`}</text>
                </box>
              }
            >
              <box flexDirection="row" justifyContent="space-between" gap={2} flexShrink={0}>
                <box flexDirection="row" gap={1}>
                  <text fg={props.api.theme.current.primary} attributes={TextAttributes.BOLD}>
                    {compared(value().metrics.current)}
                  </text>
                  <text fg={props.api.theme.current.text}>Memory now</text>
                  <Show when={state.stale()}>
                    <text fg={props.api.theme.current.warning}>stale</text>
                  </Show>
                </box>
                <box flexDirection="row" gap={1}>
                  <text fg={props.api.theme.current.text}>kernel peak</text>
                  <text fg={props.api.theme.current.text}>{compared(value().metrics.peak)}</text>
                </box>
                <box flexDirection="row" gap={1}>
                  <text fg={props.api.theme.current.text}>observed max</text>
                  <text fg={props.api.theme.current.text}>{compared(state.observedMax())}</text>
                </box>
              </box>
            </Show>
            <box flexDirection="column" flexShrink={0}>
              <text fg={props.api.theme.current.textMuted}>
                {`${SCOPE_LABELS[value().scope]} · ${SOURCE_LABELS[value().source]}`}
              </text>
              <Show when={!props.compact}>
                <text fg={props.api.theme.current.textMuted} wrapMode="word">
                  {value().boundary}
                </text>
              </Show>
              <text fg={props.api.theme.current.textMuted} wrapMode="word">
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
            <box flexDirection="row" gap={1} flexShrink={0} marginTop={props.compact ? 0 : 1}>
              <text fg={props.api.theme.current.textMuted}>{spark().prefix}</text>
              <text fg={props.api.theme.current.text}>{spark().samples}</text>
              <text fg={props.api.theme.current.textMuted}>Since open</text>
            </box>
            <box
              flexDirection={props.compact ? "column" : "row"}
              flexShrink={props.compact ? 1 : 0}
              minHeight={0}
              overflow="hidden"
              marginTop={props.compact ? 0 : 1}
            >
              <box
                flexDirection="column"
                flexShrink={0}
                width={props.compact ? "100%" : "40%"}
                paddingRight={props.compact ? 0 : 2}
                data-testid="agent-stats-composition"
              >
                <text fg={props.api.theme.current.textMuted} attributes={TextAttributes.BOLD}>
                  COMPOSITION
                </text>
                <CompositionRow label="anon" value={value().metrics.anon} scale={scale()} width={barWidth()} color={props.api.theme.current.text} />
                <CompositionRow label="file" value={value().metrics.file} scale={scale()} width={barWidth()} color={props.api.theme.current.text} />
                <CompositionRow label="kernel" value={value().metrics.kernel} scale={scale()} width={barWidth()} color={props.api.theme.current.text} />
                <CompositionRow label="swap" value={value().metrics.swapCurrent} scale={scale()} width={barWidth()} color={props.api.theme.current.text} />
              </box>
              <box
                flexDirection="column"
                flexShrink={0}
                width={props.compact ? "100%" : "60%"}
                data-testid="agent-stats-pressure"
              >
                <Show
                  when={pressure().quiet}
                  fallback={
                    <box flexDirection="column">
                      <text fg={props.api.theme.current.textMuted} attributes={TextAttributes.BOLD}>
                        PRESSURE &amp; EVENTS
                      </text>
                      <For each={pressure().events}>
                        {(event) => (
                          <Show
                            when={!event.absent}
                            fallback={<text fg={props.api.theme.current.text}>{`${event.label} —`}</text>}
                          >
                            <box flexDirection="row" gap={1}>
                              <text fg={props.api.theme.current.text}>{event.label}</text>
                              <text fg={event.positive ? props.api.theme.current.warning : props.api.theme.current.text}>
                                {event.value}
                              </text>
                              <text fg={props.api.theme.current.text}>since open</text>
                            </box>
                          </Show>
                        )}
                      </For>
                      <text fg={props.api.theme.current.text}>{pressure().psi}</text>
                    </box>
                  }
                >
                  <box flexDirection="column">
                    <text fg={props.api.theme.current.textMuted} attributes={TextAttributes.BOLD}>
                      PRESSURE
                    </text>
                    <text fg={props.api.theme.current.text} wrapMode="word">
                      No memory stall since this panel opened.
                    </text>
                  </box>
                </Show>
              </box>
            </box>

          </>
        )}
      </Show>
    </box>
  )
}

function CompositionRow(props: {
  label: string
  value: number | undefined
  scale: number | undefined
  width: number
  color: RGBA
}) {
  const bar = () => compositionBar(props.value, props.scale, props.width)
  return (
    <box flexDirection="row" gap={1}>
      <text fg={props.color}>{props.label.padEnd(6)}</text>
      <text fg={props.color}>{formatBytes(props.value).padStart(8)}</text>
      <Show when={bar()}>
        <text fg={props.color}>{bar()}</text>
      </Show>
    </box>
  )
}

function AgentHelp(props: { api: TuiPluginApi }) {
  const sections = [
    [
      "Measured",
      "Bytes use B, MiB or GiB. Kernel peak may predate the panel. Observed max is the graph's lower bound. TUI RSS is separate. MCP memory is not summed in. Logical size prunes .git, node_modules, caches, sensitive paths and internal branches. Partial covers the visited subset. A dash means absent. A missing endpoint stops sampling. Composition bars are relative to the largest component. Enter measures only on Projects.",
    ],
    [
      "Keys",
      "1–3 tabs. Arrows select. Space pauses. r refreshes. Enter measures. Esc closes help, then returns.",
    ],
  ]
  return (
    <box flexDirection="column" width="100%" maxWidth={96}>
      <text fg={props.api.theme.current.primary} attributes={TextAttributes.BOLD} flexShrink={0}>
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
