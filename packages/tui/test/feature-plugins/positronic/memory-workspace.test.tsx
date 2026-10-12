/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createDefaultOpenTuiKeymap } from "@opentui/keymap/opentui"
import { testRender, useRenderer } from "@opentui/solid"
import { OpencodeKeymapProvider } from "../../../src/keymap"
import { MemoryWorkspace } from "../../../src/feature-plugins/positronic/memory/workspace"
import { layout } from "../../../src/feature-plugins/positronic/memory/layout"
import { Diagram } from "../../../src/feature-plugins/positronic/memory/diagram"
import { memoryApi } from "../../../src/feature-plugins/positronic/memory/api"
import type { MemoryNode, MemoryEdge } from "../../../src/feature-plugins/positronic/memory/types"
import { Fixtures } from "./__fixtures__"
const node = (id: string, content = id): MemoryNode => ({
  id,
  content,
  scope: "project",
  projectKey: "server-project",
  kind: "fact",
  createdAt: "2026-10-12T00:00:00Z",
  updatedAt: "2026-10-12T00:00:00Z",
  revision: "r1",
  metadata: { source: "dream" },
})
const nodes = [node("left", "Observação ação"), node("center", "Selected API"), node("right", "Decisão de deploy")]
const edges: MemoryEdge[] = [
  { sourceID: "left", targetID: "center", relation: "mentions" },
  { sourceID: "center", targetID: "right", relation: "depends_on" },
]
test("pure diagram is deterministic, directed and falls back on narrow viewports", () => {
  const large = layout(nodes, edges, "center", 116, 17)
  expect(large.compact).toBeFalse()
  expect(large.lines.join("\n")).toContain("mentions")
  expect(large.lines.join("\n")).toContain("depends_on")
  expect(large.lines.join("\n")).toContain("──▶")
  expect(layout(nodes, edges, "center", 116, 17)).toEqual(large)
  expect(layout(nodes, edges, "center", 76, 9).compact).toBeTrue()
  expect(
    layout(nodes, [...edges, { sourceID: "center", targetID: "center", relation: "loop" }], "center", 116, 17)
      .supplemental,
  ).toBeTrue()
  expect(
    layout([node("center", "中文 ação " + "long".repeat(50))], [], "center", 116, 17).lines.every(
      (line) => Bun.stringWidth(line) <= 116,
    ),
  ).toBeTrue()
  expect(layout(nodes, edges, "center", 116, 17, true).lines.join("\n")).toContain("-->")
})
test.each([
  [120, 40],
  [80, 24],
])("diagram render gate %ix%i", async (width, height) => {
  const view = layout(nodes, edges, "center", width - 4, Math.floor(height / 2) - 3)
  const app = await testRender(() => <Diagram api={Fixtures.api} layout={view} truncated={false} />, { width, height })
  await app.renderOnce()
  const frame = app.captureCharFrame()
  expect(frame).toContain(width === 120 ? "Selected API" : "Compact view")
  expect(frame).toMatchSnapshot()
  app.renderer.destroy()
})
test("TUI request sends contextual refs, CAS and confirmations to the server", async () => {
  const calls: { path: string; init?: RequestInit }[] = []
  const api = {
    request: async (path: string, init?: RequestInit) => {
      calls.push({ path, init })
      return new Response(JSON.stringify({ items: [] }))
    },
  } as unknown as TuiPluginApi
  const ref = { context: { scope: "project" as const, projectKey: "remote-project" }, id: "one" }
  await memoryApi.save(api, { ref, kind: "fact", content: "content", expectedRevision: "r1" })
  await memoryApi.delete(api, ref, "r1", false)
  expect(JSON.parse(String(calls[0].init?.body))).toMatchObject({ ref, expectedRevision: "r1" })
  expect(JSON.parse(String(calls[1].init?.body))).toMatchObject({
    confirmation: { action: "delete", ref, revision: "r1" },
  })
})
test("workspace uses server context and keyboard recenters, returns and switches Dream tab", async () => {
  const calls: { path: string; body?: Record<string, unknown> }[] = []
  const values = new Map<string, unknown>()
  function Harness() {
    const renderer = useRenderer()
    const keymap = createDefaultOpenTuiKeymap(renderer)
    const api = {
      ...Fixtures.api,
      renderer,
      route: { current: { name: "memory", params: {} }, navigate() {} },
      kv: { get: (key: string) => values.get(key), set: (key: string, value: unknown) => values.set(key, value) },
      ui: { ...Fixtures.api.ui, dialog: { open: false, depth: 0, clear() {} } },
      request: async (path: string, init?: RequestInit) => {
        const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined
        calls.push({ path, body })
        const result = path.endsWith("memory/status")
          ? { backend: "sqlite", currentProjectKey: "server-project", recallEnabled: false, dreamEnabled: false }
          : path.endsWith("memory/query")
            ? { items: nodes.map((node) => ({ node, revision: node.revision })), truncated: false, revision: "page" }
            : path.endsWith("memory/explorer")
              ? { nodes, edges, truncated: true, revision: "graph", nextCursor: "neighbors-next" }
              : path.includes("dream/status")
                ? { running: false, enabled: false, sessionsConsolidated: 0, workshopSignals: 0, runs: [] }
                : { items: [] }
        return new Response(JSON.stringify(result))
      },
    } as unknown as TuiPluginApi
    return (
      <OpencodeKeymapProvider keymap={keymap}>
        <MemoryWorkspace api={api} />
      </OpencodeKeymapProvider>
    )
  }
  const app = await testRender(() => <Harness />, { width: 120, height: 40 })
  // Resource settlement is observed, not assumed after an arbitrary sleep.
  for (let i = 0; i < 100 && !calls.some((call) => call.path.endsWith("memory/query")); i++) await Bun.sleep(5)
  await app.renderOnce()
  expect(calls.find((call) => call.path.endsWith("memory/query"))?.body?.projectKey).toBe("server-project")
  app.mockInput.pressKey("j")
  app.mockInput.pressEnter()
  for (let i = 0; i < 100 && !calls.some((call) => call.body?.center === "center"); i++) await Bun.sleep(5)
  await app.renderOnce()
  expect(calls.some((call) => call.body?.center === "center")).toBeTrue()
  await Bun.sleep(0) // Settle the already returned JSON before selecting a graph neighbor.
  app.mockInput.pressKey("k")
  app.mockInput.pressEnter()
  for (let i = 0; i < 100 && !calls.some((call) => call.body?.center === "right"); i++) await Bun.sleep(5)
  expect(calls.some((call) => call.body?.center === "right")).toBeTrue()
  await Bun.sleep(0)
  app.mockInput.pressKey("n")
  for (let i = 0; i < 100 && !calls.some((call) => call.body?.cursor === "neighbors-next"); i++) await Bun.sleep(5)
  expect(calls.some((call) => call.body?.cursor === "neighbors-next")).toBeTrue()
  app.mockInput.pressBackspace()
  await app.renderOnce()
  expect(calls.filter((call) => call.path.endsWith("memory/explorer")).at(-1)?.body).toMatchObject({ center: "center" })
  app.mockInput.pressKey("2")
  await app.renderOnce()
  expect(app.captureCharFrame()).toContain("[Dream]")
  app.renderer.destroy()
})

test("graph fixtures cover chain, star, cycle, hub, isolated node and contextual collisions", () => {
  const fixtures = [
    [],
    edges,
    [...edges, { sourceID: "right", targetID: "left", relation: "cycle" }],
    [{ sourceID: "center", targetID: "center", relation: "loop" }],
    Array.from({ length: 24 }, (_, i) => ({ sourceID: "center", targetID: `hub-${i}`, relation: `relation-${i}` })),
  ]
  for (const graph of fixtures) {
    const allNodes = [...nodes, ...Array.from({ length: 24 }, (_, i) => node(`hub-${i}`, "中文 ação relation " + i))]
    const result = layout(allNodes, graph, "center", 116, 17, false, "right")
    expect(result.lines.every((line) => Bun.stringWidth(line) <= 116)).toBeTrue()
    expect(result.lines.length).toBeLessThanOrEqual(17)
    expect(result).toEqual(layout(allNodes, graph, "center", 116, 17, false, "right"))
  }
  expect(layout(nodes, edges, "center", 116, 17, false, "right").lines.join("\n")).toContain("▶ ")
  expect(
    layout([node("center"), { ...node("center"), projectKey: "another-project" }], [], "center", 116, 17).compact,
  ).toBeTrue()
})
