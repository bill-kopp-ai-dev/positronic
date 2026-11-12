import { constants } from "node:fs"
import { createHmac, createPublicKey, randomBytes, type KeyObject } from "node:crypto"
import { lstat, mkdir, open, readdir, realpath, rename, rm } from "node:fs/promises"
import { dirname, isAbsolute, join, relative } from "node:path"
import { Schema } from "effect"
import { MaintenanceJobs } from "./maintenance"
import { VcsSchema } from "./vcs-schema"
import { RuntimePolicySchema } from "./runtime-policy-schema"
import { RuntimePolicyAuthorization } from "./runtime-policy-authorization"

export * as RuntimePolicy from "./runtime-policy"

type Selection = typeof RuntimePolicySchema.Selection.Type
type Receipt = {
  -readonly [K in keyof typeof RuntimePolicySchema.Receipt.Type]: (typeof RuntimePolicySchema.Receipt.Type)[K]
}
export interface Adapter {
  file: string
  load: (file: string) => Promise<{
    stateDirectory: string
    targets: { project: string; target: string; values: Record<string, unknown> }[]
  }>
  reload: () => Promise<unknown>
  validateUpdate?: (file: string, selection: Selection) => Promise<void>
}
const fields = (family: Selection["family"]) =>
  family === "maintenance"
    ? Object.keys(RuntimePolicySchema.MaintenanceOverride.fields)
    : Object.keys(RuntimePolicySchema.VcsOverride.fields)
const decode = <A>(schema: Schema.Decoder<A>, value: unknown) => {
  const parsed = Schema.decodeUnknownOption(schema)(value)
  if (parsed._tag === "None") throw new RuntimePolicySchema.PolicyError("invalid-request")
  return parsed.value
}
const selectionOf = (value: Selection): Selection => ({
  version: 1,
  family: value.family,
  scope: value.scope,
  ...(value.project ? { project: value.project } : {}),
  ...(value.target ? { target: value.target } : {}),
})

/** One executor-owned writer for both native tools and CLI. No request supplies a filesystem path. */
export class Store {
  private constructor(
    private options: {
      directory: string
      publicKey: KeyObject
      maintenance?: Adapter
      vcs?: Adapter
    },
    private secret: Buffer,
  ) {}

  static async open(options: { directory: string; publicKey: KeyObject; maintenance?: Adapter; vcs?: Adapter }) {
    if (options.publicKey.asymmetricKeyType !== "ed25519") throw new RuntimePolicySchema.PolicyError("policy-denied")
    await mkdir(options.directory, { recursive: true, mode: 0o700 })
    await privateInfo(options.directory, true)
    const key = join(options.directory, "revision-key")
    const handle = await open(
      key,
      constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
      0o600,
    ).catch((cause: NodeJS.ErrnoException) => {
      if (cause.code !== "EEXIST") throw cause
    })
    if (handle) {
      await handle.writeFile(randomBytes(32)).finally(async () => {
        await handle.sync()
        await handle.close()
      })
      await sync(options.directory)
    }
    const secret = await readPrivate(key)
    if (secret.length !== 32) throw new RuntimePolicySchema.PolicyError("policy-denied")
    return new Store(options, secret)
  }

  capabilities() {
    return {
      version: 1,
      operations: ["get", "update", "status"],
      families: [...(this.options.maintenance ? ["maintenance"] : []), ...(this.options.vcs ? ["vcs"] : [])],
      authorization: "signed-session-decision",
      editableFields: {
        maintenance: fields("maintenance"),
        vcs: fields("vcs"),
      },
    }
  }

