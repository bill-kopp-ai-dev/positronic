import { expect, test } from "bun:test"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { ManagedMcpApi } from "../../../src/feature-plugins/positronic/mcp/managed-api"

test("MCP management sends the operator credential only in the mutation header", async () => {
  const calls: { path: string; init?: RequestInit }[] = []
  const api = {
    request: async (path: string, init?: RequestInit) => {
      calls.push({ path, init })
      return Response.json({ servers: [], statuses: {} })
    },
  } as unknown as TuiPluginApi
  await ManagedMcpApi.installed(api)
  await ManagedMcpApi.command(api, { action: "activate", id: "notes", activated: true, revision: 1 }, "private-operator-token")
  await ManagedMcpApi.command(api, { action: "discover", id: "notes", projectRoot: "/projects/one", network: "none", mounts: [] }, "private-operator-token")
  await ManagedMcpApi.command(api, { action: "browse-path", directory: "/projects/one" }, "private-operator-token")
  expect(calls[0]?.path).toBe("/experimental/positronic/mcp/installed")
  expect(calls[1]?.path).toBe("/experimental/positronic/mcp/managed/command")
  expect(calls[1]?.init?.headers).toEqual({ "content-type": "application/json", "x-positronic-operator": "private-operator-token" })
  expect(JSON.parse(String(calls[2]?.init?.body))).toEqual({ action: "discover", id: "notes", projectRoot: "/projects/one", network: "none", mounts: [] })
  expect(JSON.parse(String(calls[3]?.init?.body))).toEqual({ action: "browse-path", directory: "/projects/one" })
  expect(calls.slice(2).map((call) => call.init?.headers)).toEqual([calls[1]?.init?.headers, calls[1]?.init?.headers])
  expect(JSON.stringify(calls.map((call) => call.path))).not.toContain("private-operator-token")
})
