import { createHash } from "node:crypto"
import http from "node:http"
import { mkdir, open, readFile, readdir, readlink, rename, rm } from "node:fs/promises"
import { join, resolve } from "node:path"
import { Schema } from "effect"
import { dockerEnabled, request } from "./bridge"
import { fileLock, LockBusy } from "./file-lock"

const prefix = "io.positronic"
const uuid = /^[a-f0-9-]{36}$/
const cid = /^[a-f0-9]{64}$/
const serverName = /^[a-z0-9][a-z0-9_-]{0,62}$/
const Fields = {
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
}
const RecordSchema = Schema.Union([
  Schema.Struct({ version: Schema.Literal(1), ...Fields }),
  Schema.Struct({
    version: Schema.Literal(2), ...Fields,
    namespace: Schema.String,
    nonce: Schema.String,
    instance: Schema.Struct({ kind: Schema.Literals(["host", "oci"]), container: Schema.optional(Schema.String) }),
    lease: Schema.Struct({ device: Schema.String, inode: Schema.String }),
    // Holders share this lease. The flock owner stays the creating process.
    contexts: Schema.optional(Schema.Array(Schema.String)),
    holders: Schema.optional(Schema.Array(Schema.String)),
  }),
])
const nonce = crypto.randomUUID()
const backends = new Map<string, { pending: ReturnType<typeof fileLock>; users: number }>()
const gates = new Map<string, Promise<void>>()
type Acquired = {
  run: string
  container: string
  holder: string
  joined: boolean
  contexts: string[]
  command: string[]
  observe: () => Promise<"running" | "engine-unavailable" | "identity-mismatch" | "container-not-running">
  memory: () => ReturnType<typeof readMemory>
  close: () => Promise<void>
}
type SharedRun = { add(directory: string): Promise<Acquired> }
const sharedRuns = new Map<string, SharedRun>()
type RunRecord = Schema.Schema.Type<typeof RecordSchema>
type LeaseRecord = Extract<RunRecord, { version: 2 }>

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

export function leaseIdentityMatches(
  record: Pick<LeaseRecord, "instance" | "lease">,
  observed: Pick<LeaseRecord["lease"], "device" | "inode">,
) {
  if (record.lease.inode !== observed.inode) return false
  return record.instance.kind === "oci" || record.lease.device === observed.device
}

/** The container label keeps the first context. Later clients join `contexts`. */
export function contextLabelMatches(
  record: { context?: string; contexts?: readonly string[] },
  label: string | undefined,
) {
  if (!label) return false
  const contexts = record.contexts?.length ? record.contexts : record.context ? [record.context] : []
  return contexts.includes(label)
}

