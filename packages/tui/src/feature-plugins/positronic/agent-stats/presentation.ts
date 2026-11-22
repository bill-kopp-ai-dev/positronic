import type { AgentStatsScope, AgentStatsSource } from "./api"
import type { AgentStatsSample } from "./controller"

export const SCOPE_LABELS: Record<AgentStatsScope, string> = {
  "agent-service": "Agent service",
  "agent-container": "Agent container",
  "server-process": "Server process",
}

export const SOURCE_LABELS: Record<AgentStatsSource, string> = {
  "cgroup-v2": "cgroup v2",
  "process-rss": "process RSS",
}

export const REASON_LABELS: Record<string, string> = {
  "cgroup-unavailable": "cgroup v2 is not available to the authority",
  "cgroup-not-attributable": "no cgroup group is attributable to the agent",
  "cgroup-not-exclusive": "the cgroup group also holds unrelated processes",
  "cgroup-unreadable": "the cgroup counters could not be read",
  "process-rss-unavailable": "no memory source is available",
}

const BLOCKS = "▁▂▃▄▅▆▇█"

/** Keeps a row label inside the list column and marks the cut with an ellipsis. */
export function clipLabel(value: string, width: number) {
  if (width <= 0) return ""
  if (Bun.stringWidth(value) <= width) return value
  if (width === 1) return "…"
  let result = ""
  for (const item of new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(value)) {
    if (Bun.stringWidth(result + item.segment + "…") > width) break
    result += item.segment
  }
  return result + "…"
}

/** Formats a byte counter. An absent counter stays absent and is never zero. */
export function formatBytes(value: number | undefined): string {
  if (value === undefined) return "—"
  if (value < 1024) return `${value} B`
  const mib = value / 1024 / 1024
  if (mib < 1024) return `${mib.toFixed(mib < 10 ? 1 : 0)} MiB`
  return `${(mib / 1024).toFixed(2)} GiB`
}

export function formatPercent(value: number | undefined): string {
  if (value === undefined) return "—"
  return `${value.toFixed(2)}%`
}

export function formatAge(milliseconds: number | undefined): string {
  if (milliseconds === undefined) return "never"
  const seconds = Math.max(0, Math.round(milliseconds / 1000))
  if (seconds < 60) return `${seconds}s ago`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  return `${Math.floor(minutes / 60)}h ago`
}

/**
 * Draws the retained samples one column each, in the order they arrived. A
 * pause or a failed sample leaves a visible blank column instead of being
 * interpolated, and the columns beyond the retained window are dropped.
 */
/** Unit of the largest defined byte counter. An absent counter does not vote. */
export function comparisonUnit(values: readonly (number | undefined)[]) {
  let largest = -1
  for (const value of values) {
    if (value !== undefined && value > largest) largest = value
  }
  if (largest < 1024) return "B" as const
  if (largest < 1024 * 1024 * 1024) return "MiB" as const
  return "GiB" as const
}

/** Renders one counter in a unit chosen from its peers. Absence stays a dash. */
export function formatCompared(value: number | undefined, peers: readonly (number | undefined)[]) {
  if (value === undefined) return "—"
  const unit = comparisonUnit(peers)
  if (unit === "B") return `${value} B`
  if (unit === "MiB") {
    const mib = value / 1024 / 1024
    return `${mib.toFixed(mib < 10 ? 1 : 0)} MiB`
  }
  return `${(value / 1024 / 1024 / 1024).toFixed(2)} GiB`
}

/** Largest defined composition component. Undefined does not set the scale. */
export function compositionScale(values: readonly (number | undefined)[]) {
  let largest: number | undefined
  for (const value of values) {
    if (value === undefined) continue
    largest = largest === undefined ? value : Math.max(largest, value)
  }
  return largest
}

/** Bar relative to the largest component. A measured zero is an empty bar. Absence draws nothing. */
export function compositionBar(value: number | undefined, scale: number | undefined, width: number) {
  if (value === undefined || width <= 0) return ""
  if (scale === undefined || scale <= 0 || value <= 0) return "░".repeat(width)
  const filled = Math.min(width, Math.max(1, Math.round((value / scale) * width)))
  return "█".repeat(filled) + "░".repeat(width - filled)
}

export const SPARK_TRACK_MIN = 32
export const SPARK_TRACK_MAX = 80

/** Half the content width, clamped so the track stays between 32 and 80 columns. */
export function sparkColumns(contentWidth: number) {
  return Math.min(SPARK_TRACK_MAX, Math.max(SPARK_TRACK_MIN, Math.floor(Math.max(0, contentWidth) / 2)))
}

/**
 * Leading muted blocks are the unfilled track. They are not samples and are
 * excluded from the sparkline scale. `samples` is the existing sparkline.
 */
