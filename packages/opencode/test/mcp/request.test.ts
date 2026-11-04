import { expect, test } from "bun:test"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js"
import { Server } from "@modelcontextprotocol/sdk/server/index.js"
import { CallToolRequestSchema } from "@modelcontextprotocol/sdk/types.js"
import { McpCatalog } from "@/mcp/catalog"
import { RequestPolicy } from "@positronic/mcp-docker/request-policy"

test("abort cancels a request cooperatively, records uncertainty and preserves the connection", async () => {
  const started = Promise.withResolvers<void>()
  const cancelled = Promise.withResolvers<void>()
  const server = new Server({ name: "cancel", version: "1" }, { capabilities: { tools: {} } })
  const counts: string[] = []
  server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
    counts.push(request.params.name)
    if (request.params.name === "fast") return { content: [] }
    started.resolve()
    await new Promise<void>((resolve) => extra.signal.addEventListener("abort", () => {
      cancelled.resolve()
      resolve()
    }, { once: true }))
    return { content: [] }
  })
  const client = new Client({ name: "test", version: "1" })
  const pair = InMemoryTransport.createLinkedPair()
  await Promise.all([client.connect(pair[0]), server.connect(pair[1])])
  const controller = new AbortController()
  const results: string[] = []
  try {
    const call = McpCatalog.callTool({ name: "slow", inputSchema: { type: "object" } }, client, {},
      controller.signal, { idleMs: 5_000, totalMs: 10_000 }, async (result) => { results.push(result) })
    const rejected = call.then(() => undefined, (error: unknown) => error)
    await started.promise
    controller.abort()
    expect(await rejected).toBeInstanceOf(Error)
    expect(await rejected).toHaveProperty("message", expect.stringContaining("reconcile server state"))
    await cancelled.promise
    expect(results).toEqual(["uncertain"])
    expect(await McpCatalog.callTool({ name: "fast", inputSchema: { type: "object" } }, client, {},
      undefined, { idleMs: 1_000, totalMs: 2_000 })).toMatchObject({ content: [] })
    expect(counts).toEqual(["slow", "fast"])
  } finally {
    await Promise.all([client.close(), server.close()])
  }
})

test("progress resets inactivity but cannot extend the total deadline", async () => {
  const server = new Server({ name: "progress", version: "1" }, { capabilities: { tools: {} } })
  const cancelled = Promise.withResolvers<void>()
  server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
    const timer = setInterval(() => {
      void server.notification({ method: "notifications/progress", params: {
        progressToken: request.params._meta!.progressToken!, progress: 1,
      } })
    }, 10)
    await new Promise<void>((resolve) => extra.signal.addEventListener("abort", () => {
      clearInterval(timer)
      cancelled.resolve()
      resolve()
    }, { once: true }))
    return { content: [] }
  })
  const client = new Client({ name: "test", version: "1" })
  const pair = InMemoryTransport.createLinkedPair()
  await Promise.all([client.connect(pair[0]), server.connect(pair[1])])
  try {
    await expect(McpCatalog.callTool({ name: "research", inputSchema: { type: "object" } }, client, {},
      undefined, { idleMs: 100, totalMs: 250 })).rejects.toThrow("uncertain")
    await cancelled.promise
  } finally {
    await Promise.all([client.close(), server.close()])
  }
})

test("server and tool profiles override defaults without shortening long research jobs", () => {
  expect(RequestPolicy.deadline("tool").totalMs).toBe(3_600_000)
  expect(RequestPolicy.deadline("tool", { tool: { idleMs: 10, totalMs: 20 }, tools: {
    research: { idleMs: 30, totalMs: 40 },
  } }, 5, "research")).toEqual({ idleMs: 30, totalMs: 40 })
  expect(RequestPolicy.deadline("read", undefined, 600_000)).toEqual({ idleMs: 600_000, totalMs: 600_000 })
})