  async execute(action: "get" | "update" | "status", raw: unknown) {
    const schema =
      action === "get"
        ? RuntimePolicySchema.Selection
        : action === "update"
          ? RuntimePolicySchema.Update
          : RuntimePolicySchema.Operation
    const verified = RuntimePolicyAuthorization.check(this.options.publicKey, action, raw, schema)
    const selection = selectionOf(verified.input as Selection)
    if (
      (selection.scope === "project" && (!selection.project || !selection.target)) ||
      (selection.scope === "defaults" && (selection.project || selection.target))
    )
      throw new RuntimePolicySchema.PolicyError("invalid-request")
    const adapter = this.options[selection.family]
    if (!adapter) throw new RuntimePolicySchema.PolicyError("policy-unavailable")
    return this.lock(async () => {
      if (action === "get") return this.view(selection, adapter)
      if (action === "status") {
        const input = decode(RuntimePolicySchema.Operation, verified.input)
        const record = await this.receipt(input.requestId)
        if (
          record.sessionID !== verified.claim.sessionID ||
          RuntimePolicyAuthorization.canonical(record.selection) !== RuntimePolicyAuthorization.canonical(selection)
        )
          throw new RuntimePolicySchema.PolicyError("policy-denied")
        return this.recover(record, adapter)
      }
      const input = decode(RuntimePolicySchema.Update, verified.input)
      const id = verified.claim.requestId
      const previous = await this.receipt(id).catch((cause) => {
        if (!(cause instanceof RuntimePolicySchema.PolicyError) || cause.code !== "job-not-found") throw cause
      })
      if (previous) {
        if (previous.payloadHash !== verified.claim.payloadHash || previous.sessionID !== verified.claim.sessionID)
          throw new RuntimePolicySchema.PolicyError("request-conflict")
        return this.recover(previous, adapter)
      }
      if ((await readdir(this.options.directory)).filter((entry) => /^[a-f0-9]{64}\.json$/.test(entry)).length >= 128)
        throw new RuntimePolicySchema.PolicyError("capacity")
      const before = await readPrivate(adapter.file)
      const revision = this.revision(before)
      if (revision !== input.expectedRevision) throw new RuntimePolicySchema.PolicyError("revision-conflict")
      const loaded = await adapter.load(adapter.file)
      if (
        selection.scope === "project" &&
        !loaded.targets.some((target) => target.project === selection.project && target.target === selection.target)
      )
        throw new RuntimePolicySchema.PolicyError("policy-denied")
      const projectFields = loaded.targets.find(
        (target) => target.project === selection.project && target.target === selection.target,
      )?.values.projectConfigurationFields as string[] | undefined
      if (
        selection.scope === "project" &&
        projectFields?.some(
          (field) => field in input.set || input.reset.includes(field as (typeof input.reset)[number]),
        )
      )
        throw new RuntimePolicySchema.PolicyError("policy-denied")
      const source: unknown = decode(Schema.UnknownFromJsonString, before.toString())
      const changes = decode(
        selection.family === "maintenance" ? RuntimePolicySchema.MaintenanceOverride : RuntimePolicySchema.VcsOverride,
        input.set,
      )
      if (
        input.reset.some((field) => !fields(selection.family).includes(field) || field in changes) ||
        new Set(input.reset).size !== input.reset.length ||
        (!Object.keys(changes).length && !input.reset.length && !input.rollbackOf)
      )
        throw new RuntimePolicySchema.PolicyError("invalid-request")
      const after = input.rollbackOf
        ? await this.rollback(input, verified.claim.sessionID, before)
        : Buffer.from(JSON.stringify(this.change(selection, source, changes, input.reset), null, 2) + "\n")
      if (after.length > 1024 * 1024) throw new RuntimePolicySchema.PolicyError("capacity")
      const temporary = join(dirname(adapter.file), `.policy-${crypto.randomUUID()}.tmp`)
      await atomic(temporary, after)
      const candidate = await adapter.load(temporary).catch(async () => {
        await rm(temporary)
        throw new RuntimePolicySchema.PolicyError("policy-denied")
      })
      await adapter.validateUpdate?.(temporary, selection).catch(async () => {
        await rm(temporary)
        throw new RuntimePolicySchema.PolicyError("policy-denied")
      })
      if (candidate.stateDirectory !== loaded.stateDirectory) {
        await rm(temporary)
        throw new RuntimePolicySchema.PolicyError("policy-denied")
      }
      // Recheck after full validation; never overwrite an external writer silently.
      if (this.revision(await readPrivate(adapter.file)) !== revision) {
        await rm(temporary)
        throw new RuntimePolicySchema.PolicyError("revision-conflict")
      }
      await atomic(join(this.options.directory, `${id}.backup`), before)
      const record: Receipt = {
        requestId: id,
        sessionID: verified.claim.sessionID,
        selection,
        payloadHash: verified.claim.payloadHash,
        before: revision,
        after: this.revision(after),
        state: "admitted",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        delta: input.rollbackOf
          ? ["rollback"]
          : [...Object.keys(changes), ...input.reset.map((field) => `inherit:${field}`)],
      }
      await this.persist(record)
      await rename(temporary, adapter.file)
      await sync(dirname(adapter.file))
      record.state = "persisted"
      await this.persist(record)
      return this.recover(record, adapter)
    })
  }