export function sparkTrack(points: readonly AgentStatsSample[], columns: number, gapMs = 6000) {
  const samples = sparkline(points, columns, gapMs)
  return { prefix: "▁".repeat(Math.max(0, columns - samples.length)), samples }
}

const PRESSURE_EVENTS = [
  ["high", "high"],
  ["max", "max"],
  ["oom", "oom"],
  ["oomKill", "OOM kills"],
] as const

/** Quiet only when every pressure field is a measured zero. Absence blocks the summary. */
export function pressureSummary(input: {
  some: number | undefined
  full: number | undefined
  high: number | undefined
  max: number | undefined
  oom: number | undefined
  oomKill: number | undefined
}) {
  const events = PRESSURE_EVENTS.map(([key, label]) => {
    const value = input[key]
    return {
      label,
      absent: value === undefined,
      positive: value !== undefined && value > 0,
      value: value === undefined ? "—" : `+${value}`,
    }
  })
  const quiet =
    input.some === 0 &&
    input.full === 0 &&
    events.every((event) => !event.absent && !event.positive && event.value === "+0")
  return {
    quiet,
    psi: `PSI some ${formatPercent(input.some)} · full ${formatPercent(input.full)}`,
    events,
  }
}

export function sparkline(points: readonly AgentStatsSample[], columns: number, gapMs = 6000): string {
  if (!points.length || columns <= 0) return ""
  const slots: (number | undefined)[] = []
  for (let index = 0; index < points.length; index++) {
    const point = points[index]!
    const previous = points[index - 1]
    if (previous && point.at - previous.at > gapMs) slots.push(undefined)
    slots.push(point.bytes)
  }
  const visible = slots.length > columns ? slots.slice(-columns) : slots
  const values = visible.filter((value): value is number => value !== undefined)
  if (!values.length) return ""
  const min = Math.min(...values)
  const max = Math.max(...values)
  return visible
    .map((value) => {
      if (value === undefined) return " "
      if (max === min) return BLOCKS[Math.floor(BLOCKS.length / 2)]!
      const ratio = (value - min) / (max - min)
      return BLOCKS[Math.min(BLOCKS.length - 1, Math.max(0, Math.round(ratio * (BLOCKS.length - 1))))]!
    })
    .join("")
}

const MCP_MARKER = 2
const MCP_GAP = 2

/** Scope leaves before Name shrinks. State and Memory keep their full width. */
export function mcpColumnLayout(width: number, nameWidthNeeded: number, memoryWidth: number) {
  const stateWidth = Math.max(Bun.stringWidth("State"), Bun.stringWidth("Not observed"))
  const scopeWidth = Math.max(Bun.stringWidth("Scope"), Bun.stringWidth("Global"), Bun.stringWidth("Local"))
  const nameNeeded = Math.max(Bun.stringWidth("Name"), nameWidthNeeded)
  const withScope = MCP_MARKER + nameNeeded + MCP_GAP + scopeWidth + MCP_GAP + stateWidth + MCP_GAP + memoryWidth
  const showScope = withScope <= Math.max(0, width)
  const fixed = showScope
    ? MCP_MARKER + MCP_GAP + scopeWidth + MCP_GAP + stateWidth + MCP_GAP + memoryWidth
    : MCP_MARKER + MCP_GAP + stateWidth + MCP_GAP + memoryWidth
  return {
    showScope,
    nameWidth: Math.max(1, width - fixed),
    scopeWidth,
    stateWidth,
    memoryWidth,
  }
}

export function padEndWidth(value: string, width: number) {
  const gap = width - Bun.stringWidth(value)
  if (gap <= 0) return value
  return value + " ".repeat(gap)
}

/** Last visit result for one project. Absence stays a dash and is not zero. */
export function projectCoverage(value: { status: "busy" | "measured"; coverage?: "complete" | "partial" | "unavailable" } | undefined) {
  if (!value) return "—"
  if (value.status === "busy") return "Busy"
  if (value.coverage === "complete") return "Complete"
  if (value.coverage === "partial") return "Partial"
  if (value.coverage === "unavailable") return "Unavailable"
  return "—"
}

/** Name shrinks. Session and Coverage stay wide enough for their full labels. */
export function projectColumnLayout(width: number, nameWidthNeeded: number) {
  const sessionWidth = Bun.stringWidth("Session")
  const coverageWidth = Math.max(Bun.stringWidth("Coverage"), Bun.stringWidth("Unavailable"))
  const fixed = 2 + 2 + sessionWidth + 2 + coverageWidth
  return {
    nameWidth: Math.max(1, width - fixed),
    sessionWidth,
    coverageWidth,
  }
}

export function padStartWidth(value: string, width: number) {
  const gap = width - Bun.stringWidth(value)
  if (gap <= 0) return value
  return " ".repeat(gap) + value
}