export function leaseOwnerState(
  record: Pick<LeaseRecord, "nonce" | "pid" | "boot" | "instance" | "lease">,
  observed: { busy: boolean; device: string; inode: string },
  current: { nonce: string; pid: number; boot: string },
) {
  if (observed.busy)
    return record.nonce === current.nonce && record.pid === current.pid &&
      observed.device === record.lease.device && observed.inode === record.lease.inode
      ? "live" as const
      : "ambiguous" as const
  if (leaseIdentityMatches(record, observed) ||
    (record.boot.length > 0 && current.boot.length > 0 && record.boot !== current.boot))
    return "dead" as const
  return "ambiguous" as const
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

  async acquire(command: readonly string[], contextDirectory?: string, options?: { share?: boolean }) {
    const key = options?.share ? shareKey(this.home, command) : undefined
    if (!key) return this.acquireOne(command, contextDirectory)
    // One lease owner. Holders are clients of that lease, not a second owner.
    return gate(key, async () => {
      const existing = sharedRuns.get(key)
      if (existing) return existing.add(contextDirectory ?? process.cwd())
      return this.acquireOne(command, contextDirectory, key)
    })
  }

  private async acquireOne(command: readonly string[], contextDirectory?: string, shared?: string) {
    if (!isManagedCommand(this.home, command)) throw new Error("Not a managed MCP command")
    if (dockerEnabled()) {
      const acquired = await request<{ run: string; container: string; holder?: string }>("acquire", [command, contextDirectory ?? process.cwd()])
      return {
        run: acquired.run,
        container: acquired.container,
        holder: acquired.holder ?? acquired.run,
        joined: false,
        contexts: [] as string[],
        command: ["bun", "/opt/positronic/runtime/mcp-stdio.ts", acquired.run, ...(acquired.holder ? [acquired.holder] : [])],
        observe: () => request<"running" | "engine-unavailable" | "identity-mismatch" | "container-not-running">("observe", [acquired.run]),
        memory: () => request<{ status: "available"; bytes: number; source: "container-cgroup-v2" | "docker-engine-api" } | { status: "unavailable"; reason: string }>("memory", [acquired.run]),
        close: () => request<void>("close", acquired.holder ? [acquired.run, acquired.holder] : [acquired.run]),
      }
    }
    const recovered = await this.recover()
    if (recovered.some((record) => record.status === "ambiguous"))
      throw new Error("MCP ownership is ambiguous; reconcile existing executions before acquisition")
    if (await Bun.file(join(this.home, "mcp", "registry.lock")).exists())
      throw new Error("Legacy MCP writer requires coordinated cutover")
    const owner = await identity()
    if (!owner.boot || !owner.start || owner.start === "unknown" || !owner.namespace ||
      (owner.instance.kind === "host" && !owner.machine) ||
      (owner.instance.kind === "oci" && !owner.instance.container))
      throw new Error("MCP execution ownership requires verifiable Linux namespace and instance identity")
    if (owner.instance.kind === "oci" &&
      (await invoke([], ["inspect", "--format", "{{.Id}} {{.State.Running}}", owner.instance.container!])).trim() !== `${owner.instance.container} true`)
      throw new Error("OCI owner identity could not be verified on the selected Engine")
    const run = crypto.randomUUID()
    const directory = join(this.home, "mcp", "executions", run)
    const docker =
      process.env.DOCKER_HOST && !process.env.DOCKER_CONTEXT
        ? ["--host", process.env.DOCKER_HOST]
        : ["--context", (await invoke([], ["context", "show"])).trim()]
    if (process.env.DOCKER_CONTEXT && process.env.DOCKER_HOST) throw new Error("Conflicting Docker endpoint and context")
    const engine = (await invoke(docker, ["info", "--format", "{{.ID}}"])).trim()
    if (!engine) throw new Error("Docker Engine identity unavailable")
    const backend = backends.get(this.home) ?? { pending: fileLock(join(this.home, "mcp", "execution-backend.flock"), 0), users: 0 }
    backends.set(this.home, backend)
    backend.users++
    const release = async () => {
      backend.users--
      if (!backend.users) {
        backends.delete(this.home)
        await (await backend.pending).close()
      }
    }
    const guard = await backend.pending.then(() => fileLock(join(directory, "lease.flock"), 0)).catch(async (cause) => {
      await release().catch(() => {})
      throw cause
    })
    try {
      const record: RunRecord = {
        version: 2,
        lease: { device: guard.device, inode: guard.inode },
        run,
        home: homeIdentity(this.home),
        context: homeIdentity(contextDirectory ?? process.cwd()),
        server: command.find((value) => value.startsWith(`${prefix}.server=`))?.slice(`${prefix}.server=`.length),
        ...owner,
        docker,
        engine,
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
          "--label", `${prefix}.owner=${nonce}`,
          "--label", `${prefix}.instance=${owner.instance.container ?? owner.machine}`,
          "--label", `${prefix}.context=${record.context}`,
          command.at(-1)!,
        ]).catch(async () => {
          await save(directory, { ...record, state: "cleanup-pending" })
          throw new CleanupPending(run)
        })
      ).trim()
      if (!cid.test(container)) throw new CleanupPending(run)
      const holder = crypto.randomUUID()
      const contexts = [record.context ?? homeIdentity(contextDirectory ?? process.cwd())]
      const holders = new Set<string>([holder])
      let published: LeaseRecord = {
        ...record,
        version: 2,
        state: "acquired",
        container,
        contexts,
        holders: [holder],
      }
      await save(directory, published)
      let clientCommand = ["docker", ...docker, "start", "--attach", "--interactive", container]
      let anchor: ReturnType<typeof Bun.spawn> | undefined
      if (shared) {
        const entry = await containerEntry(docker, container).catch(async (cause) => {
          await save(directory, { ...published, state: "cleanup-pending" })
          throw new CleanupPending(run, cause)
        })
        // The image process is PID 1. Stdin stays open so it does not exit and
        // remove the shared container; each holder attaches with docker exec.
        anchor = Bun.spawn(["docker", ...docker, "start", "--attach", "--interactive", container], {
          stdin: "pipe",
          stdout: "ignore",
          stderr: "ignore",
        })
        if (!await waitRunning(docker, container, anchor)) {
          anchor.kill()
          await save(directory, { ...published, state: "cleanup-pending" })
          throw new CleanupPending(run)
        }
        clientCommand = ["docker", ...docker, "exec", "--interactive", container, entry.path, ...entry.args]
      }
      const closing: { promise?: Promise<void> } = {}
      const finish = () =>
        (closing.promise ??= cleanup(directory, published).catch(async (cause) => {
          await save(directory, { ...published, state: "cleanup-pending" })
          throw new CleanupPending(run, cause)
        }).finally(async () => {
          anchor?.kill()
          await guard.close()
          await release()
        }))
      const closeHolder = (id: string) => {
        if (!holders.has(id)) return closing.promise ?? Promise.resolve()
        holders.delete(id)
        published = { ...published, holders: [...holders] }
        if (holders.size) return save(directory, published)
        if (shared) sharedRuns.delete(shared)
        anchor?.kill()
        return finish()
      }
      const observe = async () => {
        const deadline = Date.now() + 3_000
        const engine = await invoke(docker, ["info", "--format", "{{.ID}}"], 3_000).catch(() => undefined)
        if (engine === undefined) return "engine-unavailable" as const
        if (engine.trim() !== record.engine) return "identity-mismatch" as const
        const output = await invoke(docker, ["ps", "--no-trunc", "--quiet", "--filter", `id=${container}`,
          "--filter", `label=${prefix}.home=${record.home}`, "--filter", `label=${prefix}.run=${run}`,
          "--filter", `label=${prefix}.server=${record.server}`], Math.max(1, deadline - Date.now())).catch(() => undefined)
        if (output === undefined) return "engine-unavailable" as const
        return output.trim() === container ? "running" as const : "container-not-running" as const
      }
      const handle = (id: string, joined: boolean): Acquired => ({
        run,
        container,
        holder: id,
        joined,
        contexts: [...contexts],
        command: clientCommand,
        observe,
        memory: () => readMemory(published, container),
        close: () => closeHolder(id),
      })
      if (shared) sharedRuns.set(shared, {
        add: async (context: string) => {
          const id = crypto.randomUUID()
          const next = homeIdentity(context)
          if (!contexts.includes(next)) contexts.push(next)
          holders.add(id)
          published = { ...published, contexts: [...contexts], holders: [...holders] }
          await save(directory, published)
          return handle(id, true)
        },
      })
      return handle(holder, false)
    } catch (cause) {
      await guard.close()
      await release()
      throw cause
    }
  }

  async recover() {
    if (dockerEnabled()) return request<{ run: string; status: "ambiguous" | "live" | "recovered" }[]>("recover")
    const directory = join(this.home, "mcp", "executions")
    const entries = await readdir(directory).catch((cause: NodeJS.ErrnoException) => {
      if (cause.code === "ENOENT") return []
      throw cause
    })
    return Promise.all(entries.filter((run) => uuid.test(run)).map(async (run) => {
      const location = join(directory, run)
      const json = Schema.decodeUnknownOption(Schema.UnknownFromJsonString)(
        await readFile(join(location, "owner.json"), "utf8").catch(() => ""),
      )
      const record = Schema.decodeUnknownOption(RecordSchema)(json._tag === "Some" ? json.value : undefined)
      if (record._tag === "None" || record.value.run !== run || record.value.home !== homeIdentity(this.home))
        return { run, status: "ambiguous" as const }
      const value = record.value
      // V1 has no namespace or process-owned lease. Even a matching PID/machine
      // cannot prove that /proc refers to its owner. Retain it for cutover.
      if (value.version === 1 || !uuid.test(value.nonce) || !value.namespace ||
          (value.instance.kind === "oci" && !cid.test(value.instance.container ?? "")))
        return { run, status: "ambiguous" as const }
      if (value.docker.length !== 2 || !["--host", "--context"].includes(value.docker[0]!))
        return { run, status: "ambiguous" as const }
      const engine = await invoke(value.docker, ["info", "--format", "{{.ID}}"], 3_000).catch(() => undefined)
      if (!engine || engine.trim() !== value.engine) return { run, status: "ambiguous" as const }
      const guard = await fileLock(join(location, "lease.flock"), 0, true).catch((cause) => cause instanceof LockBusy ? cause : undefined)
      // Contention, missing file or an unreadable inode cannot establish death.
      if (!guard) return { run, status: "ambiguous" as const }
      if (guard instanceof LockBusy) return {
        run,
        status: leaseOwnerState(value, { busy: true, device: guard.device, inode: guard.inode }, {
          nonce, pid: process.pid, boot: "",
        }),
      }
      try {
        const currentBoot = (await readFile("/proc/sys/kernel/random/boot_id", "utf8").catch(() => "")).trim()
        if (leaseOwnerState(value, { busy: false, device: guard.device, inode: guard.inode }, {
          nonce, pid: process.pid, boot: currentBoot,
        }) !== "dead")
          return { run, status: "ambiguous" as const }
        // A different boot proves that the recorded host process cannot still
        // own the lease. cleanup() independently verifies the exact Engine,
        // labels, and container identity before removing anything.
        await cleanup(location, value).catch(async (cause) => {
          await save(location, { ...value, state: "cleanup-pending" })
          throw new CleanupPending(run, cause)
        })
        return { run, status: "recovered" as const }
      } finally { await guard.close() }
    }))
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
        `{{index .Config.Labels "${prefix}.home"}} {{index .Config.Labels "${prefix}.run"}}${record.version === 2 ? ` {{index .Config.Labels "${prefix}.owner"}} {{index .Config.Labels "${prefix}.instance"}} {{index .Config.Labels "${prefix}.context"}}` : ""}`,
        id,
      ]).catch(() => undefined)
      if (labels === undefined) return // --rm may race this inspection; verify below.
      const [home, run, owner, instance, context] = labels.trim().split(" ")
      const identity = record.version === 2 ? `${record.home} ${record.run} ${record.nonce} ${record.instance.container ?? record.machine}` : `${record.home} ${record.run}`
      const observed = record.version === 2 ? [home, run, owner, instance].join(" ") : [home, run].join(" ")
      if (observed !== identity) throw new CleanupPending(record.run)
      if (record.version === 2 && !contextLabelMatches(record, context)) throw new CleanupPending(record.run)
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

