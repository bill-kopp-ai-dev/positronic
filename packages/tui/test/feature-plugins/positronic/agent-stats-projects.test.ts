import { expect, test } from "bun:test"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createProjectStatsController } from "../../../src/feature-plugins/positronic/agent-stats/projects-controller"

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))
const page = {
  items: [{ projectKey: "project-a", label: "Alpha" }, { projectKey: "project-b", label: "Beta" }],
  offset: 0,
  limit: 32,
  total: 2,
}

test("a server without project inventory is reported once and is distinct from auth failures", async () => {
  for (const [status, message] of [
    [404, "Project inventory is not supported by this server"],
    [401, "Authentication required"],
    [403, "This credential cannot read project inventory"],
    [500, "Unable to read project inventory"],
  ] as const) {
    let calls = 0
    const api = {
      request: async () => {
        calls++
        return Response.json({ reason: "fixture" }, { status })
      },
    } as unknown as TuiPluginApi
    const controller = createProjectStatsController(api)
    controller.start()
    await flush()
    await flush()
    expect(controller.error()).toBe(message)
    expect(controller.page()).toBeUndefined()
    expect(calls).toBe(1)
    controller.stop()
  }
})

test("Projects loads metadata only and Enter issues one explicit measurement", async () => {
  const requests: { path: string; method: string }[] = []
  const api = {
    request: async (path: string, init?: { method?: string }) => {
      requests.push({ path, method: init?.method ?? "GET" })
      return path.includes("/measure")
        ? Response.json({ status: "measured", observedAt: "2026-11-22T00:00:00.000Z", durationMs: 7, coverage: "complete", logicalBytes: 8, files: 2, directories: 1, entriesVisited: 3 })
        : Response.json(page)
    },
  } as unknown as TuiPluginApi
  const controller = createProjectStatsController(api)
  controller.start()
  await flush()
  expect(requests).toEqual([{ path: "/experimental/positronic/agent/projects?offset=0&limit=32", method: "GET" }])
  await controller.measure()
  expect(requests).toHaveLength(2)
  expect(requests[1]).toMatchObject({ path: "/experimental/positronic/agent/projects/project-a/measure", method: "POST" })
  expect(controller.measurement()).toMatchObject({ coverage: "complete", logicalBytes: 8 })
  controller.stop()
})

test("a measurement stays with the requested project after the selection changes", async () => {
  let resolveMeasurement: ((response: Response) => void) | undefined
  let measurementCalls = 0
  const api = {
    request: (path: string) => {
      if (path.includes("/measure")) {
        measurementCalls++
        return new Promise<Response>((resolve) => { resolveMeasurement = resolve })
      }
      return Promise.resolve(Response.json(page))
    },
  } as unknown as TuiPluginApi
  const controller = createProjectStatsController(api)
  controller.start()
  await flush()
  const pending = controller.measure()
  await flush()
  controller.select("project-b")
  resolveMeasurement!(Response.json({ status: "measured", observedAt: "2026-11-22T00:00:00.000Z", durationMs: 4, coverage: "complete", logicalBytes: 99, files: 1, directories: 0, entriesVisited: 1 }))
  await pending
  expect(controller.measurement()).toBeUndefined()
  expect(controller.result("project-a")?.logicalBytes).toBe(99)
  expect(measurementCalls).toBe(1)

  const late = controller.measure()
  await flush()
  controller.stop()
  resolveMeasurement!(Response.json({ status: "measured", observedAt: "2026-11-22T00:00:00.000Z", durationMs: 4, coverage: "complete", logicalBytes: 99, files: 1, directories: 0, entriesVisited: 1 }))
  await late
  expect(controller.measurement()).toBeUndefined()
})