  private revision(bytes: Buffer) {
    return createHmac("sha256", this.secret).update(bytes).digest("hex")
  }

  private async rollback(input: typeof RuntimePolicySchema.Update.Type, sessionID: string, before: Buffer) {
    if (Object.keys(input.set).length || input.reset.length)
      throw new RuntimePolicySchema.PolicyError("invalid-request")
    const receipt = await this.receipt(input.rollbackOf!)
    if (
      receipt.sessionID !== sessionID ||
      RuntimePolicyAuthorization.canonical(receipt.selection) !==
        RuntimePolicyAuthorization.canonical(selectionOf(input)) ||
      receipt.after !== this.revision(before)
    )
      throw new RuntimePolicySchema.PolicyError("revision-conflict")
    const backup = await readPrivate(join(this.options.directory, `${input.rollbackOf}.backup`))
    if (this.revision(backup) !== receipt.before) throw new RuntimePolicySchema.PolicyError("policy-denied")
    return backup
  }

  private change(selection: Selection, raw: unknown, set: object, reset: readonly string[]) {
    if (
      selection.family === "maintenance" &&
      selection.scope === "defaults" &&
      ("localBases" in set || reset.includes("localBases"))
    )
      throw new RuntimePolicySchema.PolicyError("invalid-request")
    if (selection.family === "maintenance") decode(MaintenanceJobs.PolicyFile, raw)
    if (selection.family === "vcs") decode(VcsSchema.PolicyFile, raw)
    // Preserve unrelated legacy fields accepted by loaders; mutate only the typed settings delta.
    const value = structuredClone(raw) as Record<string, unknown>
    const defaults = value.registeredProjects as Record<string, unknown> | undefined
    const entries = (value[selection.family === "maintenance" ? "recipes" : "repositories"] ?? []) as Record<
      string,
      unknown
    >[]
    const entry = entries.find(
      (item) =>
        item.project === selection.project &&
        item[selection.family === "maintenance" ? "id" : "repository"] === selection.target,
    )
    const overrides = (value.projectOverrides ?? {}) as Record<string, Record<string, unknown>>
    const override =
      selection.project && Object.hasOwn(overrides, selection.project) ? overrides[selection.project] : undefined
    const target = selection.scope === "defaults" ? defaults : (entry ?? override ?? {})
    if (!target) throw new RuntimePolicySchema.PolicyError("policy-denied")
    const changes = { ...set } as Record<string, unknown>
    if (selection.family === "vcs" && changes.checksProfile !== undefined) {
      const profile = changes.checksProfile as string
      const profiles = (value.checkProfiles ?? {}) as Record<string, unknown>
      const checks =
        profile === "none" ? { type: "none" } : Object.hasOwn(profiles, profile) ? profiles[profile] : undefined
      if (!checks) throw new RuntimePolicySchema.PolicyError("policy-denied")
      if (selection.scope === "defaults" || entry) {
        changes.checks = checks
        delete changes.checksProfile
      }
    }
    for (const field of reset) {
      if (selection.scope === "defaults") throw new RuntimePolicySchema.PolicyError("invalid-request")
      if (!entry) {
        delete target[field]
        continue
      }
      const key = field === "checksProfile" ? "checks" : field
      if (selection.family === "maintenance" && key === "localBases") {
        delete target[key]
        continue
      }
      if (!defaults || defaults[key] === undefined) throw new RuntimePolicySchema.PolicyError("invalid-request")
      delete target[key]
    }
    Object.assign(target, changes)
    if (selection.scope === "project" && !entry) {
      overrides[selection.project!] = target
      value.projectOverrides = overrides
    }
    if (selection.family === "maintenance") decode(MaintenanceJobs.PolicyFile, value)
    if (selection.family === "vcs") decode(VcsSchema.PolicyFile, value)
    return value
  }

