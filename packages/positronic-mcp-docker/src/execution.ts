import { createHash } from "node:crypto"
import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { Schema } from "effect"
import { enabled, request } from "./bridge"

const prefix = "io.positronic"
const uuid = /^[a-f0-9-]{36}$/
const cid = /^[a-f0-9]{64}$/
const serverName = /^[a-z0-9][a-z0-9_-]{0,62}$/
const RecordSchema = Schema.Struct({
  version: Schema.Literal(1),
  run: Schema.String,
  home: Schema.String,
  context: Schema.optional(Schema.String),
  server: Schema.optional(Schema.String),
  machine: Schema.String,
  boot: Schema.String,
  pid: Schema.Number,
  start: Schema.String,
  docker: Schema.Array(Schema.String),
  engine: Schema.String,
  state: Schema.Literals(["creating", "acquired", "cleanup-pending"]),
  container: Schema.optional(Schema.String),
})
type RunRecord = Schema.Schema.Type<typeof RecordSchema>

export class CleanupPending extends Error {
  constructor(
    readonly run: string,
    cause?: unknown,
  ) {
    super(`MCP cleanup-pending: ${run}; ownership retained for recovery`, { cause })
  }
}

/** Stable identity only. Per-execution labels are added during acquisition. */
export function homeIdentity(home: string) {
  return createHash("sha256").update(resolve(home)).digest("hex")
}

export function isManagedCommand(home: string, command: readonly string[]) {
  return (
    command[0] === "docker" &&
    command[1] === "run" &&
    command.includes(`${prefix}.managed=mcp`) &&
    command.includes(`${prefix}.home=${homeIdentity(home)}`)
  )
}

export function containerName(run: string, command: readonly string[]) {
  const label = `${prefix}.server-name=`
  const server = command.find((value) => value.startsWith(label))?.slice(label.length)
  if (!server || !serverName.test(server)) return `positronic-mcp-${run}`
  return `positronic-mcp-${server.replaceAll("_", "-")}-${run.replaceAll("-", "").slice(0, 12)}`
}

export class Executions {
  constructor(private readonly home: string) {}

  async acquire(command: readonly string[], contextDirectory?: string) {
    if (!isManagedCommand(this.home, command)) throw new Error("Not a managed MCP command")
    if (enabled()) {
      const acquired = await request<{ run: string; container: string }>("acquire", [command, contextDirectory ?? process.cwd()])
      return {
        ...acquired,
        command: ["bun", "/opt/positronic/runtime/mcp-stdio.ts", acquired.run],
        observe: () => request<"running" | "engine-unavailable" | "identity-mismatch" | "container-not-running">("observe", [acquired.run]),
        close: () => request<void>("close", [acquired.run]),
      }
    }
    await this.recover()
    const owner = await identity()
    if (!owner.machine || !owner.boot || !owner.start || owner.start === "unknown")
      throw new Error("MCP execution ownership requires Linux process identity")
    const run = crypto.randomUUID()
    const directory = join(this.home, "mcp", "executions", run)
    const docker =
      process.env.DOCKER_HOST && !process.env.DOCKER_CONTEXT
        ? ["--host", process.env.DOCKER_HOST]
        : ["--context", (await invoke([], ["context", "show"])).trim()]
    const record: RunRecord = {
      version: 1,
      run,
      home: homeIdentity(this.home),
      context: homeIdentity(contextDirectory ?? process.cwd()),
      server: command.find((value) => value.startsWith(`${prefix}.server=`))?.slice(`${prefix}.server=`.length),
      ...owner,
      docker,
      engine: (await invoke(docker, ["info", "--format", "{{.ID}}"])).trim(),
      state: "creating",
    }
    if (!record.engine) throw new Error("Docker Engine identity unavailable")
    await mkdir(directory, { recursive: true, mode: 0o700 })
    await save(directory, record)
    // Creation is awaited independently of the protocol deadline. Cancellation
    // may close the handle, but cannot discard an in-flight create's ownership.
    const container = (
      await invoke(docker, [
        "create",
        ...command.slice(2, -1),
        "--cidfile",
        join(directory, "cid"),
        "--name",
        containerName(run, command),
        "--label",
        `${prefix}.run=${run}`,
        "--label", `${prefix}.context=${record.context}`,
        command.at(-1)!,
      ]).catch(async () => {
        await save(directory, { ...record, state: "cleanup-pending" })
        throw new CleanupPending(run)
      })
    ).trim()
    if (!cid.test(container)) throw new CleanupPending(run)
    const acquired: RunRecord = { ...record, state: "acquired", container }
    await save(directory, acquired)
    const closing: { promise?: Promise<void> } = {}
    return {
      run,
      container,
      command: ["docker", ...docker, "start", "--attach", "--interactive", container],
      observe: async () => {
        const deadline = Date.now() + 3_000
        const engine = await invoke(docker, ["info", "--format", "{{.ID}}"], 3_000).catch(() => undefined)
        if (engine === undefined) return "engine-unavailable" as const
        if (engine.trim() !== record.engine) return "identity-mismatch" as const
        const output = await invoke(docker, ["ps", "--no-trunc", "--quiet", "--filter", `id=${container}`,
          "--filter", `label=${prefix}.home=${record.home}`, "--filter", `label=${prefix}.run=${run}`,
          "--filter", `label=${prefix}.server=${record.server}`], Math.max(1, deadline - Date.now())).catch(() => undefined)
        if (output === undefined) return "engine-unavailable" as const
        return output.trim() === container ? "running" as const : "container-not-running" as const
      },
      close: () =>
        (closing.promise ??= cleanup(directory, acquired).catch(async (cause) => {
          await save(directory, { ...acquired, state: "cleanup-pending" })
          throw new CleanupPending(run, cause)
        })),
    }
  }

