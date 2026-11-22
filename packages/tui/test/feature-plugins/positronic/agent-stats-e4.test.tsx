/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { createDefaultOpenTuiKeymap } from "@opentui/keymap/opentui"
import { testRender, useRenderer } from "@opentui/solid"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { onCleanup } from "solid-js"
import { OpencodeKeymapProvider, registerOpencodeKeymap } from "../../../src/keymap"
import { AgentStatsLayout } from "../../../src/feature-plugins/positronic/agent-stats/layout"
import { AgentStatsScreen } from "../../../src/feature-plugins/positronic/agent-stats/screen"
import { createAgentStatsController } from "../../../src/feature-plugins/positronic/agent-stats/controller"
import { createMcpStatsController } from "../../../src/feature-plugins/positronic/agent-stats/mcp-controller"
import { createProjectStatsController } from "../../../src/feature-plugins/positronic/agent-stats/projects-controller"
import { api } from "./__fixtures__"

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))
const longName = "positronic-alternative-memory-explorer-workspace"

const theme = {
  ...api.theme.current,
  background: "#000000",
  backgroundPanel: "#111111",
}

const requestApi = { ...api, theme: { current: theme } } as unknown as TuiPluginApi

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

function keep(name: string, frame: string) {
  const dir = process.env.POSITRONIC_AGENT_STATS_CAPTURE
  if (!dir) return
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, `${name}.txt`), frame)
}

function flat(frame: string) {
  return frame.replace(/[│┌┐└┘├┤┬┴┼─]/g, " ").replace(/\s+/g, " ")
}

function footerFollowsTitle(frame: string) {
  const lines = frame.split("\n").map((line) => line.trim()).filter((line) => line.length > 0)
  const title = lines.findIndex((line) => line.includes("Agent Stats"))
  const footer = lines.findIndex((line) => line.includes("1–3 Tabs") || line.includes("Close help"))
  expect(title).toBeGreaterThanOrEqual(0)
  expect(footer).toBeGreaterThan(title)
}

