// Operational qualification: run explicitly from packages/opencode with pinned Bun.
// Every profile owns a temporary HOME, registry and writable directories. No live
// configuration, credentials or provider calls are needed for these safe methods.
import { chmod, mkdir, mkdtemp } from "node:fs/promises"
import { resolve, join } from "node:path"
import { createHash } from "node:crypto"
import { createRequire } from "node:module"
import { ManagedServers } from "../../packages/positronic-mcp-docker/src/managed"
import { Paths } from "../../packages/positronic-projects/src/paths"
import { ManagedStdioTransport } from "../../packages/opencode/src/mcp/managed-stdio"
import { request } from "../../packages/opencode/src/mcp/request"
import { McpCatalog } from "../../packages/opencode/src/mcp/catalog"

// This script lives outside the application's package. Resolve its pinned SDK
// explicitly; root hoisting can select a different version. Type the dynamic
// module boundary with the caller's Client identity rather than a symlink path.
const require = createRequire(new URL("../../packages/opencode/package.json", import.meta.url))
const { Client } = await import(require.resolve("@modelcontextprotocol/sdk/client/index.js")) as {
  Client: new (info: { name: string; version: string }) => Parameters<typeof McpCatalog.callTool>[1]
}

const profiles = {
  weather: { tool: "weather_get_status", env: {}, target: "/fixture", memoryMiB: 256 },
  osm: { tool: "osm_get_status", env: { OSM_CACHE_FILE: "/fixture/cache.json", OSM_CACHE_ALLOWED_DIRS: "/fixture", USER_AGENT: "Positronic-Stage2-Offline-Qualification/1", FROM_HEADER: "bill.kopp.dev@gmail.com" }, target: "/fixture", memoryMiB: 256 },
  notes: { tool: "notes_get_status", env: {}, target: "/vault", memoryMiB: 256 },
  "khan-calendar": { tool: "khan_get_status", env: { KHAN_WORKSPACE_DIR: "/fixture", TMPDIR: "/fixture" }, target: "/fixture", memoryMiB: 256 },
  "deep-research": { tool: "research_get_context", env: { INFERENCE_API_KEY: "synthetic-never-sent", INFERENCE_LLM: "openai:synthetic", HOME: "/fixture", TMPDIR: "/fixture" }, target: "/fixture", memoryMiB: 768 },
  agentmail: { tool: "mail_get_version", env: {}, target: "/fixture", memoryMiB: 256 },
}
const name = process.argv[2]
const imageId = process.argv[3]
const output = process.argv[4]
const abortTrials = Number(process.argv[5] ?? 5)
if (!name || !(name in profiles) || !/^sha256:[a-f0-9]{64}$/.test(imageId ?? "") || !output) {
  throw new Error("Usage: mcp-profile-qualification.ts <profile> <full-image-id> <evidence-directory> [abort-trials]")
}
if (!Number.isInteger(abortTrials) || abortTrials < 1 || abortTrials > 100) throw new Error("abort-trials must be between 1 and 100")
const profile = profiles[name as keyof typeof profiles]
await mkdir(resolve(output), { recursive: true })
const root = await mkdtemp(join(resolve(output), `${name}-`))
await mkdir(join(root, "data"))
await chmod(join(root, "data"), 0o777)
const manager = new ManagedServers(Paths.resolvePositronicPaths({ HOME: root, POSITRONIC_HOME: join(root, "home"), POSITRONIC_PROJECTS: root }))
await manager.authorizeLocalImage(imageId, 0)
const server = await manager.install({ id: `s2q-${name}`, displayName: `Stage-2 ${name}`, description: "Isolated qualification", version: "qualification", scope: "global", source: { type: "local-image", imageId } })
const config = await manager.saveConfig(server.id, undefined, {
  network: "none", mounts: [{ source: join(root, "data"), target: profile.target, readonly: false }], env: profile.env,
  allowedTools: [profile.tool], permissions: { resources: ["*"], resourceTemplates: ["*"], prompts: ["*"] },
  resources: { memoryMiB: profile.memoryMiB, cpus: 0.5, cpuShares: 256, pidsLimit: 64, readOnly: true },
}, 0)
await manager.activate(server.id, true, server.revision)
const command = await manager.discoveryCommand(server.id)
if (JSON.stringify(command) !== JSON.stringify(manager.command(server, config))) throw new Error("Runtime/discovery profile differs")
const transport = new ManagedStdioTransport({ command: command[0]!, args: command.slice(1), cwd: root }, manager)
let stderr = Buffer.alloc(0)
const start = transport.start.bind(transport)
transport.start = async () => {
  await start()
  transport.stderr?.on("data", (chunk: Buffer) => { stderr = Buffer.concat([stderr, chunk.subarray(-16384)]).subarray(-16384) })
}
const client = new Client({ name: "positronic-stage2-qualification", version: "1" })
const deadline = { idleMs: 10_000, totalMs: 15_000 }
const checks: { method: string; status: string; detail?: unknown }[] = []
const trace: { elapsedMs: number; direction: string; id?: unknown; method?: string; requestId?: unknown }[] = []
const epoch = performance.now()
const result = { name, imageId, bun: Bun.version, root, transport: "stdio", profile: config.resources, checks,
  mcpSdk: (await Bun.file(new URL("../../packages/opencode/node_modules/@modelcontextprotocol/sdk/package.json", import.meta.url)).json()).version,
  abortTrials,
  harnessSha256: createHash("sha256").update(Buffer.from(await Bun.file(import.meta.path).arrayBuffer())).digest("hex"),
  limitations: ["Offline safe methods with synthetic state; no provider workload or VPS sizing", "Client rejection after send is not proof of server-side cancellation", "Only stdio is qualified by this harness"] }
