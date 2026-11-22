import { expect, test } from "bun:test"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createAgentStatsController } from "../../../src/feature-plugins/positronic/agent-stats/controller"
import type { AgentStatsSnapshot } from "../../../src/feature-plugins/positronic/agent-stats/api"

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

function snapshot(overrides: Partial<AgentStatsSnapshot> = {}): AgentStatsSnapshot {
  return {
    schemaVersion: 1,
    observedAt: "2026-11-22T12:00:00.000Z",
    generation: "gen-a",
    scope: "agent-service",
    source: "cgroup-v2",
    boundary: "Service group of the agent only; the TUI runs outside this group.",
    metrics: { current: 742 * 1024 * 1024, peak: 918 * 1024 * 1024, anon: 612 * 1024 * 1024 },
    events: { high: 0, max: 0, oom: 0, oomKill: 0 },
    pressure: { someAvg10: 0, fullAvg10: 0 },
    ...overrides,
  }
}

function harness(responses: Array<() => Response | Promise<Response>>) {
  let clock = 0
  let calls = 0
  const timers: (() => void)[] = []
  const api = {
    request: async () => {
      const next = responses[Math.min(calls, responses.length - 1)]!
      calls++
      return next()
    },
  } as unknown as TuiPluginApi
  const controller = createAgentStatsController(api, {
    intervalMs: 2000,
    backoffMs: 30000,
    now: () => clock,
    rss: () => 42 * 1024 * 1024,
    setTimer: (fn) => {
      timers.push(fn)
      return timers.length - 1
    },
    clearTimer: (handle) => {
      timers[handle as number] = undefined as never
    },
  })
  return {
    api,
    controller,
    calls: () => calls,
    advance: (ms: number) => {
      clock += ms
    },
    pendingTimers: () => timers.filter((timer) => timer !== undefined),
    fire: async () => {
      const timer = timers.pop()
      timer?.()
      await flush()
    },
  }
}

test("the panel never asks for metrics before it is opened", () => {
  const fixture = harness([() => Response.json(snapshot())])
  expect(fixture.calls()).toBe(0)
  expect(fixture.controller.snapshot()).toBeUndefined()
})

test("one sample is published per tick and the next tick follows the previous one", async () => {
  const fixture = harness([() => Response.json(snapshot())])
  fixture.controller.start()
  await flush()
  expect(fixture.calls()).toBe(1)
  expect(fixture.controller.snapshot()?.metrics.current).toBe(742 * 1024 * 1024)
  expect(fixture.pendingTimers()).toHaveLength(1)

  await fixture.fire()
  expect(fixture.calls()).toBe(2)
  expect(fixture.controller.series()).toHaveLength(2)
})

test("a failed sample keeps the last reading and marks it stale", async () => {
  let mode: "ok" | "fail" = "ok"
  const fixture = harness([
    () => (mode === "ok" ? Response.json(snapshot()) : Response.json({ reason: "io" }, { status: 500 })),
  ])
  fixture.controller.start()
  await flush()
  mode = "fail"
  await fixture.fire()
  expect(fixture.controller.stale()).toBe(true)
  expect(fixture.controller.error()).toBe("Unable to read agent stats. Retrying")
  expect(fixture.controller.snapshot()?.metrics.current).toBe(742 * 1024 * 1024)
  expect(fixture.controller.series()).toHaveLength(1)
})

test("event counters are compared with the first valid read of the generation", async () => {
  const fixture = harness([
    () => Response.json(snapshot({ events: { high: 5, max: 0, oom: 0, oomKill: 0 } })),
    () => Response.json(snapshot({ events: { high: 9, max: 0, oom: 0, oomKill: 0 } })),
  ])
  fixture.controller.start()
  await flush()
  expect(fixture.controller.eventDelta().high).toBe(0)
  await fixture.fire()
  expect(fixture.controller.eventDelta().high).toBe(4)
})

test("a generation change clears the series, the maximum and the event baseline", async () => {
  const fixture = harness([
    () => Response.json(snapshot({ generation: "gen-a", events: { high: 5, max: 0, oom: 0, oomKill: 0 } })),
    () => Response.json(snapshot({ generation: "gen-b", events: { high: 2, max: 0, oom: 0, oomKill: 0 } })),
  ])
  fixture.controller.start()
  await flush()
  await fixture.fire()
  expect(fixture.controller.generation()).toBe("gen-b")
  expect(fixture.controller.series()).toHaveLength(1)
  expect(fixture.controller.eventDelta().high).toBe(0)
})

