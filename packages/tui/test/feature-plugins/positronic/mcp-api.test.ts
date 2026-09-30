import { expect, test } from "bun:test"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { McpApi } from "../../../src/feature-plugins/positronic/mcp/api"

test("OCI reference crosses the read-only HTTP payload intact", async () => {
  const calls: { path: string; init?: RequestInit }[] = []
  const api = {
    request: async (path: string, init?: RequestInit) => {
      calls.push({ path, init })
      return new Response(JSON.stringify({ ref: "ok", digest: "a".repeat(64) }), { status: 200 })
    },
  } as unknown as TuiPluginApi
  const reference = `registry.example.com:5000/team/catalog@sha256:${"a".repeat(64)}`
  await McpApi.catalog(api, reference)
  expect(calls[0]?.path).toBe("/experimental/positronic/mcp/catalog/show")
  expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({ reference })
  expect(calls[0]?.init?.method).toBe("POST")
})
