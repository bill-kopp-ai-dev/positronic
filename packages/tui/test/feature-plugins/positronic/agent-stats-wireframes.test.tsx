/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { AgentStatsScreen } from "../../../src/feature-plugins/positronic/agent-stats/screen"
import { createAgentStatsController } from "../../../src/feature-plugins/positronic/agent-stats/controller"
import { createMcpStatsController } from "../../../src/feature-plugins/positronic/agent-stats/mcp-controller"
import { createProjectStatsController } from "../../../src/feature-plugins/positronic/agent-stats/projects-controller"
import { api } from "./__fixtures__"

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

const healthy = {
  schemaVersion: 1,
  observedAt: "2026-11-22T12:00:00.000Z",
  generation: "generation-fixture",
  scope: "agent-service",
  source: "cgroup-v2",
  boundary: "Service group of the agent only; the TUI runs outside this group.",
  metrics: {
    current: 742 * 1024 * 1024,
    peak: 918 * 1024 * 1024,
    anon: 612 * 1024 * 1024,
    file: 96 * 1024 * 1024,
    kernel: 29 * 1024 * 1024,
    swapCurrent: 0,
  },
  events: { high: 0, max: 0, oom: 0, oomKill: 0 },
  pressure: { someAvg10: 0, fullAvg10: 0 },
}

const degraded = {
  ...healthy,
  scope: "server-process",
  source: "process-rss",
  boundary: "Server process only; no cgroup group attributable to the agent was available.",
  metrics: { current: 78 * 1024 * 1024 },
  events: {},
  pressure: {},
  reason: "cgroup-not-exclusive",
}

async function render(body: unknown, width: number, height: number) {
  const requestApi = { ...api, request: async () => Response.json(body) } as unknown as TuiPluginApi
  const state = createAgentStatsController(requestApi, { now: () => 1000, rss: () => 64 * 1024 * 1024 })
  state.start()
  await flush()
  const app = await testRender(
    () => <AgentStatsScreen api={requestApi} state={state} mcp={createMcpStatsController(requestApi)} projects={createProjectStatsController(requestApi)} tab={1} selectTab={() => {}} help={() => {}} helpOpen={false} />,
    { width, height },
  )
  await app.renderOnce()
  await app.renderOnce()
  return { app, state }
}

async function renderProjects(width: number, height: number) {
  const requestApi = {
    ...api,
    request: async () => Response.json({ items: [{ projectKey: "known-project", label: "Fixture Project" }], offset: 0, limit: 32, total: 1 }),
  } as unknown as TuiPluginApi
  const state = createAgentStatsController(requestApi, { now: () => 1000, rss: () => undefined })
  const projects = createProjectStatsController(requestApi)
  projects.start()
  await flush()
  const app = await testRender(
    () => <AgentStatsScreen api={requestApi} state={state} mcp={createMcpStatsController(requestApi)} projects={projects} tab={3} selectTab={() => {}} help={() => {}} helpOpen={false} />,
    { width, height },
  )
  await app.renderOnce()
  return { app, state, projects }
}

for (const [width, height] of [[100, 30], [60, 20]]) {
  test(`Projects tab ${width}x${height} shows a light list and no implicit measurement`, async () => {
    const { app, state, projects } = await renderProjects(width, height)
    try {
      const frame = app.captureCharFrame()
      expect(frame).toContain("3 Projects")
      expect(frame).toContain("Fixture Project")
      expect(frame).toContain(width < 90 ? "1–3 Tabs" : "Enter measures logical size")
      expect(frame).toContain("1–3 Tabs · ↑↓ Select · Enter Measure · n/p Page")
      expect(frame).not.toContain("Space Pause")
    } finally {
      app.renderer.destroy()
      state.stop()
      projects.stop()
    }
  })
}

for (const [width, height] of [
  [100, 30],
  [60, 20],
]) {
  test(`agent stats ${width}x${height}: the perimeter, the peaks and the composition are readable`, async () => {
    const { app, state } = await render(healthy, width, height)
    try {
      const frame = app.captureCharFrame()
      expect(frame).toContain("Agent Stats")
      expect(frame).toContain("Memory now")
      expect(frame).toContain("742 MiB")
      expect(frame).toContain("Agent service")
      expect(frame).toContain("kernel peak")
      expect(frame).toContain("918 MiB")
      expect(frame).toContain("observed max")
      expect(frame).toContain("COMPOSITION")
      expect(frame).toContain("anon")
      expect(frame).toContain("612 MiB")
      expect(frame).toContain("No memory stall since this panel opened.")
      expect(frame).toContain("TUI local")
      expect(frame).toContain("1–3 Tabs · Space Pause · r Refresh · ? Help · Esc Back")
      expect(frame).not.toContain("Enter Measure")
      expect(frame).not.toContain("Degraded")
    } finally {
      app.renderer.destroy()
      state.stop()
    }
  })
}

test("a degraded scope states the perimeter and never fills an absence with zero", async () => {
  const { app, state } = await render(degraded, 100, 30)
  try {
    const frame = app.captureCharFrame()
    expect(frame).toContain("Server process")
    expect(frame).toContain("Degraded")
    expect(frame).toContain("cgroup group also holds unrelated processes")
    expect(frame).toContain("—")
  } finally {
    app.renderer.destroy()
    state.stop()
  }
})

test("the panel reports the absence of a sample instead of inventing one", async () => {
  const requestApi = {
    ...api,
    request: async () => Response.json({ reason: "io" }, { status: 500 }),
  } as unknown as TuiPluginApi
  const state = createAgentStatsController(requestApi, { now: () => 1000, rss: () => undefined })
  state.start()
  await flush()
  const app = await testRender(
    () => <AgentStatsScreen api={requestApi} state={state} mcp={createMcpStatsController(requestApi)} projects={createProjectStatsController(requestApi)} tab={1} selectTab={() => {}} help={() => {}} helpOpen={false} />,
    { width: 100, height: 30 },
  )
  try {
    await app.renderOnce()
    const frame = app.captureCharFrame()
    expect(frame).toContain("Agent Stats")
    expect(frame).toContain("Unable to read agent stats")
    expect(state.stale()).toBe(true)
  } finally {
    app.renderer.destroy()
    state.stop()
  }
})