  private async view(selection: Selection, adapter: Adapter): Promise<typeof RuntimePolicySchema.View.Type> {
    const bytes = await readPrivate(adapter.file)
    const revision = this.revision(bytes)
    const raw = decode(
      Schema.Record(Schema.String, Schema.Unknown),
      decode(Schema.UnknownFromJsonString, bytes.toString()),
    )
    const defaults = (raw.registeredProjects ?? {}) as Record<string, unknown>
    const overrides = (raw.projectOverrides ?? {}) as Record<string, Record<string, unknown>>
    const loaded = await adapter.load(adapter.file).catch(() => undefined)
    if (!loaded)
      return {
        selection,
        persistedRevision: revision,
        loadedRevision: null,
        state: "reload-failed",
        values: {},
        origins: {},
        editableFields: fields(selection.family),
        checkProfiles: [],
      }
    const target =
      selection.scope === "project"
        ? loaded.targets.find((target) => target.project === selection.project && target.target === selection.target)
        : undefined
    if (selection.scope === "project" && !target) throw new RuntimePolicySchema.PolicyError("policy-denied")
    const entries = (raw[selection.family === "maintenance" ? "recipes" : "repositories"] ?? []) as Record<
      string,
      unknown
    >[]
    const explicitEntry = entries.find(
      (entry) =>
        entry.project === selection.project &&
        entry[selection.family === "maintenance" ? "id" : "repository"] === selection.target,
    )
    const explicit = explicitEntry !== undefined
    const projectFields = target?.values.projectConfigurationFields as string[] | undefined
    const values = Object.fromEntries(
      Object.entries(target?.values ?? defaults).filter(
        ([key]) =>
          fields(selection.family).includes(key) || ["checks", "dockerfile", "context", "recipeSha256"].includes(key),
      ),
    )
    // checks details may contain host executable/dependency paths; expose only profile identity/type.
    delete values.checks
    if (selection.family === "vcs") {
      const current = target?.values.checks ?? defaults.checks
      const profiles = (raw.checkProfiles ?? {}) as Record<string, unknown>
      const checks = decode(VcsSchema.Checks, current)
      values.checksProfile = Object.entries(profiles).find(
        ([, profile]) => RuntimePolicyAuthorization.canonical(profile) === RuntimePolicyAuthorization.canonical(current),
      )?.[0] ?? (checks.type === "none" ? "none" : "host-configured")
      const override = overrides[selection.project ?? ""]
      const origin = explicitEntry?.checks !== undefined
        ? "host-repository"
        : selection.scope === "project" && override?.checksProfile !== undefined
          ? "host-project-override"
          : "registered-default"
      const summary = {
        type: checks.type,
        profile: values.checksProfile as string,
        origin,
        ...(checks.type === "hook" ? { hook: checks.hook, dependencyCount: checks.dependencies.length, runtime: "bun" as const } : { dependencyCount: 0 }),
      }
      values.checksSummary = summary
    }
    const applied = await adapter.reload().then(
      () => true,
      () => false,
    )
    if (this.revision(await readPrivate(adapter.file)) !== revision)
      throw new RuntimePolicySchema.PolicyError("revision-conflict")
    const checksSummary = values.checksSummary as typeof RuntimePolicySchema.View.Type["checksSummary"]
    delete values.checksSummary
    return {
      selection,
      persistedRevision: revision,
      loadedRevision: applied ? revision : null,
      state: applied ? "applied" : "reload-failed",
      values,
      ...(checksSummary ? { checksSummary } : {}),
      origins: Object.fromEntries(
        Object.keys(values).map((field) => [
          field,
          projectFields?.includes(field)
            ? "project-configuration"
            : explicitEntry?.[field === "checksProfile" ? "checks" : field] !== undefined
              ? "host-recipe"
              : selection.scope === "project" && overrides[selection.project!]?.[field] !== undefined
                ? "host-project-override"
                : "host-default",
        ]),
      ),
      editableFields:
        selection.scope === "defaults" && !raw.registeredProjects
          ? []
          : fields(selection.family).filter(
              (field) => !projectFields?.includes(field) && (selection.scope !== "defaults" || field !== "localBases"),
            ),
      checkProfiles: ["none", ...Object.keys((raw.checkProfiles ?? {}) as object)],
      ...(selection.family === "maintenance" && !explicit && selection.scope === "project"
        ? { projectConfiguration: ".positronic/project.json" as const }
        : {}),
    }
  }

