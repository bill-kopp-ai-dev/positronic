import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { Client } from "../../../packages/opencode/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js"
import { managedStdio } from "../../../packages/opencode/src/mcp/managed-stdio"
import { assertFixtureClean } from "./lifecycle"
import { Effect } from "../../../packages/opencode/node_modules/effect/dist/index.js"
import { Paths } from "../../../packages/positronic-projects/src/index"
import { ManagedServers, type TransitionInput } from "../../../packages/positronic-mcp-docker/src/managed"
import { make } from "../../../packages/positronic-mcp-docker/src/service"

const [registryPath, configDirectory] = process.argv.slice(2)
if (!registryPath || !configDirectory) {
  throw new Error(
    "Usage: bun tests/integration/mcp-local-image-smoke/percival-v2.ts <registry-v2.json> <server-config-directory>",
  )
}

const expected: Record<string, { tool: string; args: Record<string, unknown> }> = {
  agentmail: { tool: "mail_get_status", args: {} },
  "khan-calendar": { tool: "khan_get_status", args: {} },
  "deep-research": { tool: "research_quick_search", args: { query: "Model Context Protocol specification" } },
  notes: { tool: "notes_get_status", args: {} },
}
const registry = JSON.parse(await readFile(registryPath, "utf8")) as {
  schemaVersion: number
  servers: {
    id: string
    displayName: string
    description: string
    version: string
    source: { type: "local-image"; imageId: string }
  }[]
}
if (registry.schemaVersion !== 2 || !Array.isArray(registry.servers)) throw new Error("Expected a v2 MCP registry")
const servers = registry.servers.filter((server) => server.id in expected)
if (servers.length !== Object.keys(expected).length)
  throw new Error("Registry must contain AgentMail, Khan Calendar, Deep Research and Notes")

const port = await new Promise<number>((resolvePort, reject) => {
  const probe = createServer()
  probe.once("error", reject)
  probe.listen(0, "127.0.0.1", () => {
    const address = probe.address()
    if (!address || typeof address === "string")
      return reject(new Error("Could not allocate a local Positronic smoke port"))
    probe.close((error) => (error ? reject(error) : resolvePort(address.port)))
  })
})
const root = await mkdtemp(join(tmpdir(), "positronic-percival-v2-smoke-"))
const home = join(root, "home")
const project = join(root, "Projects", "r9-smoke")
const notesVault = join(root, "fixtures", "notes-vault")
const khanWorkspace = join(root, "fixtures", "khan-workspace")
await mkdir(join(project, ".positronic"), { recursive: true })
await mkdir(notesVault, { recursive: true, mode: 0o777 })
await chmod(notesVault, 0o777)
await mkdir(khanWorkspace, { recursive: true, mode: 0o777 })
await chmod(khanWorkspace, 0o777)
await writeFile(join(project, ".positronic", "project.json"), "{}")
const paths = Paths.resolvePositronicPaths({ HOME: root, POSITRONIC_HOME: home, POSITRONIC_PROJECTS: root })
const managed = new ManagedServers(paths)
const projectKey = Paths.projectKeyForPath(project)
const results: {
  id: string
  imageId: string
  tool: string
  listedTools: number
  calls: number
  refreshKeysChanged: number
  liveSessionConnected: boolean
  deleted: boolean
}[] = []
const serverDirectory = resolve(import.meta.dir, "../../../packages/opencode")
await writeFile(join(root, "fixture.json"), JSON.stringify({ autoupdate: false }))
const server = Bun.spawn(
  [process.execPath, "run", "src/index.ts", "serve", "--hostname", "127.0.0.1", "--port", String(port)],
  {
    cwd: serverDirectory,
    env: {
      ...process.env,
      HOME: root,
      POSITRONIC_HOME: home,
      POSITRONIC_PROJECTS: root,
      OPENCODE_CONFIG: join(root, "fixture.json"),
      OPENCODE_SERVER_PASSWORD: "isolated-percival-smoke",
      OPENCODE_DISABLE_MODELS_FETCH: "true",
    },
    stdout: "ignore",
    stderr: "ignore",
  },
)

async function activeSessionState() {
  const query = new URLSearchParams({ directory: project })
  let response: Response | undefined
  for (let attempt = 0; attempt < 60; attempt++) {
    response = await fetch(`http://127.0.0.1:${port}/mcp?${query}`, {
      headers: { Authorization: `Basic ${Buffer.from("opencode:isolated-percival-smoke").toString("base64")}` },
    }).catch(() => undefined)
    if (response?.ok) break
    if (server.exitCode !== null)
      throw new Error(`Positronic server exited before the smoke completed (exit ${server.exitCode})`)
    await Bun.sleep(500)
  }
  if (!response?.ok) throw new Error("Positronic MCP status endpoint did not become ready")
  return (await response.json()) as Record<string, { status: string }>
}

