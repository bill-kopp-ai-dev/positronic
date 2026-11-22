import { expect, test } from "bun:test"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { readMcpInventory } from "../../../src/feature-plugins/positronic/agent-stats/mcp-api"

test("the passive inventory request reuses the local operator credential", async () => {
  const home = await mkdtemp(join(tmpdir(), "positronic-agent-stats-mcp-api-"))
  const previous = process.env.POSITRONIC_HOME
  process.env.POSITRONIC_HOME = home
  await mkdir(join(home, "mcp"), { recursive: true })
  await writeFile(join(home, "mcp", "operator.token"), `${"a".repeat(64)}\n`, { mode: 0o600 })
  let request: { path: string; options?: RequestInit } | undefined
  const api = {
    request: async (path: string, options?: RequestInit) => {
      request = { path, options }
      return Response.json({ schemaVersion: 1, location: "Home", rows: [], offset: 16, limit: 16, total: 0 })
    },
  } as unknown as TuiPluginApi

  try {
    const page = await readMcpInventory(api, 16, new AbortController().signal)
    expect(request?.path).toBe("/experimental/positronic/mcp/inventory?offset=16&limit=16")
    expect(new Headers(request?.options?.headers).get("x-positronic-operator")).toBe("a".repeat(64))
    expect(page.offset).toBe(16)
  } finally {
    if (previous === undefined) delete process.env.POSITRONIC_HOME
    else process.env.POSITRONIC_HOME = previous
    await rm(home, { recursive: true, force: true })
  }
})

test("an authority without the inventory endpoint reports an explicit compatibility error", async () => {
  const home = await mkdtemp(join(tmpdir(), "positronic-agent-stats-mcp-unsupported-"))
  const previous = process.env.POSITRONIC_HOME
  process.env.POSITRONIC_HOME = home
  const api = { request: async () => Response.json({}, { status: 404 }) } as unknown as TuiPluginApi
  try {
    await expect(readMcpInventory(api, 0, new AbortController().signal)).rejects.toThrow("not supported by this server")
  } finally {
    if (previous === undefined) delete process.env.POSITRONIC_HOME
    else process.env.POSITRONIC_HOME = previous
    await rm(home, { recursive: true, force: true })
  }
})