async function show(
  name: string,
  width: number,
  height: number,
  tab: 1 | 2 | 3,
  respond: (path: string, init?: RequestInit) => Response | Promise<Response>,
  prepare?: (controllers: {
    state: ReturnType<typeof createAgentStatsController>
    mcp: ReturnType<typeof createMcpStatsController>
    projects: ReturnType<typeof createProjectStatsController>
  }) => Promise<void>,
) {
  const calls: string[] = []
  const localApi = {
    ...requestApi,
    request: async (path: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? "GET"} ${path.split("?")[0]}`)
      return respond(path, init)
    },
  } as unknown as TuiPluginApi
  const state = createAgentStatsController(localApi, { now: () => 1000, rss: () => 64 * 1024 * 1024 })
  const mcp = createMcpStatsController(localApi, { setTimer: () => 0, clearTimer: () => {} })
  const projects = createProjectStatsController(localApi)
  if (prepare) await prepare({ state, mcp, projects })
  const app = await testRender(
    () => (
      <AgentStatsScreen
        api={localApi}
        state={state}
        mcp={mcp}
        projects={projects}
        tab={tab}
        selectTab={() => {}}
        help={() => {}}
        helpOpen={name.endsWith("help")}
      />
    ),
    { width, height },
  )
  try {
    await app.renderOnce()
    const frame = app.captureCharFrame()
    keep(`${name}-${width}x${height}`, frame)
    footerFollowsTitle(frame)
    return { frame, calls, state, mcp, projects }
  } finally {
    app.renderer.destroy()
    state.stop()
    mcp.stop()
    projects.stop()
  }
}

for (const [width, height] of [
  [100, 30],
  [60, 20],
] as const) {
  test(`E4 composition ${width}x${height} keeps text signals for every state`, async () => {
    expect(theme.primary).not.toBe(theme.text)
    expect(theme.warning).not.toBe(theme.text)
    expect(theme.text).not.toBe(theme.background)

    const live = await show("agent-live", width, height, 1, async () => Response.json(healthy), async ({ state }) => {
      state.start()
      await flush()
    })
    expect(live.frame).toContain("742 MiB")
    expect(live.frame).toContain("Memory now")
    expect(live.frame).toContain("Agent service")
    expect(live.frame).toContain("kernel peak")
    expect(live.frame).toContain("918 MiB")
    expect(live.frame).toContain("observed max")
    expect(live.frame).toContain("COMPOSITION")
    expect(live.frame).toContain("anon")
    expect(live.frame).toContain("Pressure quiet")
    expect(live.frame).toContain("TUI local")
    expect(live.frame).toContain("64 MiB")
    expect(live.frame).toContain("1–3 Tabs · Space Pause · r Refresh · ? Help · Esc Back")
    expect(live.frame).not.toContain("Enter Measure")
    expect(live.frame).not.toContain("Degraded")

    const paused = await show("agent-paused", width, height, 1, async () => Response.json(healthy), async ({ state }) => {
      state.start()
      await flush()
      state.pause()
    })
    expect(paused.frame).toContain("PAUSED")
    expect(paused.frame).toContain("Automatic sampling paused")
    expect(paused.frame).toContain("742 MiB")

    const degraded = await show(
      "agent-degraded",
      width,
      height,
      1,
      async () =>
        Response.json({
          ...healthy,
          scope: "server-process",
          source: "process-rss",
          boundary: "Server process only.",
          metrics: { current: 78 * 1024 * 1024 },
          events: {},
          pressure: {},
          reason: "cgroup-not-exclusive",
        }),
      async ({ state }) => {
        state.start()
        await flush()
      },
    )
    expect(degraded.frame).toContain("Server process")
    expect(degraded.frame).toContain("Degraded")
    expect(flat(degraded.frame)).toContain("unrelated processes")
    expect(degraded.frame).toContain("—")
    expect(degraded.frame).toContain("78 MiB")

    let releaseLoading: ((value: Response) => void) | undefined
    const loading = await show(
      "agent-loading",
      width,
      height,
      1,
      () =>
        new Promise<Response>((resolve) => {
          releaseLoading = resolve
        }),
      async ({ state }) => {
        state.start()
        await flush()
      },
    )
    releaseLoading!(Response.json(healthy))
    expect(loading.frame).toContain("Connecting…")
    expect(loading.frame).toContain("Reading the first sample…")
    expect(loading.frame).not.toContain("0 B")

    const missing = await show("agent-missing", width, height, 1, async () => Response.json({}, { status: 404 }), async ({ state }) => {
      state.start()
      await flush()
    })
    expect(missing.frame).toContain("ERROR")
    expect(missing.frame).toContain("This server does not expose agent stats")
    expect(missing.frame).toContain("Automatic sampling stopped")
    expect(missing.frame).not.toContain("keeps retrying")

    const failure = await show("agent-error", width, height, 1, async () => Response.json({}, { status: 500 }), async ({ state }) => {
      state.start()
      await flush()
    })
    expect(failure.frame).toContain("Unable to read agent stats. Retrying")
    expect(failure.frame).toContain("keeps retrying")

    const help = await show("agent-help", width, height, 1, async () => Response.json(healthy), async ({ state }) => {
      state.start()
      await flush()
    })
    expect(help.frame).toContain("Help · Agent Stats")
    expect(flat(help.frame)).toContain("Kernel peak")
    expect(flat(help.frame)).toContain("Logical size")
    expect(flat(help.frame)).toContain("sensitive paths")
    expect(help.frame).toContain("Close help")

    const mcp = await show(
      "mcp-live",
      width,
      height,
      2,
      async () =>
        Response.json({
          schemaVersion: 1,
          location: "Home",
          offset: 0,
          limit: 16,
          total: 1,
          rows: [
            {
              key: "notes",
              label: longName,
              scope: "global",
              location: "Home",
              state: "connected",
              memory: { status: "available", source: "container-cgroup-v2", observedAt: "2026-11-22T12:00:00.000Z", bytes: 82 * 1024 * 1024 },
            },
          ],
        }),
      async ({ mcp: controller }) => {
        controller.start()
        await flush()
      },
    )
    expect(mcp.frame).toContain("1–3 Tabs · ↑↓ Select · n/p Page · Space Pause")
    expect(mcp.frame).not.toContain("Enter Measure")
    expect(mcp.frame).not.toContain("Agent service")
    expect(mcp.frame).toContain("LIVE · MCP")
    expect(mcp.frame).toContain("Connected")
    expect(mcp.frame).toContain("Container cgroup v2")
    expect(flat(mcp.frame)).toContain("…")
    expect(flat(mcp.frame)).toContain("82 MiB")

    const mcpDegraded = await show(
      "mcp-degraded",
      width,
      height,
      2,
      async () =>
        Response.json({
          schemaVersion: 1,
          location: "Home",
          offset: 0,
          limit: 16,
          total: 1,
          rows: [
            {
              key: "remote",
              label: "Remote Search",
              scope: "local",
              location: "Fixture",
              state: "degraded",
              reason: "connection-failed",
              memory: { status: "unavailable", observedAt: "2026-11-22T12:00:00.000Z", reason: "engine-unavailable" },
            },
          ],
        }),
      async ({ mcp: controller }) => {
        controller.start()
        await flush()
      },
    )
    expect(mcpDegraded.frame).toContain("Degraded")
    expect(mcpDegraded.frame).toContain("—")
    expect(mcpDegraded.frame).toContain("Memory unavailable")
    expect(flat(mcpDegraded.frame)).toContain("Engine could not be reached")
    expect(mcpDegraded.frame).toContain("connection-failed")

    const mcpEmpty = await show(
      "mcp-empty",
      width,
      height,
      2,
      async () => Response.json({ schemaVersion: 1, location: "Home", offset: 0, limit: 16, total: 0, rows: [] }),
      async ({ mcp: controller }) => {
        controller.start()
        await flush()
      },
    )
    expect(mcpEmpty.frame).toContain("No visible MCP instances")

    const mcpPartial = await show(
      "mcp-partial",
      width,
      height,
      2,
      async () => Response.json({ schemaVersion: 1, location: "Home", offset: 0, limit: 16, total: 0, rows: [], reason: "registry-unavailable" }),
      async ({ mcp: controller }) => {
        controller.start()
        await flush()
      },
    )
    expect(mcpPartial.frame).toContain("MCP registry unavailable")
    expect(mcpPartial.frame).not.toContain("0 B")

    const projects = await show(
      "projects-live",
      width,
      height,
      3,
      async (path) =>
        path.includes("/measure")
          ? Response.json({
              status: "measured",
              observedAt: "2026-11-22T12:00:04.000Z",
              durationMs: 1200,
              coverage: "partial",
              logicalBytes: 4096,
              files: 3,
              directories: 1,
              entriesVisited: 8,
              reason: "time-limit",
            })
          : Response.json({
              items: [
                { projectKey: "alpha", label: longName },
                { projectKey: "beta", label: "demo" },
              ],
              offset: 0,
              limit: 32,
              total: 2,
              effectiveProjectKey: "alpha",
            }),
      async ({ projects: controller }) => {
        controller.start()
        await flush()
        await controller.measure()
      },
    )
    expect(projects.frame).toContain("ON DEMAND")
    expect(projects.frame).toContain("1–3 Tabs · ↑↓ Select · Enter Measure · n/p Page")
    expect(projects.frame).not.toContain("Space Pause")
    expect(projects.frame).not.toContain("Agent service")
    expect(projects.frame).toContain("Partial")
    expect(projects.frame).toContain("Logical size")
    expect(flat(projects.frame)).toContain("Logical size")
    expect(flat(projects.frame)).toContain("KiB")
    expect(projects.frame).toContain("Coverage: time-limit")
    expect(projects.frame).toContain("Session")
    expect(projects.frame).toContain("…")
    expect(projects.calls.filter((call) => call.startsWith("POST"))).toHaveLength(1)

    const projectsEmpty = await show(
      "projects-empty",
      width,
      height,
      3,
      async () => Response.json({ items: [], offset: 0, limit: 32, total: 0 }),
      async ({ projects: controller }) => {
        controller.start()
        await flush()
      },
    )
    expect(projectsEmpty.frame).toContain("No registered projects")
    expect(projectsEmpty.calls.some((call) => call.startsWith("POST"))).toBe(false)

    let releaseProjects: ((value: Response) => void) | undefined
    const projectsLoading = await show(
      "projects-loading",
      width,
      height,
      3,
      () =>
        new Promise<Response>((resolve) => {
          releaseProjects = resolve
        }),
      async ({ projects: controller }) => {
        controller.start()
        await flush()
      },
    )
    releaseProjects!(Response.json({ items: [], offset: 0, limit: 32, total: 0 }))
    expect(projectsLoading.frame).toContain("Loading project list…")
  })
}

test("E4 keyboard and mouse stay on the active tab and leave the route", async () => {
  const calls: string[] = []
  const moves: { name: string }[] = []
  const localApi = {
    ...requestApi,
    route: {
      current: {
        name: "agent-stats",
        params: { returnRoute: { name: "session", params: { sessionID: "ses_e4" } } },
      },
      navigate(name: string) {
        moves.push({ name })
      },
    },
    request: async (path: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? "GET"} ${path.split("?")[0]}`)
      if (path.startsWith("/experimental/positronic/agent/stats")) return Response.json(healthy)
      if (path.includes("/mcp/inventory"))
        return Response.json({
          schemaVersion: 1,
          location: "Home",
          offset: 0,
          limit: 16,
          total: 2,
          rows: [
            { key: "one", label: "One", scope: "global", location: "Home", state: "connected", memory: { status: "available", source: "container-cgroup-v2", observedAt: "2026-11-22T12:00:00.000Z", bytes: 1024 } },
            { key: "two", label: "Two", scope: "local", location: "Fixture", state: "not-observed" },
          ],
        })
      if (path.includes("/measure")) return Response.json({ status: "busy" })
      return Response.json({
        items: [
          { projectKey: "alpha", label: "Alpha" },
          { projectKey: "beta", label: "Beta" },
        ],
        offset: 0,
        limit: 32,
        total: 2,
      })
    },
  } as unknown as TuiPluginApi

  function Harness() {
    const renderer = useRenderer()
    const keymap = createDefaultOpenTuiKeymap(renderer)
    const dispose = registerOpencodeKeymap(keymap, renderer, {
      keybinds: { get: () => [], gather: () => [] },
      leader_timeout: 1000,
    })
    onCleanup(dispose)
    return (
      <OpencodeKeymapProvider keymap={keymap}>
        <AgentStatsLayout api={localApi} />
      </OpencodeKeymapProvider>
    )
  }

  const app = await testRender(() => <Harness />, { width: 100, height: 30 })
  try {
    await app.renderOnce()
    await flush()
    await app.renderOnce()
    const opened = app.captureCharFrame()
    expect(opened).toContain("Memory now")
    expect(calls.filter((call) => call.includes("/mcp/"))).toHaveLength(0)
    expect(calls.filter((call) => call.includes("/projects"))).toHaveLength(0)
    const agentCalls = calls.filter((call) => call.includes("/agent/stats")).length

    app.mockInput.pressKey("2")
    await flush()
    await app.renderOnce()
    const mcp = app.captureCharFrame()
    expect(mcp).toContain("2 MCP")
    expect(mcp).toContain("One")
    expect(mcp).toContain("▸")
    expect(calls.filter((call) => call.includes("/agent/stats"))).toHaveLength(agentCalls)
    expect(calls.filter((call) => call.includes("/mcp/"))).toHaveLength(1)

    app.mockInput.pressKey(" ")
    await flush()
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("PAUSED")
    const pausedMcpCalls = calls.filter((call) => call.includes("/mcp/")).length

    app.mockInput.pressKey("3")
    await flush()
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("Alpha")
    expect(app.captureCharFrame()).toContain("Not measured")
    expect(calls.filter((call) => call.startsWith("POST"))).toHaveLength(0)
    expect(calls.filter((call) => call.includes("/mcp/"))).toHaveLength(pausedMcpCalls)

    app.mockInput.pressArrow("down")
    await flush()
    await app.renderOnce()
    expect(app.captureCharFrame().split("\n").some((line) => line.includes("▸") && line.includes("Beta"))).toBe(true)

    const row = app.captureCharFrame().split("\n").findIndex((line) => line.includes("2 MCP"))
    expect(row).toBeGreaterThanOrEqual(0)
    await app.mockMouse.click(app.captureCharFrame().split("\n")[row]!.indexOf("2 MCP"), row)
    await flush()
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("One")
    expect(calls.filter((call) => call.startsWith("POST"))).toHaveLength(0)

    app.mockInput.pressKey("1")
    await flush()
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("Memory now")

    app.mockInput.pressKey("?")
    await flush()
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("Help · Agent Stats")
    app.mockInput.pressKey("q")
    await flush()
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("Memory now")
    expect(moves).toHaveLength(0)

    app.mockInput.pressKey("q")
    await flush()
    expect(moves.map((move) => move.name)).toEqual(["session"])
  } finally {
    app.renderer.destroy()
  }
})