async function readMemory(record: LeaseRecord, container: string) {
  const unavailable = (reason: string) => ({ status: "unavailable" as const, reason })
  const identify = async () => {
    const engine = await invoke(record.docker, ["info", "--format", "{{.ID}}"], 3_000).catch(() => undefined)
    if (!engine) return { reason: "engine-unavailable" as const }
    if (engine.trim() !== record.engine) return { reason: "identity-mismatch" as const }
    const output = await invoke(record.docker, ["inspect", "--format", "{{json .}}", container], 3_000).catch(() => undefined)
    if (!output) return { reason: "container-unavailable" as const }
    const json = Schema.decodeUnknownOption(Schema.UnknownFromJsonString)(output)
    const value = Schema.decodeUnknownOption(Schema.Struct({
      Id: Schema.String,
      State: Schema.Struct({ Running: Schema.Boolean, Pid: Schema.Number }),
      Config: Schema.Struct({ Labels: Schema.Record(Schema.String, Schema.String) }),
    }))(json._tag === "Some" ? json.value : undefined)
    if (value._tag === "None") return { reason: "container-not-running" as const }
    const inspected = value.value
    if (inspected.Id !== container || !inspected.State.Running) return { reason: "container-not-running" as const }
    const labels = inspected.Config.Labels
    if (labels[`${prefix}.managed`] !== "mcp" || labels[`${prefix}.home`] !== record.home ||
      labels[`${prefix}.run`] !== record.run || labels[`${prefix}.owner`] !== record.nonce ||
      labels[`${prefix}.instance`] !== (record.instance.container ?? record.machine) ||
      !contextLabelMatches(record, labels[`${prefix}.context`]) || labels[`${prefix}.server`] !== record.server)
      return { reason: "identity-mismatch" as const }
    return { pid: inspected.State.Pid }
  }
  const before = await identify()
  if (!("pid" in before)) return unavailable(before.reason ?? "identity-mismatch")
  const cgroup = await readFile(`/proc/${before.pid}/cgroup`, "utf8").catch(() => undefined)
  const mountinfo = await readFile(`/proc/${before.pid}/mountinfo`, "utf8").catch(() => undefined)
  const relative = cgroup?.split("\n").find((line) => line.startsWith("0::"))?.slice(3)
  const authorityMountinfo = await readFile("/proc/self/mountinfo", "utf8").catch(() => undefined)
  const authorityMount = authorityMountinfo?.split("\n").map((line) => {
    const [left, right] = line.split(" - ")
    const fields = left?.split(" ")
    if (right?.startsWith("cgroup2 ") && fields?.[3] && fields[4])
      return { root: fields[3]!.replaceAll("\\040", " "), path: fields[4]!.replaceAll("\\040", " ") }
  }).find((entry) => entry !== undefined)
  const mount = mountinfo?.split("\n").map((line) => {
    const [left, right] = line.split(" - ")
    const fields = left?.split(" ")
    if (right?.startsWith("cgroup2 ") && fields?.[3] && fields[4])
      return { root: fields[3]!.replaceAll("\\040", " "), path: fields[4]!.replaceAll("\\040", " ") }
  }).find((entry) => entry !== undefined)
  const authoritySubtree = relative && authorityMount
    ? relative === authorityMount.root ? ""
      : authorityMount.root === "/" && relative.startsWith("/") ? relative.slice(1)
      : relative.startsWith(`${authorityMount.root}/`) ? relative.slice(authorityMount.root.length + 1) : undefined
    : undefined
  const authorityDirectory = authoritySubtree !== undefined && authorityMount
    ? resolve(authorityMount.path, authoritySubtree)
    : undefined
  const authorityRaw = authorityDirectory &&
    (authorityDirectory.startsWith(`${resolve(authorityMount!.path)}/`) || authorityDirectory === resolve(authorityMount!.path))
    ? await readFile(join(authorityDirectory, "memory.current"), "utf8").catch(() => undefined)
    : undefined
  const subtree = relative && mount
    ? relative === mount.root ? "" : relative.startsWith(`${mount.root}/`) ? relative.slice(mount.root.length + 1) : undefined
    : undefined
  const directory = subtree !== undefined && mount ? resolve(mount.path, subtree) : undefined
  const containerDirectory = directory &&
    (directory.startsWith(`${resolve(mount!.path)}/`) || directory === resolve(mount!.path))
    ? join(`/proc/${before.pid}/root`, directory.slice(1))
    : undefined
  const containerRaw = containerDirectory
    ? await readFile(join(containerDirectory, "memory.current"), "utf8").catch(() => undefined)
    : undefined
  const raw = authorityRaw ?? containerRaw
  const cgroupBytes = raw && /^\d+\n?$/.test(raw) ? Number(raw.trim()) : undefined
  const cgroupSample = cgroupBytes !== undefined && Number.isSafeInteger(cgroupBytes) && cgroupBytes >= 0
    ? { status: "available" as const, bytes: cgroupBytes, source: "container-cgroup-v2" as const }
    : undefined
  const sample = cgroupSample ?? await engineMemory(record, container)
  if (!sample) return unavailable("engine-memory-unavailable")
  const after = await identify()
  if ("reason" in after || after.pid !== before.pid) return unavailable("identity-mismatch")
  const cgroupAfter = await readFile(`/proc/${after.pid}/cgroup`, "utf8").catch(() => undefined)
  if (relative && cgroupAfter?.split("\n").find((line) => line.startsWith("0::"))?.slice(3) !== relative)
    return unavailable("identity-mismatch")
  return sample
}

