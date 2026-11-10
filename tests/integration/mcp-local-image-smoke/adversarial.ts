import assert from "node:assert/strict"
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Client } from "../../../packages/opencode/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js"
import { StdioClientTransport } from "../../../packages/opencode/node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js"
import { managedStdio } from "../../../packages/opencode/src/mcp/managed-stdio"
import { ManagedServers } from "../../../packages/positronic-mcp-docker/src/managed"
import { homeIdentity } from "../../../packages/positronic-mcp-docker/src/execution"
import { Paths } from "../../../packages/positronic-projects/src/index"
import { discoverManagedTools } from "../../../packages/opencode/src/server/routes/instance/httpapi/mcp-discovery"
import { assertFixtureClean } from "./lifecycle"

async function docker(args: string[]) {
  const child = Bun.spawn(["docker", ...args], { stdout: "pipe", stderr: "ignore", timeout: 20_000 })
  const [output, code] = await Promise.all([new Response(child.stdout).text(), child.exited])
  assert.equal(code, 0, `docker ${args[0]} failed`)
  return output.trim()
}

function fixture(home: string, image: string, mode = "normal") {
  const managed = new ManagedServers(
    Paths.resolvePositronicPaths({ HOME: home, POSITRONIC_HOME: home, POSITRONIC_PROJECTS: home }),
  )
  const command = [
    "docker",
    "run",
    "--rm",
    "--pull=never",
    "--init",
    "--interactive",
    "--network",
    "none",
    "--label",
    "io.positronic.managed=mcp",
    "--label",
    `io.positronic.home=${homeIdentity(home)}`,
    "--label", "io.positronic.server-name=fixture",
    "--label", `io.positronic.server=${homeIdentity("fixture")}`,
    "--env",
    `POSITRONIC_FIXTURE_MODE=${mode}`,
    image,
  ]
  const transport = managedStdio({ command: command[0]!, args: command.slice(1), stderr: "ignore" }, managed)
  const client = new Client({ name: "i15-adversarial", version: "1" })
  return { managed, command, transport, client }
}

async function until(check: () => Promise<boolean>) {
  const deadline = Date.now() + 20_000
  while (!(await check())) {
    assert(Date.now() < deadline, "condition timed out")
    await Bun.sleep(50)
  }
}

if (process.argv[2] === "owner-child") {
  const owned = fixture(process.argv[3]!, process.argv[4]!, "ignore-eof")
  await owned.client.connect(owned.transport)
  console.log("ready")
  await new Promise(() => {})
  process.exit(0)
}

const imageTag = `positronic-mcp-p3-${crypto.randomUUID()}:fixture`
await docker(["build", "--pull=false", "--build-arg", `FIXTURE_BASE=${process.env.POSITRONIC_FIXTURE_BASE ?? "alpine:3.20"}`, "--tag", imageTag, import.meta.dir])
const image = await docker(["image", "inspect", imageTag, "--format", "{{.Id}}"])
const root = await mkdtemp(join(tmpdir(), "positronic-i15-adversarial-"))
const home = join(root, "home")
const cases: { scenario: string; passed: boolean }[] = []
const legacyName = `positronic-i15-repro-${crypto.randomUUID()}`
const legacy = new StdioClientTransport({
  command: "docker",
  args: [
    "run",
    "--pull=never",
    "--rm",
    "--init",
    "--interactive",
    "--network",
    "none",
    "--name",
    legacyName,
    "--env",
    "POSITRONIC_FIXTURE_MODE=ignore-eof",
    image,
  ],
  stderr: "ignore",
})
const legacyClient = new Client({ name: "i15-before", version: "1" })
try {
  await legacyClient.connect(legacy)
  process.kill(legacy.pid!, "SIGKILL")
  await Bun.sleep(200)
  await legacyClient.close()
  assert.equal(await docker(["inspect", "--format", "{{.State.Running}}", legacyName]), "true")
  cases.push({ scenario: "legacy CLI SIGKILL leaves a running container (reproduced)", passed: true })
} finally {
  await legacyClient.close().finally(() => legacy.close())
  await docker(["rm", "--force", legacyName])
}

