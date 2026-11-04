import { Server } from "@modelcontextprotocol/sdk/server/index.js"
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js"
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js"
const server = new Server({ name: "v2-fixture", version: "1" }, { capabilities: { tools: {} } })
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
    },
  ],
}))
server.setRequestHandler(CallToolRequestSchema, async (request) => ({
  isError: request.params.arguments?.text === "error",
  content:
    request.params.arguments?.text === "attachments"
      ? [
          { type: "image", mimeType: "image/png", data: "AAAA" },
          {
            type: "resource",
            resource: { uri: "fixture:///data", mimeType: "application/octet-stream", blob: "AQID" },
          },
        ]
      : [{ type: "text", text: String(request.params.arguments?.text) }],
  structuredContent: { text: String(request.params.arguments?.text) },
}))
await server.connect(new StdioServerTransport())