test("E4 escape returns to the origin route", async () => {
  const moves: string[] = []
  const localApi = {
    ...requestApi,
    route: {
      current: { name: "agent-stats", params: { returnRoute: { name: "session", params: { sessionID: "ses_e4" } } } },
      navigate(name: string) {
        moves.push(name)
      },
    },
    request: async () => Response.json(healthy),
  } as unknown as TuiPluginApi
  function Harness() {
    const renderer = useRenderer()
    const keymap = createDefaultOpenTuiKeymap(renderer)
    const dispose = registerOpencodeKeymap(keymap, renderer, {
      keybinds: { get: () => [], gather: () => [] },
      leader_timeout: 1000,
    })
    onCleanup(dispose)
    return (
      <OpencodeKeymapProvider keymap={keymap}>
        <AgentStatsLayout api={localApi} />
      </OpencodeKeymapProvider>
    )
  }
  const app = await testRender(() => <Harness />, { width: 100, height: 30 })
  try {
    await app.renderOnce()
    await flush()
    await app.renderOnce()
    app.mockInput.pressKey("?")
    await flush()
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("Help · Agent Stats")
    app.mockInput.pressEscape()
    await Bun.sleep(50)
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("Memory now")
    expect(moves).toEqual([])
    app.mockInput.pressEscape()
    await Bun.sleep(50)
    expect(moves).toEqual(["session"])
  } finally {
    app.renderer.destroy()
  }
})