async function engineMemory(record: LeaseRecord, container: string) {
  const endpoint = record.docker[0] === "--host"
    ? record.docker[1]
    : (await invoke(record.docker, ["context", "inspect", record.docker[1]!, "--format", "{{.Endpoints.docker.Host}}"], 3_000).catch(() => undefined))?.trim()
  if (!endpoint?.startsWith("unix://")) return undefined
  const result = await new Promise<number | undefined>((resolve) => {
    const outgoing = http.request({
      socketPath: endpoint.slice("unix://".length),
      path: `/containers/${container}/stats?stream=false`,
      method: "GET",
    }, (incoming) => {
      let body = ""
      incoming.setEncoding("utf8")
      incoming.on("data", (chunk: string) => {
        body += chunk
        if (body.length > 1_048_576) incoming.destroy()
      })
      incoming.on("end", () => {
        if (incoming.statusCode !== 200) return resolve(undefined)
        const json = Schema.decodeUnknownOption(Schema.UnknownFromJsonString)(body)
        const value = Schema.decodeUnknownOption(Schema.Struct({
          memory_stats: Schema.Struct({ usage: Schema.Number }),
        }))(json._tag === "Some" ? json.value : undefined)
        const bytes = value._tag === "Some" ? value.value.memory_stats.usage : undefined
        resolve(bytes !== undefined && Number.isSafeInteger(bytes) && bytes >= 0 ? bytes : undefined)
      })
      incoming.on("error", () => resolve(undefined))
    })
    outgoing.setTimeout(3_000, () => outgoing.destroy())
    outgoing.on("error", () => resolve(undefined))
    outgoing.end()
  })
  if (result === undefined) return undefined
  return { status: "available" as const, bytes: result, source: "docker-engine-api" as const }
}