if (name === "deep-research") result.limitations.push("Tool check expects the missing-session business error, not a successful research result; resource template is listed but not read")
if (name === "agentmail") result.limitations.push("No credential references are provided; authenticated startup remains a separate qualification")
const check = async <T>(method: string, run: () => Promise<T>) => {
  const started = performance.now()
  const value = await run()
  checks.push({ method, status: "pass", detail: { elapsedMs: Math.round(performance.now() - started) } })
  return value
}
try {
  await check("initialize", () => client.connect(transport, { timeout: 15_000 }))
  transport.initialized()
  const onmessage = transport.onmessage
  transport.onmessage = (message, extra) => {
    trace.push({ elapsedMs: Math.round(performance.now() - epoch), direction: "receive", id: "id" in message ? message.id : undefined,
      method: "method" in message ? message.method : undefined })
    onmessage?.(message, extra)
  }
  const tools = await check("tools/list", () => request(deadline, (options) => client.listTools({}, options)))
  const tool = tools.tools.find((tool) => tool.name === profile.tool)
  if (!tool) throw new Error(`Missing safe tool ${profile.tool}`)
  await transport.ready()
  checks.push({ method: "negotiated capabilities", status: "pass", detail: { capabilities: client.getServerCapabilities(), tools: tools.tools.map((tool) => tool.name) } })
  const capabilities = client.getServerCapabilities()
  const resources = capabilities?.resources ? await check("resources/list", () => request(deadline, (options) => client.listResources({}, options))) : undefined
  const templates = capabilities?.resources ? await check("resources/templates/list", () => request(deadline, (options) => client.listResourceTemplates({}, options))) : undefined
  const prompts = capabilities?.prompts ? await check("prompts/list", () => request(deadline, (options) => client.listPrompts({}, options))) : undefined
  checks.push({ method: "discovered primitives", status: "pass", detail: { resources, templates, prompts } })
  if (resources?.resources[0]) {
    const uri = resources.resources[0].uri
    await manager.authorize(root, server.id, uri, "resources")
    await check("resources/read", async () => {
      const value = await request(deadline, (options) => client.readResource({ uri }, options))
      if (!value.contents.length) throw new Error("Empty resource")
    })
  }
  if (prompts?.prompts[0]) {
    const prompt = prompts.prompts[0]
    await manager.authorize(root, server.id, prompt.name, "prompts")
    await check("prompts/get", async () => {
      const value = await request(deadline, (options) => client.getPrompt({ name: prompt.name,
        arguments: Object.fromEntries((prompt.arguments ?? []).filter((arg) => arg.required).map((arg) => [arg.name, "synthetic qualification"])) }, options))
      if (!value.messages.length) throw new Error("Empty prompt")
    })
  }
  const args = name === "deep-research" ? { research_id: "00000000-0000-4000-8000-000000000001" } : {}
  const call = async (signal?: AbortSignal) => {
    await manager.authorize(root, server.id, profile.tool)
    return McpCatalog.callTool(tool, client, args, signal, deadline,
      (outcome) => manager.recordCallResult(root, server.id, profile.tool, outcome))
  }
  const assertResult = (value: Awaited<ReturnType<typeof call>>) => {
    // The isolated research registry deliberately has no session. Its documented
    // business error proves request/response handling, not successful inference.
    if (name === "deep-research" && value.isError && Array.isArray(value.content) &&
      value.content.some((part) => part.type === "text" && part.text.includes("Research ID not found or expired"))) return
    if (!value.isError && name !== "deep-research") return
    checks.push({ method: "safe tool diagnostic", status: "observed", detail: value })
    throw new Error("Unexpected safe tool result")
  }
  await check(`tools/call ${profile.tool}`, async () => {
    assertResult(await call())
  })
  const containers = Bun.spawnSync(["docker", "ps", "--filter", `label=io.positronic.server-name=${server.id}`, "--format", "{{.ID}}"])
  const id = containers.stdout.toString().trim()
  if (containers.exitCode !== 0 || !id || id.includes("\n")) throw new Error("Fixture identity mismatch")
  const inspected = Bun.spawnSync(["docker", "inspect", id])
  if (inspected.exitCode !== 0) throw new Error("Engine inspect failed")
  const inspect = JSON.parse(inspected.stdout.toString())[0]
  if (inspect.Image !== imageId || inspect.HostConfig.Memory !== profile.memoryMiB * 1024 * 1024 ||
    inspect.HostConfig.NanoCpus !== 500_000_000 || inspect.HostConfig.CpuShares !== 256 || inspect.HostConfig.PidsLimit !== 64 ||
    !inspect.HostConfig.ReadonlyRootfs || !inspect.HostConfig.CapDrop.includes("ALL") ||
    !inspect.HostConfig.SecurityOpt.includes("no-new-privileges:true") || inspect.HostConfig.NetworkMode !== "none") throw new Error("Effective profile mismatch")
  checks.push({ method: "Engine hardening/resources", status: "pass", detail: inspect.HostConfig })
  const stats = Bun.spawnSync(["docker", "stats", "--no-stream", "--format", "{{json .}}", id])
  if (stats.exitCode !== 0) throw new Error("Engine stats failed")
  checks.push({ method: "idle stats before abort", status: "observed", detail: JSON.parse(stats.stdout.toString()) })
  // Observe the actual send before aborting. This establishes a client-side
  // in-flight request, without claiming that the server handler was interrupted.
  const send = transport.send.bind(transport)
  for (const trial of Array.from({ length: abortTrials }, (_, index) => index + 1)) {
    const sent = Promise.withResolvers<void>()
    transport.send = async (message, options) => {
      trace.push({ elapsedMs: Math.round(performance.now() - epoch), direction: "send", id: "id" in message ? message.id : undefined,
        method: "method" in message ? message.method : undefined,
        requestId: "params" in message && message.method === "notifications/cancelled" ? message.params?.requestId : undefined })
      await send(message, options)
      if ("method" in message && message.method === "tools/call") sent.resolve()
    }
    const controller = new AbortController()
    const pending = call(controller.signal).then(() => "completed", () => "rejected")
    // If sending fails or a connection closes first, don't await an unsent ID.
    await Promise.race([sent.promise, pending.then(() => { throw new Error("Call finished before send observation") })])
    controller.abort(new Error("Qualification interruption after send"))
    checks.push({ method: `abort after tools/call send ${trial}`, status: "observed", detail: { outcome: await pending, serverInterruptionProven: false } })
    checks.push({ method: `server process after abort ${trial}`, status: "observed", detail: await transport.observe() })
    const reused = await check(`connection reused after abort ${trial}`, async () => {
      assertResult(await call())
      return true
    }).catch((cause: unknown) => {
      checks.push({ method: `connection reuse failure ${trial}`, status: "failed", detail: cause instanceof Error ? cause.message : "Unknown failure" })
      process.exitCode = 1
      return false
    })
    if (!reused) break
  }
  transport.send = send
} catch (cause) {
  // Only synthetic configuration is passed to this harness. Keep arbitrary
  // container stderr private inside the transport's bounded diagnostic buffer.
  checks.push({ method: "qualification", status: "failed", detail: cause instanceof Error ? cause.message : "Unknown failure" })
  await transport.failed(cause)
  process.exitCode = 1
} finally {
  await client.close()
  await transport.close()
  const remaining = await manager.recoverExecutions()
  const containers = Bun.spawnSync(["docker", "ps", "-aq", "--filter", `label=io.positronic.server-name=${server.id}`])
  if (remaining.length || containers.exitCode !== 0 || containers.stdout.toString().trim()) throw new Error("Fixture cleanup incomplete; preserve HOME")
  checks.push({ method: "owned execution/container cleanup", status: "pass" })
  await Bun.write(join(root, "result.json"), JSON.stringify(result, null, 2) + "\n")
  await Bun.write(join(root, "synthetic-stderr.txt"), stderr)
  await Bun.write(join(root, "protocol-trace.json"), JSON.stringify(trace, null, 2) + "\n")
  await Bun.write(join(root, "qualification-audit.jsonl"), await Bun.file(join(root, "home", "logs", "audit.jsonl")).text())
  console.log(JSON.stringify({ name, evidence: join(root, "result.json"), passed: checks.filter((x) => x.status === "pass").length, failures: checks.filter((x) => x.status === "failed") }))
}
