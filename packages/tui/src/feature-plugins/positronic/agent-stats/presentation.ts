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