async function save(directory: string, record: RunRecord) {
  const temporary = join(directory, `owner-${crypto.randomUUID()}.tmp`)
  const handle = await open(temporary, "wx", 0o600)
  try {
    await handle.writeFile(JSON.stringify(record) + "\n")
    await handle.sync()
  } finally { await handle.close() }
  await rename(temporary, join(directory, "owner.json"))
  const parent = await open(directory, "r")
  try { await parent.sync() } finally { await parent.close() }
}

async function processStart(pid: number) {
  return readFile(`/proc/${pid}/stat`, "utf8")
    .then((text) => text.slice(text.lastIndexOf(")") + 2).split(" ")[19] ?? "unknown")
    .catch((cause: NodeJS.ErrnoException) =>
      cause.code === "ENOENT" || cause.code === "ESRCH" ? undefined : "unknown",
    )
}

async function identity() {
  const mounts = await readFile("/proc/self/mountinfo", "utf8").catch(() => "")
  const container = mounts.match(/\/docker\/containers\/([a-f0-9]{64})\/hostname \/etc\/hostname /)?.[1]
  const oci = await Bun.file("/.dockerenv").exists()
  return {
    namespace: await readlink("/proc/self/ns/pid").catch(() => ""),
    nonce,
    instance: { kind: oci ? "oci" as const : "host" as const, container },
    machine: (await readFile("/etc/machine-id", "utf8").catch(() => "")).trim(),
    boot: (await readFile("/proc/sys/kernel/random/boot_id", "utf8").catch(() => "")).trim(),
    pid: process.pid,
    start: (await processStart(process.pid)) ?? "",
  }
}

