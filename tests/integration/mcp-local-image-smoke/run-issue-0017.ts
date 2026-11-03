// Run from packages/opencode. Real Engine and HTTP handlers; isolated HOME.
import { mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect } from "bun:test"
import { Paths } from "../../../packages/positronic-projects/src/index"
import { ManagedServers, type TransitionPreview } from "../../../packages/positronic-mcp-docker/src/managed"
import { contextInventory, assertContextClean, assertFixtureClean } from "./lifecycle"

async function command(args: string[]) {
  const child = Bun.spawn(args, { stdout: "pipe", stderr: "pipe" })
  const [output, error, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
  if (code !== 0) throw new Error(error || `${args[0]} failed`)
  return output.trim()
}

if (process.argv[2] === "recover") {
  const root = process.argv[3]!
  const managed = new ManagedServers(Paths.resolvePositronicPaths({ HOME: root, POSITRONIC_HOME: join(root, "home"), POSITRONIC_PROJECTS: root }))
  console.log(await assertFixtureClean(managed, join(root, "home")))
  process.exit(0)
}

if (!process.env.POSITRONIC_ISSUE17_ROOT) {
  const root = await mkdtemp(join(tmpdir(), "positronic-issue17-"))
  console.log(`Fixture evidence: ${root}`)
  const environment: Record<string, string> = {
    PATH: process.env.PATH!, HOME: root, POSITRONIC_ISSUE17_ROOT: root,
    POSITRONIC_HOME: join(root, "home"), POSITRONIC_PROJECTS: root,
    OPENCODE_TEST_HOME: root, OPENCODE_TEST_MANAGED_CONFIG_DIR: join(root, "managed"),
    OPENCODE_DISABLE_MODELS_FETCH: "true", OPENCODE_DISABLE_AUTOUPDATE: "true",
    OPENCODE_CONFIG: join(root, "opencode.json"), EXPERIMENTAL_POSITRONIC: "true",
    OPENCODE_SERVER_PASSWORD: crypto.randomUUID(),
  }
  for (const name of ["DOCKER_CONTEXT", "DOCKER_HOST", "DOCKER_CONFIG", "NOTES_IMAGE"])
    if (process.env[name]) environment[name] = process.env[name]!
  for (const kind of ["DATA", "CONFIG", "STATE", "CACHE"])
    environment[`XDG_${kind}_HOME`] = join(root, kind.toLowerCase())
  await writeFile(environment.OPENCODE_CONFIG!, JSON.stringify({ autoupdate: false, experimental: { positronic: { memory: { backend: "sqlite" } } } }))
  const child = Bun.spawn([process.execPath, import.meta.path], { env: environment, stdout: "inherit", stderr: "inherit" })
  const code = await child.exited
  const managed = new ManagedServers(Paths.resolvePositronicPaths({ HOME: root, POSITRONIC_HOME: join(root, "home"), POSITRONIC_PROJECTS: root }))
  await assertFixtureClean(managed, join(root, "home"))
  process.exit(code)
}

const root = process.env.POSITRONIC_ISSUE17_ROOT
const home = process.env.POSITRONIC_HOME!
const project = join(root, "Projects", "first")
const vault = join(root, "vault")
await mkdir(join(project, ".positronic"), { recursive: true })
await writeFile(join(project, ".positronic", "project.json"), JSON.stringify({ schemaVersion: 1, displayName: "first", createdAt: 0 }))
await mkdir(vault, { mode: 0o700 })
const managed = new ManagedServers(Paths.resolvePositronicPaths())
const notesImage = process.env.NOTES_IMAGE ?? "sha256:ef4082ef13905cdaa0da23830bcc6c5b88ca3beb30074e11d56593d11a097460"
const user = await command(["docker", "image", "inspect", notesImage, "--format", "{{.Config.User}}"])
expect(user).toBe("65532:65532")
const fixtureTag = `positronic-issue17:${crypto.randomUUID()}`
await command(["docker", "build", "--pull=false", "-q", "-t", fixtureTag, import.meta.dir])
const image = await command(["docker", "image", "inspect", fixtureTag, "--format", "{{.Id}}"])
const engine = await command(["docker", "info", "--format", "{{.ID}}"])
const docker = process.env.DOCKER_HOST && !process.env.DOCKER_CONTEXT
  ? ["--host", process.env.DOCKER_HOST] : ["--context", await command(["docker", "context", "show"]) ]
for (const id of ["agentmail", "notes"]) {
  await managed.authorizeLocalImage(id === "notes" ? notesImage : image, (await managed.localImageAuthorizations()).revision)
  const installed = await managed.install({ id, displayName: id, description: "Issue 0017 fixture", version: "1", scope: "global",
    source: { type: "local-image", imageId: id === "notes" ? notesImage : image } })
  await managed.saveConfig(id, undefined, { network: "none", mounts: id === "notes" ? [{ source: vault, target: "/vault", readonly: false }] : [],
    allowedTools: [id === "notes" ? "notes_get_status" : "ping"] }, 0)
  await managed.activate(id, true, installed.revision)
}

const { Server } = await import("../../../packages/opencode/src/server/server")
const { AppRuntime } = await import("../../../packages/opencode/src/effect/app-runtime")
const { InstanceStore } = await import("../../../packages/opencode/src/project/instance-store")
const { MCP } = await import("../../../packages/opencode/src/mcp")
const { ensureMcpOperatorToken } = await import("../../../packages/opencode/src/server/routes/instance/httpapi/middleware/authorization")
const server = Bun.serve({ hostname: "127.0.0.1", port: 0, idleTimeout: 0, fetch: Server.Default().app.fetch })
const headers = { Authorization: `Basic ${btoa(`opencode:${process.env.OPENCODE_SERVER_PASSWORD}`)}`,
  "x-positronic-operator": await ensureMcpOperatorToken(), "content-type": "application/json" }
type Runtime = { status: string; message?: string; warnings?: string[] }
type Inventory = { runtime: Record<string, Runtime> }
async function request<T>(path: string, payload?: unknown) {
  const response = await fetch(`${server.url}${path}?directory=${encodeURIComponent(project)}`, {
    headers, method: payload === undefined ? "GET" : "POST", body: payload === undefined ? undefined : JSON.stringify(payload),
    signal: AbortSignal.timeout(60_000),
  })
  const value: unknown = await response.json()
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status} ${JSON.stringify(value)}`)
  return value as T
}
const base = "experimental/positronic/mcp/"
const reconnect = (id: string) => request<Record<string, Runtime>>(`${base}managed/command`, { action: "reconnect", id })
const probe = () => AppRuntime.runPromise(InstanceStore.Service.use((store) => store.provide({ directory: project }, MCP.Service.use((mcp) => mcp.tools()))))
const assertions: string[] = []
try {
  const failure = await reconnect("notes")
  expect(failure.notes!.status).toBe("degraded")
  expect(failure.notes!.message).toContain("container-vault-access-denied (initialize)")
  expect((await probe()).notes_notes_get_status).toBeUndefined()
  const audit = (await readFile(join(home, "logs", "audit.jsonl"), "utf8")).split("\n").filter(Boolean).map((line) => JSON.parse(line) as { result: string; code?: string; stderr?: string })
  expect(audit.some((event) => event.result === "failed" && event.code === "container-vault-access-denied" && event.stderr?.includes("not readable and writable"))).toBe(true)
  assertions.push("real Notes 0700 refusal: degraded, tools absent, safe stderr audited after cleanup")

  await command(["setfacl", "-m", "u:65532:rwx", vault])
  expect((await reconnect("notes")).notes!.status).toBe("ready")
  const tools = await probe()
  const tool = Object.values(tools).find((item) => item.def.name === "notes_get_status")
  expect(tool).toBeDefined()
  const result = await tool!.client.callTool({ name: "notes_get_status", arguments: {} })
  expect("isError" in result && result.isError).not.toBe(true)
  assertions.push("restricted ACL for UID 65532 restores real notes_get_status")

  for (const targetScope of ["local", "global"] as const) {
    // Notes is last in both passes, matching the operator's sequence.
    for (const id of ["agentmail", "notes"]) {
      const before = await managed.inspect(id)
      const preview = await request<TransitionPreview>(`${base}preview-scope-transition`, {
        id, targetScope, expectedServerRevision: before.revision,
        projectKeys: targetScope === "local" ? [Paths.projectKeyForPath(project)] : [],
        mountDecisions: { [targetScope === "local" ? Paths.projectKeyForPath(project) : "global"]: "reuse" }, activateWhenReady: true,
      })
      expect(preview.blockers).toEqual([])
      const payload = { proposal: preview.proposal, previewToken: preview.previewToken, idempotencyKey: crypto.randomUUID(), confirmationId: id }
      const applied = await request<{ runtime: Record<string, Runtime> }>(`${base}apply-scope-transition`, payload)
      expect(applied.runtime[id]!.status).toBe("ready")
      expect((await managed.inspect(id)).configurationId).not.toBe(before.configurationId)
      expect((await request<{ runtime: Record<string, Runtime> }>(`${base}apply-scope-transition`, payload)).runtime[id]!.status).toBe("ready")
      const inventory = await contextInventory(home, project, docker, engine)
      expect(inventory.containers).toHaveLength(2)
      expect(inventory.records).toHaveLength(2)
      expect(inventory.records.map((record) => record.container).sort()).toEqual(inventory.containers.map((container) => container.container).sort())
    }
  }
  assertions.push("HTTP Global → Local → Global, notes last, new configurationId, idempotent retry, exactly 2 matching CIDs/records")

  const config = (await managed.config("agentmail"))!
  const secret = `DO-NOT-PUBLISH-${crypto.randomUUID()}`
  await managed.saveConfig("agentmail", undefined, { ...config, env: { POSITRONIC_FIXTURE_MODE: "stderr-exit", POSITRONIC_FIXTURE_SECRET: secret } }, config.revision)
  const concurrent = await Promise.all([reconnect("agentmail"), reconnect("agentmail")])
  expect(concurrent.every((item) => item.agentmail!.status === "degraded")).toBe(true)
  expect(JSON.stringify(concurrent)).not.toContain(secret)
  expect(await readFile(join(home, "logs", "audit.jsonl"), "utf8")).not.toContain(secret)
  const updated = (await managed.config("agentmail"))!
  await managed.saveConfig("agentmail", undefined, { ...updated, env: { POSITRONIC_FIXTURE_MODE: "list-error" } }, updated.revision)
  expect((await reconnect("agentmail")).agentmail!.message).toContain("mcp-tools-list-failed")
  assertions.push("concurrent reconnect failures serialize; stderr secrets suppressed; tools/list failure distinguished")

  const legacy = await command(["docker", "create", "--label", "percival.mcp-docker.managed-by=percival-broker", "--label", "percival.mcp-docker.server-id=notes", image])
  try {
    const inventory = await request<Inventory>(`${base}installed`)
    expect(inventory.runtime.notes!.warnings?.join(" ")).toContain("legacy-label-schema")
    expect(await command(["docker", "inspect", legacy, "--format", "{{.State.Status}}"])).toBe("created")
  } finally {
    await command(["docker", "rm", legacy])
  }
  assertions.push("legacy labels reported, container untouched")

  const notes = await managed.inspect("notes")
  const label = managed.command(notes, (await managed.config("notes"))!).find((value) => value.startsWith("io.positronic.server="))!.split("=")[1]
  const inventory = await contextInventory(home, project, docker, engine)
  const container = inventory.containers.find((item) => item.server === label)!
  await command(["docker", "stop", "--time", "1", container.container])
  const deadline = Date.now() + 20_000
  while (true) {
    const observed = await request<Inventory>(`${base}installed`)
    if (observed.runtime.notes!.status === "degraded" && observed.runtime.notes!.message?.includes("transport-closed (close)")) break
    if (Date.now() >= deadline) throw new Error("post-handshake closure was not observed")
    await Bun.sleep(100)
  }
  assertions.push("unexpected post-handshake exit distinguished from initialize failure, read-only inventory never reconnects")
} finally {
  await request("instance/dispose", {})
  await assertContextClean(home, project, docker, engine)
  await server.stop(true)
  await assertFixtureClean(managed, home)
  await command(["docker", "image", "rm", fixtureTag])
  await writeFile(join(root, "result.json"), JSON.stringify({ assertions, executions: await readdir(join(home, "mcp", "executions")) }, null, 2))
}
console.log(JSON.stringify({ passed: assertions, cleanup: "zero fixture containers/executions" }, null, 2))
process.exit(0)
