import { Server } from "@modelcontextprotocol/sdk/server/index.js"
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js"
import { CallToolRequestSchema } from "@modelcontextprotocol/sdk/types.js"

const server = new Server({ name: "stdio-cancel", version: "1" }, { capabilities: { tools: {}, logging: {} } })
server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
  if (request.params.name === "fast") return { content: [{ type: "text", text: String(process.pid) }] }
  await server.notification({ method: "notifications/message", params: { level: "info", data: "started" } })
  await new Promise<void>((resolve) => extra.signal.addEventListener("abort", () => { resolve() }, { once: true }))
  await server.notification({ method: "notifications/message", params: { level: "info", data: "cancelled" } })
  return { content: [] }
})
await server.connect(new StdioServerTransport())
