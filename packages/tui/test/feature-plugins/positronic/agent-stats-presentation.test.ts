import { expect, test } from "bun:test"
import {
  clipLabel,
  formatAge,
  formatBytes,
  formatPercent,
  sparkline,
} from "../../../src/feature-plugins/positronic/agent-stats/presentation"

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

test("the graph keeps the most recent columns when the series is longer than the graph", () => {
  const points = Array.from({ length: 10 }, (_, index) => ({ at: index * 2000, bytes: index * 10 }))
  const graph = sparkline(points, 4)
  expect(graph).toHaveLength(4)
  expect(graph).not.toContain(" ")
})