let succeeded = false
try {
  for (const source of servers) {
    const target = expected[source.id]!
    const config = JSON.parse(await readFile(join(configDirectory, `${source.id}.json`), "utf8")) as {
      network: "none" | "bridge" | "host"
      mounts: { source: string; target: string; readonly?: boolean }[]
      env?: Record<string, string>
      allowedTools: string[]
    }
    if (!config.allowedTools.includes(target.tool))
      throw new Error(`${source.id}: expected read-only smoke tool is not allowlisted`)
    const environmentNames = Object.keys(config.env ?? {})
    if (
      source.id === "khan-calendar"
        ? environmentNames.some((name) => name !== "KHAN_WORKSPACE_DIR")
        : environmentNames.length > 0
    ) {
      throw new Error(
        `${source.id}: keep credentials in read-only file mounts; the smoke does not copy arbitrary environment values`,
      )
    }

    const installed = await managed.install({
      id: source.id,
      displayName: source.displayName,
      description: source.description,
      version: source.version,
      scope: "global",
      source: source.source,
    })
    await managed.saveConfig(
      installed.id,
      undefined,
      {
        network: config.network,
        mounts: config.mounts.map((mount) =>
          (source.id === "notes" && mount.target === "/vault") ||
          (source.id === "khan-calendar" && mount.target === (config.env?.KHAN_WORKSPACE_DIR ?? "/data"))
            ? { source: source.id === "notes" ? notesVault : khanWorkspace, target: mount.target, readonly: false }
            : { ...mount, readonly: true },
        ),
        env:
          source.id === "khan-calendar" ? { KHAN_WORKSPACE_DIR: config.env?.KHAN_WORKSPACE_DIR ?? "/data" } : undefined,
        allowedTools: [target.tool],
      },
      0,
    )
    await managed.activate(installed.id, true, installed.revision)

    let listedTools = 0
    let calls = 0
    let refreshKeysChanged = 0
    const invoke = async () => {
      const entry = (await Effect.runPromise(make(paths).activeConfigs(project)))[source.id]
      const effective = (await managed.effective(project))[source.id]
      if (!entry || !effective?.tools.includes(target.tool))
        throw new Error(`${source.id}: tool unavailable in effective Positronic configuration`)
      const client = new Client({ name: "positronic-percival-v2-smoke", version: "1" })
      const transport = managedStdio(
        { command: entry.command[0]!, args: [...entry.command.slice(1)], stderr: "ignore" },
        managed,
      )
      let phase = "initialize"
      try {
        await client.connect(transport)
        phase = "tools/list"
        const listed = await client.listTools()
        if (!listed.tools.some((tool) => tool.name === target.tool))
          throw new Error(`${source.id}: ${target.tool} missing from tools/list`)
        listedTools = listed.tools.length
        phase = "live Positronic session status"
        const active = await activeSessionState()
        if (active[source.id]?.status !== "connected")
          throw new Error(`${source.id}: MCP is not connected in the live Positronic session`)
        phase = "read-only MCP tool call"
        await managed.authorize(project, source.id, target.tool)
        const result = await client.callTool({ name: target.tool, arguments: target.args }, undefined, {
          timeout: 90_000,
        })
        if (result.isError) throw new Error(`${source.id}: ${target.tool} returned an MCP error`)
        calls += 1
        return entry.refreshKey
      } catch (cause) {
        const reason = cause instanceof Error ? cause.name : typeof cause
        throw new Error(`${source.id}: ${phase} failed (${reason})`)
      } finally {
        await client.close().finally(() => transport.close())
      }
    }

    let refreshKey = await invoke()
    const current = await managed.inspect(source.id)
    const toLocal: TransitionInput = {
      id: source.id,
      targetScope: "local",
      expectedServerRevision: current.revision,
      projects: [{ projectKey, projectRoot: project }],
      mountDecisions: { [projectKey]: "reuse" },
      activateWhenReady: true,
    }
    const localPreview = await managed.previewTransition(toLocal)
    if (localPreview.blockers.length)
      throw new Error(`${source.id}: Local transition blocked: ${localPreview.blockers.join("; ")}`)
    await managed.applyTransition(localPreview.proposal, localPreview.previewToken, crypto.randomUUID())
    const localKey = await invoke()
    if (localKey === refreshKey) throw new Error(`${source.id}: refreshKey did not change on Global → Local`)
    refreshKeysChanged += 1
    refreshKey = localKey

    const localServer = await managed.inspect(source.id)
    const toGlobal: TransitionInput = {
      id: source.id,
      targetScope: "global",
      expectedServerRevision: localServer.revision,
      projects: [],
      sourceProjectKey: projectKey,
      mountDecisions: { global: "reuse" },
      activateWhenReady: true,
    }
    const globalPreview = await managed.previewTransition(toGlobal)
    if (globalPreview.blockers.length)
      throw new Error(`${source.id}: Global transition blocked: ${globalPreview.blockers.join("; ")}`)
    await managed.applyTransition(globalPreview.proposal, globalPreview.previewToken, crypto.randomUUID(), source.id)
    const globalKey = await invoke()
    if (globalKey === refreshKey) throw new Error(`${source.id}: refreshKey did not change on Local → Global`)
    refreshKeysChanged += 1

    const finalServer = await managed.inspect(source.id)
    await managed.delete(source.id, finalServer.revision, source.id)
    let deleted = false
    try {
      await managed.inspect(source.id)
    } catch {
      deleted = true
    }
    if (!deleted) throw new Error(`${source.id}: managed installation remained after delete`)
    results.push({
      id: source.id,
      imageId: source.source.imageId,
      tool: target.tool,
      listedTools,
      calls,
      refreshKeysChanged,
      liveSessionConnected: true,
      deleted,
    })
  }
  succeeded = true
} finally {
  server.kill()
  await server.exited
  const cleanup = await assertFixtureClean(managed, home).catch(() => ({ error: "cleanup-pending" }))
  const removed = await Promise.all(
    (await managed.list()).map(async (entry) =>
      managed.delete(entry.id, entry.revision, entry.id).then(
        () => true,
        () => false,
      ),
    ),
  )
  const success = succeeded && !("error" in cleanup) && removed.every(Boolean)
  const retained = !success || process.env.POSITRONIC_MCP_SMOKE_KEEP === "1"
  if (!retained) await rm(root, { recursive: true, force: true })
  if (!success) process.exitCode = 1
  console.log(
    JSON.stringify({
      schemaVersion: 2,
      isolatedHome: true,
      isolatedProject: true,
      results,
      cleanup,
      success,
      ...(retained ? { retainedSmokeDirectory: root } : {}),
    }),
  )
}
