import { createRequire } from 'node:module'
const require = createRequire(new URL('../../../../packages/opencode/package.json', import.meta.url))
const { Client } = await import(require.resolve('@modelcontextprotocol/sdk/client/index.js'))
const { StreamableHTTPClientTransport } = await import(require.resolve('@modelcontextprotocol/sdk/client/streamableHttp.js'))
const { SSEClientTransport } = await import(require.resolve('@modelcontextprotocol/sdk/client/sse.js'))
const client = new Client({ name: 'a007-offline-probe', version: '1' })
const Transport = process.argv[2] === 'sse' ? SSEClientTransport : StreamableHTTPClientTransport
let connected = false
try {
  for (let attempt = 0; attempt < 40 && !connected; attempt++) {
    try {
      await client.connect(new Transport(new URL(process.argv[3])), { timeout: 3000 })
      connected = true
    } catch (error) {
      if (attempt === 39) throw error
      await client.close()
      await new Promise((resolve) => setTimeout(resolve, 500))
    }
  }
  const tools = await client.listTools()
  const capabilities = client.getServerCapabilities()
  const resources = capabilities.resources ? await client.listResources() : undefined
  const templates = capabilities.resources ? await client.listResourceTemplates() : undefined
  const prompts = capabilities.prompts ? await client.listPrompts() : undefined
  const tool = tools.tools.find((entry) => entry.name === 'research_get_context')
  if (!tool) throw new Error('safe Research tool missing')
  const value = await client.callTool({ name: tool.name, arguments: { research_id: '00000000-0000-4000-8000-000000000001' } })
  const output = value.content?.filter((entry) => entry.type === 'text').map((entry) => entry.text).join(' ')
  if (!/not found|expired/i.test(output)) throw new Error(`Unexpected missing-session result: ${output}`)
  console.log(JSON.stringify({ transport: process.argv[2], capabilities, tools: tools.tools.length,
    resources: resources?.resources.length, templates: templates?.resourceTemplates.length,
    prompts: prompts?.prompts.length, safeTool: tool.name, resultIsError: value.isError,
    contentTypes: value.content?.map((entry) => entry.type) }))
} finally {
  await client.close()
}
