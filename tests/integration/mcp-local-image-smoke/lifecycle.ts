import { readFile, readdir } from "node:fs/promises"
import { isAbsolute, join } from "node:path"
import { Schema } from "../../../packages/positronic-mcp-docker/node_modules/effect/dist/index.js"
import { homeIdentity } from "../../../packages/positronic-mcp-docker/src/execution"
import type { ManagedServers } from "../../../packages/positronic-mcp-docker/src/managed"

export async function assertFixtureClean(managed: ManagedServers, home: string) {
  await managed.recoverExecutions()
  const child = Bun.spawn(
    ["docker", "ps", "--all", "--quiet", "--filter", `label=io.positronic.home=${homeIdentity(home)}`],
    {
      stdout: "pipe",
      stderr: "ignore",
      timeout: 10_000,
    },
  )
  const [output, code] = await Promise.all([new Response(child.stdout).text(), child.exited])
  if (code !== 0 || output.trim())
    throw new Error("Fixture cleanup failed: owned containers remain or Engine unavailable")
  if ((await executionDirectories(home)).length)
    throw new Error("Fixture has pending execution records; retain HOME for diagnosis")
  return { containers: 0, pendingExecutions: 0 }
}

const Owner = Schema.Struct({
  version: Schema.Literals([1, 2]),
  run: Schema.String,
  home: Schema.String,
  context: Schema.String,
  server: Schema.String,
  engine: Schema.String,
  state: Schema.Literals(["creating", "acquired", "cleanup-pending"]),
  container: Schema.optional(Schema.String),
})

export async function contextInventory(home: string, directory: string, docker: readonly string[], engine: string) {
  if (!isAbsolute(home) || !isAbsolute(directory)) throw new Error("Fixture HOME and context must be absolute")
  if ((await invoke(docker, ["info", "--format", "{{.ID}}"])).trim() !== engine)
    throw new Error("Fixture Engine identity changed")
  const records = await Promise.all(
    (await executionDirectories(home)).map(async (run) => {
      const file = join(home, "mcp", "executions", run, "owner.json")
      const text = await readFile(file, "utf8").catch(async (cause: NodeJS.ErrnoException) => {
        // A finalizer can remove a run between readdir and readFile. Only accept
        // ENOENT when the run itself has disappeared; unreadable records fail.
        if (cause.code === "ENOENT" && !(await executionDirectories(home)).includes(run)) return undefined
        throw cause
      })
      if (text === undefined) return undefined
      const record = Schema.decodeUnknownSync(Schema.fromJsonString(Owner))(text)
      if (
        record.run !== run ||
        !/^[a-f0-9-]{36}$/.test(run) ||
        record.home !== homeIdentity(home) ||
        !/^[a-f0-9]{64}$/.test(record.context) ||
        !/^[a-f0-9]{64}$/.test(record.server) ||
        !engine ||
        record.engine !== engine ||
        (record.state === "acquired" && !record.container) ||
        (record.container !== undefined && !/^[a-f0-9]{64}$/.test(record.container))
      )
        throw new Error("Fixture execution identity is ambiguous; retain HOME")
      return record
    }),
  )
  const containers = (
    await invoke(docker, [
      "ps",
      "--all",
      "--no-trunc",
      "--format",
      '{{.ID}} {{.Label "io.positronic.run"}} {{.Label "io.positronic.server"}}',
      "--filter",
      "label=io.positronic.managed=mcp",
      "--filter",
      `label=io.positronic.home=${homeIdentity(home)}`,
      "--filter",
      `label=io.positronic.context=${homeIdentity(directory)}`,
    ])
  )
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const values = line.split(" ")
      if (!/^[a-f0-9]{64}$/.test(values[0]!) || !/^[a-f0-9-]{36}$/.test(values[1]!) || !values[2])
        throw new Error("Fixture container ownership is ambiguous")
      return { container: values[0]!, run: values[1]!, server: values[2]! }
    })
  return {
    containers: containers.sort((a, b) => a.container.localeCompare(b.container)),
    records: records
      .filter((record): record is NonNullable<typeof record> => record !== undefined)
      .filter((record) => record.context === homeIdentity(directory))
      .sort((a, b) => a.run.localeCompare(b.run)),
  }
}

export async function assertContextClean(
  home: string,
  directory: string,
  docker: readonly string[],
  engine: string,
  timeout = 60_000,
) {
  const deadline = Date.now() + timeout
  while (true) {
    const inventory = await contextInventory(home, directory, docker, engine)
    if (!inventory.containers.length && !inventory.records.length) return { containers: 0, pendingExecutions: 0 }
    if (Date.now() >= deadline) throw new Error("Context cleanup failed; retain manifest and HOME for diagnosis")
    await Bun.sleep(200)
  }
}

export async function disposeFixtureContext(input: {
  endpoint: string
  headers: Record<string, string>
  home: string
  directory: string
  docker: readonly string[]
  engine: string
}) {
  if (!isAbsolute(input.directory)) throw new Error("Fixture disposal requires an absolute context")
  if (Object.keys(input.headers).some((name) => name.toLowerCase().startsWith("x-opencode-")))
    throw new Error("Fixture disposal accepts authentication headers only; context comes from the directory query")
  const url = new URL("/instance/dispose", input.endpoint)
  url.searchParams.set("directory", input.directory)
  const response = await fetch(url, { method: "POST", headers: input.headers, signal: AbortSignal.timeout(60_000) })
  if (!response.ok || (await response.json()) !== true) throw new Error("Fixture instance disposal failed")
  return assertContextClean(input.home, input.directory, input.docker, input.engine)
}

async function executionDirectories(home: string): Promise<string[]> {
  return readdir(join(home, "mcp", "executions")).catch((cause: NodeJS.ErrnoException) => {
    if (cause.code === "ENOENT") return []
    throw cause
  })
}

async function invoke(docker: readonly string[], arguments_: readonly string[]) {
  const child = Bun.spawn(["docker", ...docker, ...arguments_], { stdout: "pipe", stderr: "ignore", timeout: 10_000 })
  const [output, code] = await Promise.all([new Response(child.stdout).text(), child.exited])
  if (code !== 0) throw new Error("Fixture Engine unavailable; cleanup unverified")
  return output
}