test("a paused panel stops the automatic sampling and adds no invented point", async () => {
  const fixture = harness([() => Response.json(snapshot())])
  fixture.controller.start()
  await flush()
  fixture.controller.pause()
  expect(fixture.pendingTimers()).toHaveLength(0)
  await fixture.fire()
  expect(fixture.calls()).toBe(1)
  expect(fixture.controller.series()).toHaveLength(1)
  fixture.controller.resume()
  await flush()
  expect(fixture.calls()).toBe(2)
  expect(fixture.controller.series()).toHaveLength(2)
})

test("a response that arrives after the panel closed is discarded", async () => {
  let resolveRequest: ((value: Response) => void) | undefined
  const api = {
    request: () =>
      new Promise<Response>((resolve) => {
        resolveRequest = resolve
      }),
  } as unknown as TuiPluginApi
  const controller = createAgentStatsController(api, { now: () => 0, rss: () => undefined })
  controller.start()
  controller.stop()
  resolveRequest!(Response.json(snapshot()))
  await flush()
  expect(controller.snapshot()).toBeUndefined()
  expect(controller.series()).toHaveLength(0)
})

test("a missing endpoint, a refused credential and an unreadable payload stop automatic sampling", async () => {
  for (const [status, reason, message] of [
    [404, "missing", "This server does not expose agent stats"],
    [401, "unauthorized", "Authentication required for agent stats"],
    [403, "forbidden", "This credential cannot read agent stats"],
  ] as const) {
    const fixture = harness([() => Response.json({ reason }, { status })])
    fixture.controller.start()
    await flush()
    expect(fixture.controller.terminal()).toBe(true)
    expect(fixture.controller.error()).toBe(message)
    expect(fixture.pendingTimers()).toHaveLength(0)
    expect(fixture.calls()).toBe(1)
    fixture.controller.stop()
  }
})

test("pausing aborts an in-flight sample and does not publish it later", async () => {
  let resolveRequest: ((value: Response) => void) | undefined
  const fixture = harness([
    () =>
      new Promise<Response>((resolve) => {
        resolveRequest = resolve
      }),
  ])
  fixture.controller.start()
  await flush()
  fixture.controller.pause()
  resolveRequest!(Response.json(snapshot()))
  await flush()
  expect(fixture.calls()).toBe(1)
  expect(fixture.controller.snapshot()).toBeUndefined()
  expect(fixture.controller.paused()).toBe(true)
  expect(fixture.pendingTimers()).toHaveLength(0)
})

test("leaving the tab suspends sampling and returning resumes it unless the operator paused", async () => {
  const fixture = harness([() => Response.json(snapshot())])
  fixture.controller.start()
  await flush()
  fixture.controller.hold()
  await fixture.fire()
  expect(fixture.calls()).toBe(1)
  fixture.controller.release()
  await flush()
  expect(fixture.calls()).toBe(2)

  fixture.controller.pause()
  fixture.controller.hold()
  fixture.controller.release()
  await flush()
  expect(fixture.calls()).toBe(2)
  expect(fixture.controller.paused()).toBe(true)
  fixture.controller.resume()
  await flush()
  expect(fixture.calls()).toBe(3)
})

test("reopening the panel discards a response from the previous opening", async () => {
  const pending: ((value: Response) => void)[] = []
  const api = {
    request: () =>
      new Promise<Response>((resolve) => {
        pending.push(resolve)
      }),
  } as unknown as TuiPluginApi
  const first = createAgentStatsController(api, { now: () => 0, rss: () => undefined })
  first.start()
  await flush()
  first.stop()
  const second = createAgentStatsController(api, { now: () => 0, rss: () => undefined })
  second.start()
  await flush()
  pending[0]!(Response.json(snapshot({ generation: "old" })))
  await flush()
  expect(second.snapshot()).toBeUndefined()
  pending[1]!(Response.json(snapshot({ generation: "new" })))
  await flush()
  expect(second.snapshot()?.generation).toBe("new")
  second.stop()
})

test("the local client memory is reported apart from the measured group", async () => {
  const fixture = harness([() => Response.json(snapshot())])
  fixture.controller.start()
  await flush()
  expect(fixture.controller.tuiRss()).toBe(42 * 1024 * 1024)
})