function shareKey(home: string, command: readonly string[]) {
  const server = command.find((value) => value.startsWith(`${prefix}.server=`))?.slice(`${prefix}.server=`.length)
  if (!server) return undefined
  return `${homeIdentity(home)}:${server}:${createHash("sha256").update(JSON.stringify(command)).digest("hex")}`
}

function gate<T>(key: string, run: () => Promise<T>) {
  const previous = gates.get(key) ?? Promise.resolve()
  let release = () => {}
  const current = new Promise<void>((resolve) => { release = resolve })
  gates.set(key, previous.then(() => current))
  return previous.then(run, run).finally(release)
}

async function containerEntry(docker: readonly string[], container: string) {
  const output = await invoke(docker, ["inspect", "--format", "{{json .Path}}\n{{json .Args}}", container])
  const [pathLine, argsLine] = output.split("\n")
  const pathJson = Schema.decodeUnknownOption(Schema.UnknownFromJsonString)(pathLine ?? "")
  const argsJson = Schema.decodeUnknownOption(Schema.UnknownFromJsonString)(argsLine ?? "")
  const path = Schema.decodeUnknownOption(Schema.String)(pathJson._tag === "Some" ? pathJson.value : undefined)
  const args = Schema.decodeUnknownOption(Schema.Array(Schema.String))(argsJson._tag === "Some" ? argsJson.value : undefined)
  if (path._tag === "None" || !path.value || args._tag === "None") throw new Error("MCP container entrypoint unavailable")
  return { path: path.value, args: args.value }
}

async function waitRunning(docker: readonly string[], container: string, anchor: ReturnType<typeof Bun.spawn>) {
  const deadline = Date.now() + 10_000
  while (Date.now() < deadline) {
    if (anchor.exitCode !== null) return false
    const output = await invoke(docker, ["ps", "--no-trunc", "--quiet", "--filter", `id=${container}`], 3_000).catch(() => undefined)
    if (output?.trim() === container) return true
    await Bun.sleep(50)
  }
  return false
}

async function invoke(docker: readonly string[], args: readonly string[], timeout = 10_000) {
  const child = Bun.spawn(["docker", ...docker, ...args], { stdout: "pipe", stderr: "ignore", timeout })
  const [output, code] = await Promise.all([new Response(child.stdout).text(), child.exited])
  if (code !== 0) throw new Error(`MCP Docker ${args[0]} failed; check Engine availability`)
  return output
}
