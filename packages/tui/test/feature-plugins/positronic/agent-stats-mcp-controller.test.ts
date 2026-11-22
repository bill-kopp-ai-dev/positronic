import { expect, test } from "bun:test"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createAgentStatsController } from "../../../src/feature-plugins/positronic/agent-stats/controller"
import type { AgentStatsSnapshot } from "../../../src/feature-plugins/positronic/agent-stats/api"
import { createMcpStatsController } from "../../../src/feature-plugins/positronic/agent-stats/mcp-controller"
import type { McpInventoryPage } from "../../../src/feature-plugins/positronic/agent-stats/mcp-api"

const flush = () => new Promise((resolve) => setTimeout(resolve, 20))

function page(offset: number, key: string): McpInventoryPage {
  return {
    schemaVersion: 1,
    location: "Home",
    rows: [{ key, label: key, scope: "global", location: "Home", state: "connected" }],
    offset,
    limit: 16,
    total: 32,
  }
}

test("opening MCP polls only its read endpoint and stopping discards the late response", async () => {
  let resolveFirst: ((response: Response) => void) | undefined
  const requests: string[] = []
  const api = {
    request: (path: string) => {
      requests.push(path)
      if (requests.length === 1) return new Promise<Response>((resolve) => { resolveFirst = resolve })
      return Promise.resolve(Response.json(page(0, "fresh")))
    },
  } as unknown as TuiPluginApi
  const controller = createMcpStatsController(api)

  controller.start()
  await flush()
  expect(requests).toEqual(["/experimental/positronic/mcp/inventory?offset=0&limit=16"])
  controller.stop()
  controller.start()
  await flush()
  expect(controller.page()?.rows[0]?.key).toBe("fresh")

  resolveFirst!(Response.json(page(0, "stale")))
  await flush()
  expect(controller.page()?.rows[0]?.key).toBe("fresh")
  expect(requests).toHaveLength(2)
  controller.stop()
})

test("a page change cancels and discards a late response from the previous page", async () => {
  let resolveOldPage: ((response: Response) => void) | undefined
  let calls = 0
  const api = {
    request: () => {
      calls++
      if (calls === 2) return new Promise<Response>((resolve) => { resolveOldPage = resolve })
      return Promise.resolve(Response.json(page(calls === 1 ? 0 : 16, calls === 1 ? "first" : "second")))
    },
  } as unknown as TuiPluginApi
  const controller = createMcpStatsController(api)

  controller.start()
  await flush()
  controller.refreshNow()
  await flush()
  controller.nextPage()
  await flush()
  expect(controller.page()?.offset).toBe(16)
  expect(controller.page()?.rows[0]?.key).toBe("second")

  resolveOldPage!(Response.json(page(0, "stale")))
  await flush()
  expect(controller.page()?.offset).toBe(16)
  expect(controller.page()?.rows[0]?.key).toBe("second")
  expect(calls).toBe(3)
  controller.stop()
})

test("a missing MCP endpoint does not schedule another read", async () => {
  let calls = 0
  const api = {
    request: async () => {
      calls++
      return Response.json({ reason: "missing" }, { status: 404 })
    },
  } as unknown as TuiPluginApi
  const timers: (() => void)[] = []
  const controller = createMcpStatsController(api, {
    setTimer: (fn) => {
      timers.push(fn)
      return timers.length
    },
    clearTimer: () => {},
  })
  controller.start()
  await flush()
  expect(controller.error()).toBe("MCP inventory is not supported by this server")
  expect(timers).toHaveLength(0)
  expect(calls).toBe(1)
  controller.stop()
})

test("pausing the MCP tab drops the in-flight read and the next tick", async () => {
  let resolveRequest: ((value: Response) => void) | undefined
  let calls = 0
  const api = {
    request: () => {
      calls++
      return new Promise<Response>((resolve) => {
        resolveRequest = resolve
      })
    },
  } as unknown as TuiPluginApi
  const controller = createMcpStatsController(api)
  controller.start()
  await flush()
  controller.pause()
  resolveRequest!(Response.json(page(0, "late")))
  await flush()
  expect(controller.page()).toBeUndefined()
  expect(controller.paused()).toBe(true)
  expect(calls).toBe(1)
  controller.stop()
})

test("an MCP read error does not replace the Agent tab snapshot", async () => {
  const home = await mkdtemp(join(tmpdir(), "positronic-agent-stats-mcp-isolation-"))
  const previous = process.env.POSITRONIC_HOME
  process.env.POSITRONIC_HOME = home
  const requests: string[] = []
  const api = {
    request: async (path: string) => {
      requests.push(path)
      if (path === "/experimental/positronic/agent/stats")
        return Response.json({
          schemaVersion: 1,
          observedAt: "2026-11-22T12:00:00.000Z",
          generation: "agent-generation",
          scope: "server-process",
          source: "process-rss",
          boundary: "Agent server process only",
          metrics: { current: 1024 },
          events: {},
          pressure: {},
        } satisfies AgentStatsSnapshot)
      return Response.json({}, { status: 500 })
    },
  } as unknown as TuiPluginApi
  const agent = createAgentStatsController(api, { now: () => 0, rss: () => undefined })
  const mcp = createMcpStatsController(api)

  try {
    agent.start()
    await flush()
    mcp.start()
    await flush()
    expect(mcp.error()).toBe("Unable to read MCP status")
    expect(agent.snapshot()?.generation).toBe("agent-generation")
    expect(agent.series()).toEqual([{ at: 0, bytes: 1024 }])
    expect(requests).toEqual([
      "/experimental/positronic/agent/stats",
      "/experimental/positronic/mcp/inventory?offset=0&limit=16",
    ])
  } finally {
    agent.stop()
    mcp.stop()
    if (previous === undefined) delete process.env.POSITRONIC_HOME
    else process.env.POSITRONIC_HOME = previous
    await rm(home, { recursive: true, force: true })
  }
})
