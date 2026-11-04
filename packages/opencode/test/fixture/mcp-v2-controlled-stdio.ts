import { appendFile } from "node:fs/promises"
import { Server } from "@modelcontextprotocol/sdk/server/index.js"
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js"
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js"

const record = (event: string) =>
  appendFile(process.argv[2]!, `${JSON.stringify({ event, pid: process.pid, time: Date.now() })}\n`)
const server = new Server({ name: "v2-controlled", version: "1" }, { capabilities: { tools: {} } })
server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "echo",
      inputSchema: {
        type: "object",
        properties: { text: { type: "string" } },
        required: ["text"],
        additionalProperties: false,
      },
      outputSchema: {
        type: "object",
        properties: { text: { type: "string" } },
        required: ["text"],
        additionalProperties: false,
      },
    },
  ],
}))
server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
  const text = request.params.arguments?.text
  if (text === "idle" || text === "progress") {
    const timer =
      text === "progress"
        ? setInterval(() => {
            void server.notification({
              method: "notifications/progress",
              params: {
                progressToken: request.params._meta!.progressToken!,
                progress: 1,
              },
            })
          }, 10)
        : undefined
    const cancelled = new Promise<void>((resolve) => {
      extra.signal.addEventListener(
        "abort",
        () => {
          clearInterval(timer)
          resolve()
        },
        { once: true },
      )
    })
    await record("started")
    await cancelled
    await record("cancelled")
    return { content: [], structuredContent: { text: "cancelled" } }
  }
  await record("call")
  if (text === "error") return { isError: true, content: [], structuredContent: { diagnostic: "synthetic error" } }
  if (text === "invalid-output") return { content: [], structuredContent: { text: 123 } }
  return { content: [{ type: "text", text: String(text) }], structuredContent: { text: String(text) } }
})
await server.connect(new StdioServerTransport())
