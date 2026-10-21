import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import type { ManagedServers } from "@positronic/mcp-docker/managed"
import { managedStdio, ManagedStdioTransport } from "@/mcp/managed-stdio"
import { withTimeout } from "@/util/timeout"

export async function discoverManagedTools(
  command: readonly string[],
  managed: ManagedServers,
): Promise<{
  tools: { name: string; description?: string }[]
  error?: string
}> {
  const client = new Client({ name: "positronic-mcp-inspector", version: "0.1.0" })
  // Container diagnostics must not write over the interactive terminal.
  const transport = managedStdio({ command: command[0]!, args: [...command.slice(1)], stderr: "ignore" }, managed)
  const result = await withTimeout(
    client.connect(transport).then(async () => {
      if (transport instanceof ManagedStdioTransport) transport.initialized()
      const tools = (await client.listTools()).tools.map((tool) => ({ name: tool.name, description: tool.description }))
      if (transport instanceof ManagedStdioTransport) await transport.ready()
      return { tools }
    }),
    30_000,
  ).catch(async (cause) => ({
    tools: [],
    error: transport instanceof ManagedStdioTransport
      ? await transport.failed(cause).then(() => transport.diagnostic, () => "MCP lifecycle audit failed")
      : "Could not list tools. Check the image, mounts and network, then try again.",
  }))
  const cleanup = await client
    .close()
    .then(() => transport.close())
    .then(
      () => true,
      () => false,
    )
  if (!cleanup) return { tools: [], error: "MCP cleanup-pending; inspect private execution records before retrying." }
  return result
}
