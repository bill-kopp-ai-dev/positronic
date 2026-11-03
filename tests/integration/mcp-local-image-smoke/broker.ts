import assert from "node:assert/strict"
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ManagedServers } from "../../../packages/positronic-mcp-docker/src/managed"
import { Paths } from "../../../packages/positronic-projects/src/index"
import { assertFixtureClean } from "./lifecycle"
import { withTimeout } from "../../../packages/opencode/src/util/timeout"

const binary = process.argv[2]
if (!binary) throw new Error("Pass the compiled opencode binary")
const root = await mkdtemp(join(tmpdir(), "positronic-i15-broker-"))
const home = join(root, "home")
await mkdir(home, { mode: 0o700 })
const config = join(root, "opencode.json")
await writeFile(config, JSON.stringify({ autoupdate: false }))
const environment = {
  ...process.env,
  HOME: root,
  POSITRONIC_HOME: home,
  POSITRONIC_PROJECTS: root,
  XDG_DATA_HOME: join(root, "data"),
  XDG_CONFIG_HOME: join(root, "config"),
  XDG_STATE_HOME: join(root, "state"),
  XDG_CACHE_HOME: join(root, "cache"),
  OPENCODE_CONFIG: config,
  OPENCODE_DISABLE_MODELS_FETCH: "true",
  EXPERIMENTAL_POSITRONIC: "true",
  OPENCODE_SERVER_PASSWORD: "isolated-fixture-password",
}
const managed = new ManagedServers(Paths.resolvePositronicPaths(environment))
const image = Bun.spawnSync(["docker", "image", "inspect", "positronic-mcp-i15-fixture:local", "--format", "{{.Id}}"], {
  stdout: "pipe",
})
  .stdout.toString()
  .trim()
await managed.authorizeLocalImage(image, 0)
const install = await managed.install({
  id: "broker-fixture",
  displayName: "Fixture",
  description: "",
  version: "1",
  scope: "global",
  source: { type: "local-image", imageId: image },
})
await managed.saveConfig(
  install.id,
  undefined,
  { network: "none", mounts: [], allowedTools: ["ping"], env: { POSITRONIC_FIXTURE_MODE: "ignore-eof" } },
  0,
)
await managed.activate(install.id, true, install.revision)
const credentials = { Authorization: `Basic ${Buffer.from("opencode:isolated-fixture-password").toString("base64")}` }
const results: string[] = []

async function start() {
  const child = Bun.spawn([binary!, "serve", "--hostname", "127.0.0.1", "--port", "0"], {
    cwd: root,
    env: environment,
    stdout: "pipe",
    stderr: "inherit",
  })
  const reader = child.stdout.getReader()
  const url = { value: "" }
  const reading = (async () => {
    while (!url.value) {
      const next = await reader.read()
      if (next.done) throw new Error("broker exited before listen")
      url.value = new TextDecoder().decode(next.value).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0] ?? ""
    }
  })()
  await withTimeout(reading, 30_000).catch(async (cause) => {
    child.kill("SIGTERM")
    await child.exited
    throw cause
  })
  reader.releaseLock()
  assert(url.value)
  return { child, url: url.value }
}

async function state(url: string) {
  const response = await fetch(`${url}/mcp?${new URLSearchParams({ directory: root })}`, {
    headers: credentials,
    signal: AbortSignal.timeout(30_000),
  })
  assert.equal(response.status, 200)
  return (await response.json()) as Record<string, { status: string }>
}

let server = await start()
try {
  const readiness = Date.now() + 20_000
  while ((await state(server.url))[install.id]?.status !== "connected") {
    assert(Date.now() < readiness, "MCP did not become ready")
    await Bun.sleep(100)
  }
  const runs = await readdir(join(home, "mcp/executions"))
  assert.equal(runs.length, 1)
  await Promise.all(Array.from({ length: 10 }, () => state(server.url)))
  assert.deepEqual(await readdir(join(home, "mcp/executions")), runs)
  results.push("initial and concurrent refreshes reuse one execution")
  const duplicate = Bun.spawn([binary, "serve", "--hostname", "127.0.0.1", "--port", "0"], {
    cwd: root,
    env: environment,
    stdout: "ignore",
    stderr: "ignore",
  })
  assert.notEqual(await duplicate.exited, 0)
  results.push("second serve on another port refuses the same HOME")
  const saved = await managed.config(install.id)
  await managed.saveConfig(
    install.id,
    undefined,
    { network: "none", mounts: [], allowedTools: ["ping"], env: { POSITRONIC_FIXTURE_MODE: "normal" } },
    saved!.revision,
  )
  assert.equal((await state(server.url))[install.id]?.status, "connected")
  const changed = await readdir(join(home, "mcp/executions"))
  assert.equal(changed.length, 1)
  assert.notDeepEqual(changed, runs)
  results.push("profile refresh replaces and removes the previous execution")
  const current = await managed.inspect(install.id)
  await managed.activate(install.id, false, current.revision)
  await state(server.url)
  await assertFixtureClean(managed, home)
  results.push("disable closes the connected execution")
  const disabled = await managed.inspect(install.id)
  await managed.activate(install.id, true, disabled.revision)
  assert.equal((await state(server.url))[install.id]?.status, "connected")
  const crashed = (await readdir(join(home, "mcp/executions")))[0]!
  const oldOwner = JSON.parse(await readFile(join(home, "mcp/executions", crashed, "owner.json"), "utf8"))
  server.child.kill("SIGKILL")
  await server.child.exited
  server = await start()
  assert.equal((await state(server.url))[install.id]?.status, "connected")
  assert(!(await readdir(join(home, "mcp/executions"))).includes(crashed))
  assert.equal(
    Bun.spawnSync(["docker", "ps", "-aq", "--filter", `id=${oldOwner.container}`], { stdout: "pipe" })
      .stdout.toString()
      .trim(),
    "",
  )
  results.push("server SIGKILL and restart recover old ownership before reconnect")
  const last = await managed.inspect(install.id)
  await managed.delete(last.id, last.revision, last.id)
  await state(server.url)
  await assertFixtureClean(managed, home)
  results.push("delete closes the execution")
} finally {
  server.child.kill("SIGTERM")
  await server.child.exited
  await assertFixtureClean(managed, home)
  await rm(root, { recursive: true, force: true })
}
console.log(JSON.stringify({ results, success: true, cleanup: { containers: 0, pendingExecutions: 0 } }, null, 2))
