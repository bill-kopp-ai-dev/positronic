// Operational qualification: run explicitly from packages/opencode with pinned Bun.
// Every profile owns a temporary HOME, registry and writable directories. No live
// configuration is changed. AgentMail authentication/send is explicitly opt-in.
import { chmod, lstat, mkdir, mkdtemp, open } from "node:fs/promises"
import { resolve, join } from "node:path"
import { createHash } from "node:crypto"
import { createRequire } from "node:module"
import { ManagedServers } from "../../packages/positronic-mcp-docker/src/managed"
import { Paths } from "../../packages/positronic-projects/src/paths"
import { ManagedStdioTransport } from "../../packages/opencode/src/mcp/managed-stdio"
import { request } from "../../packages/opencode/src/mcp/request"
import { McpCatalog } from "../../packages/opencode/src/mcp/catalog"
import { startResearchFixture } from "./fixtures/mcp-stage2/research-fixture"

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
const authenticatedMail = name === "agentmail" && process.argv.includes("--agentmail-auth")
const sendMail = name === "agentmail" && process.argv.includes("--send-authorized-email")
const calendarWorkload = name === "khan-calendar" && process.argv.includes("--calendar-workload")
const workloadMode = process.argv.find((arg) => arg.startsWith("--research-workload="))?.split("=")[1]
if (workloadMode && (name !== "deep-research" || !["success", "cancel", "timeout", "total-deadline"].includes(workloadMode))) throw new Error("Invalid research workload mode")
if (sendMail && !authenticatedMail) throw new Error("Sending requires --agentmail-auth")
if (!name || !(name in profiles) || !/^sha256:[a-f0-9]{64}$/.test(imageId ?? "") || !output) {
  throw new Error("Usage: mcp-profile-qualification.ts <profile> <full-image-id> <evidence-directory> [abort-trials]")
}
if (!Number.isInteger(abortTrials) || abortTrials < 1 || abortTrials > 100) throw new Error("abort-trials must be between 1 and 100")
const profile = profiles[name as keyof typeof profiles]
if (authenticatedMail) {
  const secret = await lstat("/home/bill/.positronic/mcp/secrets/agentmail.env")
  if (!secret.isFile() || secret.isSymbolicLink() || secret.uid !== process.getuid?.() || (secret.mode & 0o077) !== 0) throw new Error("Credential reference must be an owner-only regular non-symlink file")
}
await mkdir(resolve(output), { recursive: true })
const root = await mkdtemp(join(resolve(output), `${name}-`))
await Bun.write(join(root, "harness-source.ts"), Bun.file(import.meta.path))
const upstream = workloadMode ? await startResearchFixture(root, imageId!) : undefined
const workloadEnv: Record<string, string> = upstream ? {
  INFERENCE_API_KEY: "synthetic-never-sent", OPENAI_API_KEY: "synthetic-never-sent",
  INFERENCE_BASE_URL: `${upstream.baseURL}/v1`, OPENAI_BASE_URL: `${upstream.baseURL}/v1`,
  INFERENCE_LLM: "openai:fixture", FAST_LLM: "openai:fixture", SMART_LLM: "openai:fixture", STRATEGIC_LLM: "openai:fixture",
  RETRIEVER: "searx", SEARX_URL: upstream.baseURL,
  PERCIVAL_RESEARCH_TIMEOUT_S: workloadMode === "timeout" ? "12" : "90",
} : {}
if (sendMail) {
  // A single MCP dispatch must not hide SDK HTTP retries. Verify the exact
  // image's repair before mounting credentials or enabling the send tool.
  const verified = Bun.spawnSync(["docker", "run", "--rm", "--network", "none", "--read-only", "--cap-drop", "ALL",
    "--security-opt", "no-new-privileges", "--entrypoint", "python", imageId!, "-c",
    'import hashlib,json,pathlib; p=json.loads(pathlib.Path("/stage2-patch.json").read_text()); c=next(c for c in p["changes"] if c["path"].endswith("/tools/messages.py")); s=pathlib.Path(c["path"]); assert hashlib.sha256(s.read_bytes()).hexdigest()==c["after"]; assert \'request_options={"max_retries": 0}\' in s.read_text()'])
  if (verified.exitCode !== 0) throw new Error("Send requires a verified no-retry qualification image")
}
await mkdir(join(root, "data"))
await chmod(join(root, "data"), 0o777)
const manager = new ManagedServers(Paths.resolvePositronicPaths({ HOME: root, POSITRONIC_HOME: join(root, "home"), POSITRONIC_PROJECTS: root }))
await manager.authorizeLocalImage(imageId, 0)
const server = await manager.install({ id: `s2q-${name}-${root.split("-").at(-1)!.toLowerCase()}`, displayName: `Stage-2 ${name}`, description: "Isolated qualification", version: "qualification", scope: "global", source: { type: "local-image", imageId } })
const config = await manager.saveConfig(server.id, undefined, {
  network: authenticatedMail || workloadMode ? "bridge" : "none",
  mounts: [{ source: join(root, "data"), target: profile.target, readonly: false },
    ...(authenticatedMail ? [{ source: "/home/bill/.positronic/mcp/secrets/agentmail.env", target: "/app/.env", readonly: true }] : [])],
  env: authenticatedMail ? { AGENTMAIL_ENV_FILE: "/app/.env" } : { ...profile.env, ...workloadEnv },
  allowedTools: [profile.tool, ...(authenticatedMail ? ["mail_get_inbox_info"] : []), ...(sendMail ? ["mail_send_email"] : []), ...(workloadMode ? ["research_deep", "research_get_sources", "research_write_report"] : []), ...(calendarWorkload ? ["khan_create_event", "khan_search_events", "khan_get_event", "khan_delete_event_safe"] : [])],
  permissions: { resources: ["*"], resourceTemplates: ["*"], prompts: ["*"] },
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
  workloadMode,
  harnessSha256: createHash("sha256").update(Buffer.from(await Bun.file(import.meta.path).arrayBuffer())).digest("hex"),
  limitations: ["Offline safe methods with synthetic state; no provider workload or VPS sizing", "Client rejection after send is not proof of server-side cancellation", "Only stdio is qualified by this harness"] }
if (name === "deep-research" && !workloadMode) result.limitations.push("Tool check expects the missing-session business error, not a successful research result; resource template is listed but not read")
if (name === "agentmail") result.limitations.push(authenticatedMail
  ? "Live credentials mounted read-only; API acceptance is not recipient delivery; no model/provider inference is exercised"
  : "No credential references are provided; authenticated startup remains a separate qualification")
if (authenticatedMail) result.limitations[0] = "AgentMail alone uses live authentication; other profiles use offline synthetic state; no VPS sizing"
if (workloadMode) result.limitations[0] = "Real Research pipeline uses a local synthetic inference/search/HTML upstream; no real provider credentials or VPS sizing"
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
    checks.push({ method: "safe tool diagnostic", status: "observed", detail: name === "agentmail" ? "Response omitted" : value })
    throw new Error("Unexpected safe tool result")
  }
  await check(`tools/call ${profile.tool}`, async () => {
    assertResult(await call())
  })
  if (calendarWorkload) {
    const invoke = async (toolName: string, input: Record<string, unknown>) => {
      const selected = tools.tools.find((item) => item.name === toolName)
      if (!selected) throw new Error(`Missing calendar tool ${toolName}`)
      await manager.authorize(root, server.id, toolName)
      const result = await McpCatalog.callTool(selected, client, input, undefined, deadline,
        (outcome) => manager.recordCallResult(root, server.id, toolName, outcome))
      if (result.isError) throw new Error(`${toolName} returned an error`)
      return result.content.flatMap((part) => part.type === "text" ? [part.text] : []).join("\n")
    }
    const title = "StageTwoSyntheticQualification"
    await check("calendar create isolated event", async () => {
      const result = await invoke("khan_create_event", { title, start: "tomorrow 14:00", end: "tomorrow 15:00" })
      if (!result.includes(title)) throw new Error(`Event creation failed: ${result}`)
    })
    await check("calendar search and read isolated event", async () => {
      if (!(await invoke("khan_search_events", { query: title })).includes(title)) throw new Error("Event search failed")
      if (!(await invoke("khan_get_event", { exact_term: title })).includes(title)) throw new Error("Event read failed")
    })
    await check("calendar safe delete and verify absence", async () => {
      if (!(await invoke("khan_delete_event_safe", { exact_term: title })).includes(title)) throw new Error("Delete preview failed")
      if (!(await invoke("khan_delete_event_safe", { exact_term: title, confirm: true })).includes("DELETED")) throw new Error("Delete failed")
      if (!(await invoke("khan_search_events", { query: title })).includes("No events match")) throw new Error("Deleted event is still present")
    })
  }
  const containers = Bun.spawnSync(["docker", "ps", "--filter", `label=io.positronic.server-name=${server.id}`, "--format", "{{.ID}}"])
  const id = containers.stdout.toString().trim()
  if (containers.exitCode !== 0 || !id || id.includes("\n")) throw new Error("Fixture identity mismatch")
  const inspected = Bun.spawnSync(["docker", "inspect", id])
  if (inspected.exitCode !== 0) throw new Error("Engine inspect failed")
  const inspect = JSON.parse(inspected.stdout.toString())[0]
  if (inspect.Image !== imageId || inspect.HostConfig.Memory !== profile.memoryMiB * 1024 * 1024 ||
    inspect.HostConfig.NanoCpus !== 500_000_000 || inspect.HostConfig.CpuShares !== 256 || inspect.HostConfig.PidsLimit !== 64 ||
    !inspect.HostConfig.ReadonlyRootfs || !inspect.HostConfig.CapDrop.includes("ALL") ||
    !inspect.HostConfig.SecurityOpt.includes("no-new-privileges:true") || inspect.HostConfig.NetworkMode !== (authenticatedMail || workloadMode ? "bridge" : "none")) throw new Error("Effective profile mismatch")
  if (authenticatedMail && !inspect.Mounts.some((mount: { Source: string; Destination: string; RW: boolean }) =>
    mount.Source === "/home/bill/.positronic/mcp/secrets/agentmail.env" && mount.Destination === "/app/.env" && !mount.RW)) throw new Error("Credential mount mismatch")
  checks.push({ method: "Engine hardening/resources", status: "pass", detail: inspect.HostConfig })
  const stats = Bun.spawnSync(["docker", "stats", "--no-stream", "--format", "{{json .}}", id])
  if (stats.exitCode !== 0) throw new Error("Engine stats failed")
  checks.push({ method: "idle stats before abort", status: "observed", detail: JSON.parse(stats.stdout.toString()) })
  if (authenticatedMail) {
    const inbox = tools.tools.find((tool) => tool.name === "mail_get_inbox_info")
    if (!inbox) throw new Error("Missing authenticated read tool")
    await manager.authorize(root, server.id, inbox.name)
    await check("authenticated inbox read (content omitted)", async () => {
      const value = await McpCatalog.callTool(inbox, client, {}, undefined, { idleMs: 40_000, totalMs: 45_000 },
        (outcome) => manager.recordCallResult(root, server.id, inbox.name, outcome))
      const content = value.content?.find((part) => part.type === "text")
      if (value.isError || content?.type !== "text") throw new Error("Authenticated read failed; response omitted")
      const parsed = JSON.parse(content.text)
      if (!parsed.created_at || !parsed.updated_at || parsed.status === "error") throw new Error("Authenticated read rejected; response omitted")
    })
    if (sendMail) {
      const tool = tools.tools.find((tool) => tool.name === "mail_send_email")
      if (!tool) throw new Error("Missing send tool")
      // Persist before dispatch: an interrupted/uncertain send must never be
      // retried by rerunning this harness against the same evidence directory.
      const journal = await open(join(resolve(output), "authorized-email-attempt.json"), "wx", 0o600)
      const attempt = { recipient: "bill.kopp.dev@gmail.com", subject: "Positronic Stage-2 — teste autorizado do AgentMail", imageId, startedAt: new Date().toISOString() }
      await journal.writeFile(JSON.stringify({ ...attempt, outcome: "uncertain" }) + "\n")
      await journal.sync()
      await journal.close()
      await manager.authorize(root, server.id, tool.name)
      await check("single authorized email send", async () => {
        const value = await McpCatalog.callTool(tool, client, {
          to: [attempt.recipient], subject: attempt.subject,
          text: "Bill, este é o único email de teste autorizado para a qualificação Stage-2 do AgentMail pelo caminho MCP gerenciado do Positronic. Enviado em fixture isolada, sem anexos ou dados de produção. Não é necessário responder.",
        }, undefined, { idleMs: 40_000, totalMs: 45_000 },
        (outcome) => manager.recordCallResult(root, server.id, tool.name, outcome))
        const content = value.content?.find((part) => part.type === "text")
        if (value.isError || content?.type !== "text") throw new Error("Send uncertain/rejected; do not retry")
        const parsed = JSON.parse(content.text)
        if (!parsed.message_id || parsed.status === "error") throw new Error("Send rejected; response omitted; do not retry")
        await Bun.write(join(resolve(output), "authorized-email-attempt.json"), JSON.stringify({ ...attempt,
          outcome: "accepted-by-api", messageId: parsed.message_id, threadId: parsed.thread_id }) + "\n")
      })
    }
  }
  if (workloadMode) {
    const invoke = async (name: string, args: Record<string, string>, signal?: AbortSignal) => {
      const tool = tools.tools.find((tool) => tool.name === name)
      if (!tool) throw new Error(`Missing workload tool ${name}`)
      await manager.authorize(root, server.id, name)
      return McpCatalog.callTool(tool, client, args, signal,
        workloadMode === "total-deadline" ? { idleMs: 20_000, totalMs: 30_000 } : { idleMs: 20_000, totalMs: 90_000 },
        (outcome) => manager.recordCallResult(root, server.id, name, outcome))
    }
    const text = (value: Awaited<ReturnType<typeof invoke>>) => value.content?.flatMap((part) => part.type === "text" ? [part.text] : []).join("\n") ?? ""
    const workers = () => {
      const processes = Bun.spawnSync(["docker", "top", id, "-eo", "pid,args"])
      if (processes.exitCode !== 0) throw new Error("Cannot observe fixture workers")
      return processes.stdout.toString().split("\n").filter((line) => line.includes("-m percival_research.research_worker")).length
    }
    const controller = new AbortController()
    const started = performance.now()
    const operation = invoke("research_deep", { query: "fixture research" }, controller.signal)
      .then((value) => ({ value, error: undefined }), (error: unknown) => ({ value: undefined, error }))
    let awaitingAdmission = true
    const admitted = async () => {
      while (awaitingAdmission) {
        if (workloadMode === "timeout" ? workers() === 1 : (await upstream!.calls()).some((call) => call.method === "POST")) return
        await Bun.sleep(50)
      }
    }
    await Promise.race([admitted(), operation.then(() => { throw new Error("Research ended before reaching synthetic upstream") })])
      .finally(() => { awaitingAdmission = false })
    if (workers() !== 1) throw new Error("Expected one real Research worker before cancellation/deadline")
    if (workloadMode === "cancel") controller.abort(new Error("Qualification interruption after upstream admission"))
    const outcome = await operation
    const elapsedMs = Math.round(performance.now() - started)
    if (workloadMode === "success") {
      if (outcome.error || !outcome.value || !text(outcome.value).includes("Research complete.") || elapsedMs < 30_000) throw new Error("Research workload did not complete beyond 30s")
      const researchId = text(outcome.value).match(/research_id: ([0-9a-f-]+)/)?.[1]
      if (!researchId) throw new Error("Research result omitted its ID")
      const context = await invoke("research_get_context", { research_id: researchId })
      const sources = await invoke("research_get_sources", { research_id: researchId })
      const report = await invoke("research_write_report", { research_id: researchId })
      if (!text(context).includes("SECURITY WARNING") || !text(sources).includes("source_count: 1") || !text(report).includes("# Fixture report")) throw new Error("Research getters/report failed")
      const before = (await upstream!.calls()).filter((call) => call.method === "POST").length
      await manager.authorize(root, server.id, "research://fixture%20research", "resourceTemplates")
      await request(deadline, (options) => client.readResource({ uri: "research://fixture%20research" }, options))
      if ((await upstream!.calls()).filter((call) => call.method === "POST").length !== before) throw new Error("Cached resource repeated inference")
    }
    if (workloadMode === "timeout" && (!outcome.value || !text(outcome.value).includes("internal limit"))) throw new Error("Research internal timeout was not reported")
    if (["cancel", "total-deadline"].includes(workloadMode) && !outcome.error) throw new Error("Interrupted workload unexpectedly completed")
    if (workloadMode === "total-deadline" && (elapsedMs < 29_500 || elapsedMs > 33_000 || trace.filter((event) => event.method === "notifications/progress").length < 2)) throw new Error("Total deadline/progress was not observed")
    for (const attempt of Array.from({ length: 50 }, (_, index) => index)) {
      if (workers() === 0) break
      if (attempt === 49) throw new Error("Research interruption left an orphan worker")
      await Bun.sleep(100)
    }
    assertResult(await call())
    const upstreamCalls = await upstream!.calls()
    if (upstreamCalls.some((call) => call.path.includes("embeddings"))) throw new Error("Unexpected embeddings request")
    checks.push({ method: `Research workload ${workloadMode}`, status: "pass", detail: { elapsedMs, workerObserved: true, workersRemaining: 0, subsequentRead: "pass", upstreamCalls } })
  }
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
    const outcome = await pending
    if (outcome !== "rejected") throw new Error("Client request was not interrupted after send")
    checks.push({ method: `abort after tools/call send ${trial}`, status: "observed", detail: { outcome, serverInterruptionProven: false } })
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
  // Authenticated diagnostics can include remote account information. Only
  // synthetic fixtures persist the transport's bounded diagnostic buffer.
  const diagnostic = authenticatedMail ? new Error("Authenticated qualification failed; remote diagnostic omitted") : cause
  checks.push({ method: "qualification", status: "failed", detail: diagnostic instanceof Error ? diagnostic.message : "Unknown failure" })
  await transport.failed(diagnostic)
  process.exitCode = 1
} finally {
  upstream?.close()
  await client.close()
  await transport.close()
  const remaining = await manager.recoverExecutions()
  const containers = Bun.spawnSync(["docker", "ps", "-aq", "--filter", `label=io.positronic.server-name=${server.id}`])
  if (remaining.length || containers.exitCode !== 0 || containers.stdout.toString().trim()) throw new Error("Fixture cleanup incomplete; preserve HOME")
  checks.push({ method: "owned execution/container cleanup", status: "pass" })
  await Bun.write(join(root, "result.json"), JSON.stringify(result, null, 2) + "\n")
  await Bun.write(join(root, "synthetic-stderr.txt"), authenticatedMail ? "Omitted: authenticated container stderr is not persisted.\n" : stderr)
  await Bun.write(join(root, "protocol-trace.json"), JSON.stringify(trace, null, 2) + "\n")
  await Bun.write(join(root, "qualification-audit.jsonl"), await Bun.file(join(root, "home", "logs", "audit.jsonl")).text())
  console.log(JSON.stringify({ name, evidence: join(root, "result.json"), passed: checks.filter((x) => x.status === "pass").length, failures: checks.filter((x) => x.status === "failed") }))
}
