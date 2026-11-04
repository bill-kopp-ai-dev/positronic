import { expect, test } from "bun:test"
import { createServer } from "node:http"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js"
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js"
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js"
import { Server } from "@modelcontextprotocol/sdk/server/index.js"
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js"
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js"
import { CallToolRequestSchema, LoggingMessageNotificationSchema } from "@modelcontextprotocol/sdk/types.js"
import { McpCatalog } from "@/mcp/catalog"

async function cancelAndReuse(client: Client) {
  const started = Promise.withResolvers<void>()
  const cancelled = Promise.withResolvers<void>()
  client.setNotificationHandler(LoggingMessageNotificationSchema, (message) => {
    if (message.params.data === "started") started.resolve()
    if (message.params.data === "cancelled") cancelled.resolve()
  })
  const controller = new AbortController()
  const before = await client.callTool({ name: "fast" })
  const call = McpCatalog.callTool({ name: "slow", inputSchema: { type: "object" } }, client, {},
    controller.signal, { idleMs: 5_000, totalMs: 10_000 })
  const rejected = call.then(() => undefined, (error: unknown) => error)
  await started.promise
  controller.abort()
  expect(await rejected).toBeInstanceOf(Error)
  expect(await rejected).toHaveProperty("message", expect.stringContaining("uncertain"))
  await cancelled.promise
  expect(await client.callTool({ name: "fast" })).toEqual(before)
}

test("stdio delivers cooperative cancellation and preserves the server process", async () => {
  const client = new Client({ name: "test", version: "1" })
  await client.connect(new StdioClientTransport({ command: process.execPath,
    args: [new URL("../fixture/mcp-cancellation.ts", import.meta.url).pathname], stderr: "pipe" }))
  try {
    await cancelAndReuse(client)
  } finally {
    await client.close()
  }
})

for (const mode of ["streamable-http", "sse"] as const) {
  test(`${mode} delivers cooperative cancellation and preserves the session`, async () => {
    const protocol = new Server({ name: "http-cancel", version: "1" }, { capabilities: { tools: {}, logging: {} } })
    protocol.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
      if (request.params.name === "fast") return { content: [{ type: "text", text: "same-session" }] }
      await protocol.notification({ method: "notifications/message", params: { level: "info", data: "started" } })
      await new Promise<void>((resolve) => extra.signal.addEventListener("abort", () => { resolve() }, { once: true }))
      await protocol.notification({ method: "notifications/message", params: { level: "info", data: "cancelled" } })
      return { content: [] }
    })
    const httpTransport = new StreamableHTTPServerTransport({ sessionIdGenerator: () => crypto.randomUUID(), enableJsonResponse: true })
    const sse: { transport?: SSEServerTransport } = {}
    if (mode === "streamable-http") await protocol.connect(httpTransport)
    const listener = createServer((request, response) => {
      if (mode === "streamable-http") { void httpTransport.handleRequest(request, response); return }
      if (request.method === "GET") {
        sse.transport = new SSEServerTransport("/messages", response)
        void protocol.connect(sse.transport)
        return
      }
      if (sse.transport) { void sse.transport.handlePostMessage(request, response); return }
      response.writeHead(400).end()
    })
    await new Promise<void>((resolve) => listener.listen(0, "127.0.0.1", resolve))
    const address = listener.address()
    if (!address || typeof address === "string") throw new Error("HTTP fixture has no TCP address")
    const url = new URL(`http://127.0.0.1:${address.port}/mcp`)
    const client = new Client({ name: "test", version: "1" })
    try {
      await client.connect(mode === "streamable-http" ? new StreamableHTTPClientTransport(url) : new SSEClientTransport(url))
      await cancelAndReuse(client)
    } finally {
      await Promise.all([client.close(), protocol.close()])
      listener.closeAllConnections()
      await new Promise<void>((resolve) => listener.close(() => resolve()))
    }
  }, 15_000)
}