  async recover() {
    if (enabled()) return request<{ run: string; status: "ambiguous" | "live" | "recovered" }[]>("recover")
    const directory = join(this.home, "mcp", "executions")
    const entries = await readdir(directory).catch((cause: NodeJS.ErrnoException) => {
      if (cause.code === "ENOENT") return []
      throw cause
    })
    const current = await identity()
    return Promise.all(
      entries
        .filter((run) => uuid.test(run))
        .map(async (run) => {
          const location = join(directory, run)
          const json = Schema.decodeUnknownOption(Schema.UnknownFromJsonString)(
            await readFile(join(location, "owner.json"), "utf8").catch(() => ""),
          )
          const record = Schema.decodeUnknownOption(RecordSchema)(json._tag === "Some" ? json.value : undefined)
          if (record._tag === "None" || record.value.run !== run || record.value.home !== homeIdentity(this.home)) {
            return { run, status: "ambiguous" as const }
          }
          const value = record.value
          if (
            value.machine !== current.machine ||
            !value.machine ||
            !value.boot ||
            !value.start ||
            value.start === "unknown" ||
            !Number.isInteger(value.pid) ||
            value.pid <= 0
          ) {
            return { run, status: "ambiguous" as const }
          }
          const start = await processStart(value.pid)
          if (value.boot === current.boot && start !== undefined && (start === value.start || start === "unknown")) {
            return { run, status: "live" as const }
          }
          if (!current.boot) return { run, status: "ambiguous" as const }
          await cleanup(location, value).catch(async (cause) => {
            await save(location, { ...value, state: "cleanup-pending" })
            throw new CleanupPending(run, cause)
          })
          return { run, status: "recovered" as const }
        }),
    )
  }
}

async function cleanup(directory: string, record: RunRecord) {
  if (record.container && !cid.test(record.container)) throw new CleanupPending(record.run)
  const deadline = Date.now() + 15_000
  const call = (args: readonly string[]) => invoke(record.docker, args, Math.max(1, deadline - Date.now()))
  if (record.docker.length !== 2 || !["--context", "--host"].includes(record.docker[0]!))
    throw new CleanupPending(record.run)
  if ((await call(["info", "--format", "{{.ID}}"])).trim() !== record.engine) throw new CleanupPending(record.run)
  // Querying a responding Engine distinguishes absence from an inspect error.
  const ids = (
    await call([
      "ps",
      "--all",
      "--no-trunc",
      "--quiet",
      "--filter",
      `label=${prefix}.managed=mcp`,
      "--filter",
      `label=${prefix}.home=${record.home}`,
      "--filter",
      `label=${prefix}.run=${record.run}`,
    ])
  )
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (
    ids.some((id) => !cid.test(id)) ||
    ids.length > 1 ||
    (record.container && ids.some((id) => id !== record.container))
  )
    throw new CleanupPending(record.run)
  await Promise.all(
    ids.map(async (id) => {
      // Labels are checked again by ID immediately before destructive operations.
      const labels = await call([
        "inspect",
        "--format",
        `{{index .Config.Labels "${prefix}.home"}} {{index .Config.Labels "${prefix}.run"}}`,
        id,
      ]).catch(() => undefined)
      if (labels === undefined) return // --rm may race this inspection; verify below.
      if (labels.trim() !== `${record.home} ${record.run}`) throw new CleanupPending(record.run)
      await call(["stop", "--time", "3", id]).catch(() => undefined)
      await call(["rm", "--force", id]).catch(() => undefined)
    }),
  )
  while (
    (
      await Promise.all([
        call(["ps", "--all", "--no-trunc", "--quiet", "--filter", `label=${prefix}.run=${record.run}`]),
        record.container ? call(["ps", "--all", "--no-trunc", "--quiet", "--filter", `id=${record.container}`]) : "",
      ])
    ).some((output) => output.trim())
  ) {
    if (Date.now() >= deadline) throw new CleanupPending(record.run)
    await Bun.sleep(100)
  }
  // A crashed/timed-out create may still be accepted by the daemon. Retain its
  // tombstone until a CID was observed; absence alone cannot fence that request.
  if (
    !record.container &&
    !cid.test((await readFile(join(directory, "cid"), "utf8").catch(() => "")).trim()) &&
    !ids.length
  )
    throw new CleanupPending(record.run)
  await rm(directory, { recursive: true, force: true })
}

async function save(directory: string, record: RunRecord) {
  const temporary = join(directory, `owner-${crypto.randomUUID()}.tmp`)
  await writeFile(temporary, JSON.stringify(record) + "\n", { mode: 0o600 })
  await rename(temporary, join(directory, "owner.json"))
}

async function processStart(pid: number) {
  return readFile(`/proc/${pid}/stat`, "utf8")
    .then((text) => text.slice(text.lastIndexOf(")") + 2).split(" ")[19] ?? "unknown")
    .catch((cause: NodeJS.ErrnoException) =>
      cause.code === "ENOENT" || cause.code === "ESRCH" ? undefined : "unknown",
    )
}

async function identity() {
  return {
    machine: (await readFile("/etc/machine-id", "utf8").catch(() => "")).trim(),
    boot: (await readFile("/proc/sys/kernel/random/boot_id", "utf8").catch(() => "")).trim(),
    pid: process.pid,
    start: (await processStart(process.pid)) ?? "",
  }
}

async function invoke(docker: readonly string[], args: readonly string[], timeout = 10_000) {
  const child = Bun.spawn(["docker", ...docker, ...args], { stdout: "pipe", stderr: "ignore", timeout })
  const [output, code] = await Promise.all([new Response(child.stdout).text(), child.exited])
  if (code !== 0) throw new Error(`MCP Docker ${args[0]} failed; check Engine availability`)
  return output
}