const active = new Set<ReturnType<typeof fixture>>()
try {
  for (const mode of ["normal", "ignore-eof", "list-error", "initialize-hang", "call-hang"]) {
    const owned = fixture(home, image, mode)
    active.add(owned)
    try {
      if (mode === "initialize-hang") {
        await assert.rejects(owned.client.connect(owned.transport, { timeout: 100 }))
      } else {
        await owned.client.connect(owned.transport)
        if (mode === "list-error") await assert.rejects(owned.client.listTools())
        else {
          assert.equal((await owned.client.listTools()).tools[0]?.name, "ping")
          if (mode === "call-hang")
            await assert.rejects(owned.client.callTool({ name: "ping" }, undefined, { timeout: 100 }))
        }
      }
    } finally {
      await owned.client.close().finally(() => owned.transport.close())
      active.delete(owned)
    }
    await assertFixtureClean(owned.managed, home)
    cases.push({ scenario: mode, passed: true })
  }
  const a = fixture(home, image, "ignore-eof")
  const b = fixture(home, image)
  active.add(a)
  active.add(b)
  await Promise.all([a.client.connect(a.transport), b.client.connect(b.transport)])
  const before = await readdir(join(home, "mcp/executions"))
  assert.equal(before.length, 2)
  assert((await a.managed.recoverExecutions()).every((run) => run.status === "live"))
  process.kill(a.transport.pid!, "SIGKILL")
  await until(async () => (await readdir(join(home, "mcp/executions"))).length === 1)
  assert.equal((await b.client.callTool({ name: "ping" })).isError, undefined)
  await b.client.close().finally(() => b.transport.close())
  active.delete(a)
  active.delete(b)
  await assertFixtureClean(a.managed, home)
  cases.push({ scenario: "CLI SIGKILL cleans A and preserves live B; recovery preserves live owners", passed: true })

  const cancelled = fixture(home, image)
  active.add(cancelled)
  const starting = cancelled.transport.start()
  const closing = cancelled.transport.close()
  await assert.rejects(starting)
  await closing
  active.delete(cancelled)
  await assertFixtureClean(cancelled.managed, home)
  cases.push({ scenario: "cancellation before CID publication", passed: true })

  const discovery = fixture(home, image, "list-error")
  const result = await discoverManagedTools(discovery.command, discovery.managed)
  assert(result.error)
  await assertFixtureClean(discovery.managed, home)
  cases.push({ scenario: "HTTP/CLI shared discovery error cleans container", passed: true })

  const child = Bun.spawn([process.execPath, import.meta.path, "owner-child", home, image], {
    stdout: "pipe",
    stderr: "inherit",
  })
  try {
    const reader = child.stdout.getReader()
    const ready = await reader.read()
    assert(new TextDecoder().decode(ready.value).includes("ready"))
    reader.releaseLock()
  } finally {
    child.kill("SIGKILL")
    await child.exited
  }
  const recordPath = join(home, "mcp/executions", (await readdir(join(home, "mcp/executions")))[0]!, "owner.json")
  const record = JSON.parse(await readFile(recordPath, "utf8"))
  await writeFile(recordPath, JSON.stringify({ ...record, engine: "unavailable-fixture-engine" }))
  const recovery = fixture(home, image).managed
  assert((await recovery.recoverExecutions()).every((run) => run.status === "ambiguous"))
  assert.equal(JSON.parse(await readFile(recordPath, "utf8")).state, record.state)
  await writeFile(recordPath, JSON.stringify(record))
  await writeFile(recordPath, JSON.stringify({ ...record, docker: ["--host", "unix:///tmp/positronic-i15-no-engine.sock"] }))
  assert((await recovery.recoverExecutions()).every((run) => run.status === "ambiguous"))
  await writeFile(recordPath, JSON.stringify(record))
  cases.push({ scenario: "Engine unavailable retains recoverable ownership", passed: true })
  const recovered = (await Promise.all([recovery.recoverExecutions(), recovery.recoverExecutions()])).flat()
  assert(recovered.some((run) => run.status === "recovered"))
  await assertFixtureClean(recovery, home)
  cases.push({ scenario: "broker SIGKILL; wrong Engine retains evidence; restart recovers", passed: true })
  console.log(
    JSON.stringify({ image, cases, cleanup: { containers: 0, pendingExecutions: 0 }, success: true }, null, 2),
  )
} catch (cause) {
  console.error(JSON.stringify({ success: false, cases, retainedFixture: root }))
  throw cause
} finally {
  await Promise.all([...active].map((owned) => owned.client.close().finally(() => owned.transport.close())))
  await assertFixtureClean(fixture(home, image).managed, home)
  await rm(root, { recursive: true, force: true })
  await docker(["image", "rm", imageTag])
}
