import { expect, test } from "bun:test"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { ManagedMcpApi, managedDisplayState } from "../../../src/feature-plugins/positronic/mcp/managed-api"

test("MCP management sends the operator credential only in the mutation header", async () => {
  const calls: { path: string; init?: RequestInit }[] = []
  const api = {
    request: async (path: string, init?: RequestInit) => {
      calls.push({ path, init })
      return Response.json({ servers: [], statuses: {}, runtime: {} })
    },
  } as unknown as TuiPluginApi
  await ManagedMcpApi.installed(api)
  await ManagedMcpApi.command(api, { action: "activate", id: "notes", activated: true, revision: 1 }, "private-operator-token")
  await ManagedMcpApi.command(api, { action: "discover", id: "notes", projectRoot: "/projects/one", network: "none", mounts: [] }, "private-operator-token")
  await ManagedMcpApi.command(api, { action: "browse-path", directory: "/projects/one" }, "private-operator-token")
  await ManagedMcpApi.command(api, { action: "reconnect", id: "notes" }, "private-operator-token")
  expect(calls[0]?.path).toBe("/experimental/positronic/mcp/installed")
  expect(calls[1]?.path).toBe("/experimental/positronic/mcp/managed/command")
  expect(calls[1]?.init?.headers).toEqual({ "content-type": "application/json", "x-positronic-operator": "private-operator-token" })
  expect(JSON.parse(String(calls[2]?.init?.body))).toEqual({ action: "discover", id: "notes", projectRoot: "/projects/one", network: "none", mounts: [] })
  expect(JSON.parse(String(calls[3]?.init?.body))).toEqual({ action: "browse-path", directory: "/projects/one" })
  expect(JSON.parse(String(calls[4]?.init?.body))).toEqual({ action: "reconnect", id: "notes" })
  expect(calls.slice(2).map((call) => call.init?.headers)).toEqual([calls[1]?.init?.headers, calls[1]?.init?.headers, calls[1]?.init?.headers])
  expect(JSON.stringify(calls.map((call) => call.path))).not.toContain("private-operator-token")
})

test("managed Ready requires an observed connected runtime in the current context", () => {
  expect(managedDisplayState("ready", true, undefined, true)).toBe("runtime-not-started")
  expect(managedDisplayState("ready", true, { status: "degraded", cause: "generation-mismatch" }, true)).toBe("runtime-degraded")
  expect(managedDisplayState("ready", true, { status: "ready", generation: "current" }, true)).toBe("ready")
  expect(managedDisplayState("ready", true, { status: "ready" }, false)).toBe("runtime-unobserved")
  expect(managedDisplayState("pending-tools", true, { status: "ready" }, true)).toBe("pending-tools")
})
