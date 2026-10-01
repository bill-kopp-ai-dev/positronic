import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Client } from "../../../packages/opencode/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js"
import { StdioClientTransport } from "../../../packages/opencode/node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js"
import { Effect } from "../../../packages/opencode/node_modules/effect/dist/index.js"
import { Paths } from "../../../packages/positronic-projects/src/index"
import { ManagedServers } from "../../../packages/positronic-mcp-docker/src/managed"
import { make } from "../../../packages/positronic-mcp-docker/src/service"

const source = process.argv[2]
if (!source) throw new Error("Usage: bun tests/integration/mcp-local-image-smoke/percival.ts <v1-registry-path>")
const raw = JSON.parse(await readFile(source, "utf8")) as {
  schemaVersion: number
  manifests: { id: string; network?: "none" | "bridge" | "host"; mounts?: { source: string; target: string; readonly?: boolean }[] }[]
}
if (raw.schemaVersion !== 1) throw new Error("Expected a v1 registry")
const calls: Record<string, { name: string; args: Record<string, unknown> }> = {
  agentmail: { name: "mail_get_status", args: {} },
  "khan-calendar": { name: "khan_get_status", args: {} },
  "deep-research": { name: "research_quick_search", args: { query: "Model Context Protocol specification" } },
  notes: { name: "notes_get_status", args: {} },
}
const root = await mkdtemp(join(tmpdir(), "positronic-percival-v2-smoke-"))
const home = join(root, "home")
const project = join(root, "Projects", "smoke")
await mkdir(join(home, "mcp"), { recursive: true, mode: 0o700 })
await mkdir(join(project, ".positronic"), { recursive: true })
await writeFile(join(home, "mcp", "registry.json"), JSON.stringify(raw), { mode: 0o600 })
await writeFile(join(project, ".positronic", "project.json"), "{}")
const paths = Paths.resolvePositronicPaths({ HOME: root, POSITRONIC_HOME: home, POSITRONIC_PROJECTS: root })
const managed = new ManagedServers(paths)
const migration = await managed.migrate(false)
const results: { id: string; tool: string; status: string }[] = []
for (const manifest of raw.manifests) {
  const safe = calls[manifest.id]
  if (!safe) continue
  const installed = await managed.inspect(manifest.id)
  const assigned = await managed.allowProject(installed.id, { projectKey: Paths.projectKeyForPath(project), projectRoot: project }, installed.revision)
  await managed.saveConfig(installed.id, project, {
    network: manifest.network ?? "bridge", mounts: manifest.mounts ?? [], allowedTools: [safe.name],
  }, 0)
  const active = await managed.activate(installed.id, true, assigned.revision)
  await managed.promote(installed.id, active.revision)
  const command = (await Effect.runPromise(make(paths).activeConfigs(project)))[installed.id]?.command
  if (!command) throw new Error(`${installed.id}: no effective command`)
  const client = new Client({ name: "positronic-percival-v2-smoke", version: "1" })
  const transport = new StdioClientTransport({ command: command[0]!, args: [...command.slice(1)] })
  try {
    await client.connect(transport)
    const listed = await client.listTools()
    if (!listed.tools.some((tool) => tool.name === safe.name)) throw new Error(`${installed.id}: safe tool missing`)
    await managed.authorize(project, installed.id, safe.name)
    const result = await client.callTool({ name: safe.name, arguments: safe.args }, undefined, { timeout: 90_000 })
    if (result.isError) throw new Error(`${installed.id}: safe tool returned an error`)
    results.push({ id: installed.id, tool: safe.name, status: "PASS" })
  } finally { await client.close() }
}
console.log(JSON.stringify({ migrationBackup: migration.backup, results }))