  private async recover(record: Receipt, adapter: Adapter) {
    if (["applied", "rejected"].includes(record.state)) return record
    const revision = this.revision(await readPrivate(adapter.file))
    if (revision === record.before && revision !== record.after) {
      record.state = "rejected"
      record.code = "interrupted-before-write"
    } else if (revision !== record.after) {
      record.state = "recovery-pending"
      record.code = "revision-conflict"
    } else {
      const loaded = await adapter
        .load(adapter.file)
        .then(() => adapter.reload())
        .then(
          () => true,
          () => false,
        )
      const unchanged = this.revision(await readPrivate(adapter.file)) === record.after
      record.state = loaded && unchanged ? "applied" : "recovery-pending"
      record.code = !unchanged ? "revision-conflict" : loaded ? undefined : "reload-failed"
    }
    record.updatedAt = new Date().toISOString()
    await this.persist(record)
    return record
  }
  private persist(record: Receipt) {
    return atomic(join(this.options.directory, `${record.requestId}.json`), Buffer.from(JSON.stringify(record)))
  }
  private async receipt(id: string) {
    const bytes = await readPrivate(join(this.options.directory, `${id}.json`)).catch(
      (cause: NodeJS.ErrnoException) => {
        if (cause.code === "ENOENT") throw new RuntimePolicySchema.PolicyError("job-not-found")
        throw cause
      },
    )
    const record = decode(RuntimePolicySchema.Receipt, decode(Schema.UnknownFromJsonString, bytes.toString()))
    if (record.requestId !== id) throw new RuntimePolicySchema.PolicyError("policy-denied")
    return { ...record }
  }
  private async lock<A>(run: () => Promise<A>) {
    await privateInfo(this.options.directory, true)
    const lock = join(this.options.directory, "writer.lock")
    const handle = await open(lock, constants.O_CREAT | constants.O_RDWR | constants.O_NOFOLLOW, 0o600)
    const owner = Bun.spawn(["/usr/bin/flock", "--nonblock", `/proc/self/fd/3`, "/usr/bin/cat"], {
      stdin: "pipe",
      stdout: "pipe",
      stderr: "ignore",
      stdio: ["pipe", "pipe", "ignore", handle.fd],
    })
    const reader = owner.stdout.getReader()
    owner.stdin.write("ready\n")
    const deadline = setTimeout(() => owner.kill("SIGKILL"), 3000)
    const ready = await reader.read().finally(() => {
      clearTimeout(deadline)
      reader.releaseLock()
    })
    if (ready.done) {
      await owner.exited
      await handle.close()
      throw new RuntimePolicySchema.PolicyError("capacity")
    }
    return run().finally(async () => {
      owner.stdin.end()
      await owner.exited
      await handle.close()
    })
  }
}

async function privateInfo(path: string, directory: boolean) {
  const info = await lstat(path)
  if (
    info.isSymbolicLink() ||
    (directory ? !info.isDirectory() : !info.isFile()) ||
    info.uid !== process.getuid!() ||
    info.mode & 0o077 ||
    (await realpath(path)) !== path
  )
    throw new RuntimePolicySchema.PolicyError("policy-denied")
}
async function readPrivate(path: string) {
  await privateInfo(path, false)
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
  return (async () => {
    const info = await handle.stat()
    if (
      !info.isFile() ||
      info.size > 1024 * 1024 ||
      info.uid !== process.getuid!() ||
      info.mode & 0o077 ||
      (await realpath(`/proc/self/fd/${handle.fd}`)) !== path
    )
      throw new RuntimePolicySchema.PolicyError("policy-denied")
    const bytes = await handle.readFile()
    if (bytes.length > 1024 * 1024) throw new RuntimePolicySchema.PolicyError("capacity")
    return bytes
  })().finally(() => handle.close())
}
async function atomic(path: string, bytes: Buffer) {
  const temp = join(dirname(path), `.write-${crypto.randomUUID()}`)
  const handle = await open(
    temp,
    constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
    0o600,
  )
  await handle.writeFile(bytes).finally(async () => {
    await handle.sync()
    await handle.close()
  })
  await rename(temp, path)
  await sync(dirname(path))
}
async function sync(path: string) {
  const handle = await open(path, "r")
  await handle.sync().finally(() => handle.close())
}

/** The trust anchor must be in the executor's private bundle, never an agent-writable project. */
export async function loadPublicKey(file: string, directory: string) {
  const path = relative(directory, file)
  if (path === ".." || path.startsWith("../") || isAbsolute(path))
    throw new RuntimePolicySchema.PolicyError("policy-denied")
  await privateInfo(directory, true)
  return createPublicKey(await readPrivate(file))
}
