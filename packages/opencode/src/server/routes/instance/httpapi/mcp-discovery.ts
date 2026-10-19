import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js"

export async function discoverManagedTools(command: readonly string[]): Promise<{
  tools: { name: string; description?: string }[]
  error?: string
}> {
  const client = new Client({ name: "positronic-mcp-inspector", version: "0.1.0" })
  // Container diagnostics must not write over the interactive terminal.
  const transport = new StdioClientTransport({ command: command[0]!, args: [...command.slice(1)], stderr: "ignore" })
  try {
    return await client.connect(transport).then(async () => ({
      tools: (await client.listTools()).tools.map((tool) => ({ name: tool.name, description: tool.description })),
    })).catch(() => ({ tools: [], error: "Could not list tools. Check the image, mounts and network, then try again." }))
  } finally { await client.close().catch(() => {}) }
}