test("E4 a server without the endpoints stays closable and does not keep polling", async () => {
  const calls: string[] = []
  const moves: string[] = []
  const localApi = {
    ...requestApi,
    route: {
      current: { name: "agent-stats", params: { returnRoute: { name: "home" } } },
      navigate(name: string) {
        moves.push(name)
      },
    },
    request: async (path: string) => {
      calls.push(path.split("?")[0]!)
      return Response.json({ reason: "missing" }, { status: 404 })
    },
  } as unknown as TuiPluginApi
  function Harness() {
    const renderer = useRenderer()
    const keymap = createDefaultOpenTuiKeymap(renderer)
    const dispose = registerOpencodeKeymap(keymap, renderer, {
      keybinds: { get: () => [], gather: () => [] },
      leader_timeout: 1000,
    })
    onCleanup(dispose)
    return (
      <OpencodeKeymapProvider keymap={keymap}>
        <AgentStatsLayout api={localApi} />
      </OpencodeKeymapProvider>
    )
  }
  const app = await testRender(() => <Harness />, { width: 100, height: 30 })
  try {
    await app.renderOnce()
    await flush()
    await app.renderOnce()
    const frame = app.captureCharFrame()
    keep("agent-incompatible-100x30", frame)
    expect(frame).toContain("This server does not expose agent stats")
    expect(frame).toContain("Automatic sampling stopped")
    expect(calls).toEqual(["/experimental/positronic/agent/stats"])
    app.mockInput.pressKey("2")
    await flush()
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("MCP inventory is not supported")
    app.mockInput.pressKey("3")
    await flush()
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("Project inventory is not supported")
    expect(calls.filter((path) => path.includes("/mcp/"))).toHaveLength(1)
    expect(calls.filter((path) => path.includes("/projects"))).toHaveLength(1)
    app.mockInput.pressKey("q")
    await flush()
    expect(moves).toEqual(["home"])
  } finally {
    app.renderer.destroy()
  }
})
