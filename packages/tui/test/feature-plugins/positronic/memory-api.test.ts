import { expect, test } from "bun:test"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { memoryApi, RequestError } from "../../../src/feature-plugins/positronic/memory/api"
import { Fixtures } from "./__fixtures__"

test("Navigator client sends operations, settings CAS and polling through the remote request transport", async () => {
  const calls: { path: string; body?: unknown }[] = []
  const api: TuiPluginApi = {
    ...Fixtures.api,
    request: async (path, init) => {
      calls.push({ path, body: init?.body ? JSON.parse(String(init.body)) : undefined })
      return Response.json({ operationID: "remote-operation", auditFailed: true })
    },
  }
  await memoryApi.navigator(api)
  await memoryApi.operate(api, {
    action: "recreate",
    version: 3,
    target: "global",
    sourceFingerprint: "sources-r1",
    idempotencyKey: "resume-2",
    expectedRevision: "graph-r1",
    resumeOperationID: "original-operation",
    confirmation: { action: "recreate", revision: "graph-r1", acknowledgement: "RECREATE GLOBAL MEMORY" },
    budget: { maxBatches: 2, maxAnalysisCalls: 3, maxDurationMs: 1000, maxInputChars: 1000, maxOutputTokens: 1000 },
  })
  await memoryApi.operation(api, "id/with spaces")
  const saved = await memoryApi.settings(api, false, "settings-r1")
  expect(saved.auditFailed).toBeTrue()
  expect(calls).toEqual([
    { path: "/experimental/positronic/memory/navigator/status", body: undefined },
    {
      path: "/experimental/positronic/memory/graph/operate",
      body: {
        action: "recreate",
        version: 3,
        target: "global",
        sourceFingerprint: "sources-r1",
        idempotencyKey: "resume-2",
        expectedRevision: "graph-r1",
        resumeOperationID: "original-operation",
        confirmation: { action: "recreate", revision: "graph-r1", acknowledgement: "RECREATE GLOBAL MEMORY" },
        budget: { maxBatches: 2, maxAnalysisCalls: 3, maxDurationMs: 1000, maxInputChars: 1000, maxOutputTokens: 1000 },
      },
    },
    { path: "/experimental/positronic/memory/graph/operations/id%2Fwith%20spaces", body: undefined },
    {
      path: "/experimental/positronic/dream/global/settings",
      body: { version: 3, target: "global", dreamEnabled: false, expectedRevision: "settings-r1" },
    },
  ])
})

test("Navigator client preserves HTTP failures including non-JSON errors", async () => {
  for (const status of [400, 403, 404, 409, 503]) {
    const api: TuiPluginApi = {
      ...Fixtures.api,
      request: async () => Response.json({ message: "server failure" }, { status }),
    }
    await expect(memoryApi.navigator(api)).rejects.toMatchObject({ status, message: `${status}: server failure` })
  }
  const api: TuiPluginApi = {
    ...Fixtures.api,
    request: async () => new Response("unavailable", { status: 503, statusText: "Service Unavailable" }),
  }
  await expect(memoryApi.navigator(api)).rejects.toBeInstanceOf(RequestError)
  await expect(memoryApi.navigator(api)).rejects.toMatchObject({ status: 503 })
})

test("Navigator client diagnoses empty and malformed error payloads without losing the HTTP status", async () => {
  for (const payload of [null, 4, "failure", { message: 4, code: false, reason: [] }]) {
    const api: TuiPluginApi = {
      ...Fixtures.api,
      request: async () => Response.json(payload, { status: 500, statusText: "Internal Server Error" }),
    }
    await expect(memoryApi.navigator(api)).rejects.toMatchObject({ status: 500, message: "500: Internal Server Error" })
  }
})
