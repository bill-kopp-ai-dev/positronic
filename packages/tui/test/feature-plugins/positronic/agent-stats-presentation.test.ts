import { expect, test } from "bun:test"
import {
  clipLabel,
  compositionBar,
  compositionScale,
  formatAge,
  formatBytes,
  formatCompared,
  formatPercent,
  pressureSummary,
  sparkColumns,
  sparkline,
  sparkTrack,
  mcpColumnLayout,
  projectColumnLayout,
  projectCoverage,
} from "../../../src/feature-plugins/positronic/agent-stats/presentation"

test("project coverage names the last result and leaves an unmeasured project blank", () => {
  expect(projectCoverage(undefined)).toBe("—")
  expect(projectCoverage({ status: "busy" })).toBe("Busy")
  expect(projectCoverage({ status: "measured", coverage: "complete" })).toBe("Complete")
  expect(projectCoverage({ status: "measured", coverage: "partial" })).toBe("Partial")
  expect(projectCoverage({ status: "measured", coverage: "unavailable" })).toBe("Unavailable")
  const columns = projectColumnLayout(48, 40)
  expect(columns.coverageWidth).toBe("Unavailable".length)
  expect(columns.nameWidth).toBeLessThan(40)
})

test("MCP columns drop Scope before the name shrinks", () => {
  const wide = mcpColumnLayout(80, 18, 8)
  expect(wide.showScope).toBe(true)
  expect(wide.nameWidth).toBeGreaterThanOrEqual(18)
  expect(wide.stateWidth).toBe("Not observed".length)
  const tight = mcpColumnLayout(40, 48, 8)
  expect(tight.showScope).toBe(false)
  expect(tight.nameWidth).toBeLessThan(48)
  expect(tight.stateWidth).toBe("Not observed".length)
  expect(tight.memoryWidth).toBe(8)
})

test("a long label is cut with an ellipsis and a short label stays whole", () => {
  expect(clipLabel("short", 12)).toBe("short")
  expect(clipLabel("positronic-alternative-memory-explorer", 12).endsWith("…")).toBe(true)
  expect(Bun.stringWidth(clipLabel("positronic-alternative-memory-explorer", 12))).toBeLessThanOrEqual(12)
})

test("an absent counter is a dash and a measured zero stays zero", () => {
  expect(formatBytes(undefined)).toBe("—")
  expect(formatBytes(0)).toBe("0 B")
  expect(formatBytes(742 * 1024 * 1024)).toBe("742 MiB")
  expect(formatBytes(1.5 * 1024 * 1024 * 1024)).toBe("1.50 GiB")
  expect(formatPercent(undefined)).toBe("—")
  expect(formatPercent(0)).toBe("0.00%")
})

test("the sample age is measured on the client clock", () => {
  expect(formatAge(undefined)).toBe("never")
  expect(formatAge(2000)).toBe("2s ago")
  expect(formatAge(120_000)).toBe("2m ago")
  expect(formatAge(7_200_000)).toBe("2h ago")
})

test("the graph draws one column per sample and leaves a blank column for a gap", () => {
  const points = [
    { at: 0, bytes: 100 },
    { at: 2000, bytes: 200 },
    { at: 40_000, bytes: 300 },
  ]
  const graph = sparkline(points, 8)
  expect(graph).toHaveLength(4)
  expect(graph.split(" ")).toHaveLength(2)
  expect(graph[0]).not.toBe(" ")
  expect(graph[2]).toBe(" ")
})

test("the comparison row uses the unit of the largest defined counter", () => {
  const gib = 1.22 * 1024 * 1024 * 1024
  const now = 0.7 * 1024 * 1024 * 1024
  expect(formatCompared(now, [now, gib, undefined])).toBe("0.70 GiB")
  expect(formatCompared(gib, [now, gib, undefined])).toBe("1.22 GiB")
  expect(formatCompared(undefined, [now, gib, undefined])).toBe("—")
  expect(formatCompared(742 * 1024 * 1024, [742 * 1024 * 1024, 918 * 1024 * 1024, undefined])).toBe("742 MiB")
})

test("composition bars scale to the largest component and skip an absent one", () => {
  const anon = 669 * 1024 * 1024
  const file = 83 * 1024 * 1024
  const scale = compositionScale([anon, file, 20 * 1024 * 1024, 0])
  expect(compositionBar(anon, scale, 24).startsWith("█")).toBe(true)
  expect(compositionBar(anon, scale, 24)).toHaveLength(24)
  expect(compositionBar(0, scale, 24)).toBe("░".repeat(24))
  expect(compositionBar(undefined, scale, 24)).toBe("")
  expect(compositionBar(file, scale, 12).length).toBe(12)
})

test("the spark track pads with muted blocks that are not samples", () => {
  expect(sparkColumns(100)).toBe(50)
  expect(sparkColumns(40)).toBe(32)
  expect(sparkColumns(200)).toBe(80)
  const track = sparkTrack([{ at: 0, bytes: 10 }, { at: 2000, bytes: 10 }], 8)
  expect(track.prefix).toBe("▁▁▁▁▁▁")
  expect(track.samples).toHaveLength(2)
  expect(sparkTrack([], 8).prefix).toBe("▁".repeat(8))
  expect(sparkTrack([], 8).samples).toBe("")
})

test("pressure is quiet only when every field is a measured zero", () => {
  const quiet = pressureSummary({ some: 0, full: 0, high: 0, max: 0, oom: 0, oomKill: 0 })
  expect(quiet.quiet).toBe(true)
  const active = pressureSummary({ some: 0, full: 0, high: 2, max: 0, oom: 0, oomKill: 0 })
  expect(active.quiet).toBe(false)
  expect(active.events.find((event) => event.label === "high")?.positive).toBe(true)
  const absent = pressureSummary({ some: 0, full: undefined, high: 0, max: 0, oom: 0, oomKill: 0 })
  expect(absent.quiet).toBe(false)
  expect(absent.psi).toContain("—")
})

test("the graph keeps the most recent columns when the series is longer than the graph", () => {
  const points = Array.from({ length: 10 }, (_, index) => ({ at: index * 2000, bytes: index * 10 }))
  const graph = sparkline(points, 4)
  expect(graph).toHaveLength(4)
  expect(graph).not.toContain(" ")
})
