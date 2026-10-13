import { appendFile, lstat, mkdir, open, readdir, realpath } from "node:fs/promises"
import { dirname, isAbsolute, join, relative, resolve } from "node:path"
import { hostname } from "node:os"
import { Effect, Schema } from "effect"
import { PositiveInt } from "@opencode-ai/core/schema"
import { MemoryGraph } from "@positronic/memory-graphify"
import { MemoryDurability } from "@positronic/memory-graphify/durability"
import { withLock } from "@positronic/memory-graphify/lock"
import { Projects } from "@positronic/projects"
import { DreamStore } from "./dream-store"

export const StorageID = Schema.String.check(Schema.isPattern(/^[a-f0-9-]{36}$/))
const Revision = Schema.String.check(Schema.isMinLength(1))
export const Manifest = Schema.Struct({
  version: Schema.Literal(1),
  revision: Revision,
  generation: Schema.optional(StorageID),
})
export type Manifest = Schema.Schema.Type<typeof Manifest>
export const ProjectSettings = Schema.Struct({
  version: Schema.Literal(1),
  dreamEnabled: Schema.optional(Schema.Boolean),
  revision: Schema.optional(Revision),
})
export const Coordinator = Schema.Struct({
  version: Schema.Literal(1),
  nextAutomaticCheckAt: Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0)),
  lastCheckedAt: Schema.optional(Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0))),
  lastSuccessfulUpdateAt: Schema.optional(Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0))),
  reservation: Schema.optional(Schema.String),
  reservationPid: Schema.optional(PositiveInt),
  reservationHost: Schema.optional(Schema.String),
})
export interface Owner {
  readonly projectKey: string
  readonly projectRoot: string
}
export interface Lease {
  readonly memory: MemoryGraph.Interface
  readonly store: DreamStore
  readonly manifest: Manifest
}
export const error = (reason: MemoryGraph.MemoryGraphError["reason"], message: string) =>
  new MemoryGraph.MemoryGraphError({ reason, message })
const missing = (cause: unknown) => !!cause && typeof cause === "object" && "code" in cause && cause.code === "ENOENT"
const failure = (cause: unknown) =>
  cause instanceof MemoryGraph.MemoryGraphError ? cause : error("io", "project memory storage unavailable")
const validGeneration = (id: string) => /^[a-f0-9-]{36}$/.test(id)
const reservationAlive = (coordinator: Schema.Schema.Type<typeof Coordinator>) => {
  if (!coordinator.reservation) return false
  if (!coordinator.reservationHost || !coordinator.reservationPid || coordinator.reservationHost !== hostname())
    return true
  return Effect.runSync(
    Effect.try({
      try: () => {
        process.kill(coordinator.reservationPid!, 0)
        return true
      },
      catch: (cause) => !(!!cause && typeof cause === "object" && "code" in cause && cause.code === "ESRCH"),
    }).pipe(Effect.catch((alive) => Effect.succeed(alive))),
  )
}

/** Reject symlinks at every existing component, including adapter-owned context files. */
export async function assertPath(root: string, path: string) {
  if (relative(root, path).startsWith("..") || isAbsolute(relative(root, path)))
    throw error("invalid-input", "memory path escapes project")
  const canonical = await realpath(root)
  if (canonical !== root) throw error("invalid-input", "project root must be canonical")
  let current = root
  for (const part of relative(root, path).split("/").filter(Boolean)) {
    current = join(current, part)
    const stat = await lstat(current).catch((cause: unknown) => {
      if (missing(cause)) return undefined
      throw cause
    })
    if (!stat) return
    if (stat.isSymbolicLink()) throw error("invalid-input", "symlink memory paths are rejected")
  }
}
async function assertTree(root: string, path: string): Promise<void> {
  await assertPath(root, path)
  const entries = await readdir(path, { withFileTypes: true }).catch((cause: unknown) => {
    if (missing(cause)) return []
    throw cause
  })
  for (const entry of entries) {
    if (entry.isSymbolicLink()) throw error("invalid-input", "symlink memory files are rejected")
    if (entry.isDirectory()) await assertTree(root, join(path, entry.name))
  }
}

export const writeJSON = MemoryDurability.writeJSON

export class ProjectStorage {
  constructor(
    readonly owner: Owner,
    readonly config: MemoryGraph.MemoryConfigInput,
  ) {}
  get root() {
    return join(this.owner.projectRoot, ".positronic", "memory")
  }
  path(...parts: string[]) {
    return join(this.root, ...parts)
  }
  guard(path = this.root) {
    return Effect.tryPromise({ try: () => assertPath(this.owner.projectRoot, path), catch: failure })
  }
  readJSON<S extends Schema.Top>(path: string, schema: S, absent?: Schema.Schema.Type<S>) {
    return this.guard(path).pipe(
      Effect.andThen(
        Effect.tryPromise({
          try: () =>
            Bun.file(path)
              .json()
              .catch((cause: unknown) => {
                if (missing(cause) && absent !== undefined) return absent
                throw cause
              }),
          catch: failure,
        }),
      ),
      Effect.flatMap((value) =>
        Schema.decodeUnknownEffect(schema)(value).pipe(
          Effect.mapError(() => error("io", "corrupt project memory state; original files preserved")),
        ),
      ),
    )
  }
  audit(value: Record<string, unknown>) {
    const path = this.path("audit.jsonl")
    return this.guard(path).pipe(
      Effect.andThen(
        Effect.tryPromise({
          try: async () => {
            await mkdir(this.root, { recursive: true, mode: 0o700 })
            await appendFile(path, JSON.stringify({ ts: new Date().toISOString(), ...value }) + "\n", { mode: 0o600 })
            return false
          },
          catch: () => true,
        }),
      ),
      Effect.catch(() => Effect.succeed(true)),
    )
  }
  manifest() {
    return this.readJSON(this.path("manifest.json"), Manifest, { version: 1, revision: "absent-v1" }).pipe(
      Effect.flatMap((value) =>
        value.generation && !validGeneration(value.generation)
          ? Effect.fail(error("io", "invalid memory generation"))
          : Effect.succeed(value),
      ),
    )
  }
  settings() {
    return this.readJSON(this.path("settings.json"), ProjectSettings, { version: 1 }).pipe(
      Effect.map((value) => ({
        version: 1 as const,
        dreamEnabled: value.dreamEnabled ?? true,
        revision: value.revision ?? "absent-v1",
      })),
    )
  }
  setDreamEnabled(enabled: boolean, expectedRevision: string) {
    const self = this
    return self.gateLock(
      Effect.gen(function* () {
        const current = yield* self.settings()
        if (current.revision !== expectedRevision)
          return yield* error("conflict", "project memory settings revision changed")
        const next = { version: 1 as const, dreamEnabled: enabled, revision: crypto.randomUUID() }
        yield* self.guard(self.path("settings.json"))
        yield* writeJSON(self.path("settings.json"), next)
        return next
      }),
    )
  }
  coordinator() {
    const path = this.path("coordinator.json")
    return this.guard(path).pipe(
      Effect.andThen(
        Effect.tryPromise({
          try: () =>
            Bun.file(path)
              .exists()
              .then((exists) => (exists ? Bun.file(path).json() : undefined)),
          catch: failure,
        }),
      ),
      Effect.flatMap((value) =>
        value === undefined
          ? Effect.succeed(undefined)
          : Schema.decodeUnknownEffect(Coordinator)(value).pipe(
              Effect.mapError(() => error("io", "corrupt Dream coordinator; original files preserved")),
            ),
      ),
    )
  }
  initializeCoordinator(now: number, initialDelayMs: number) {
    const self = this
    return this.gateLock(
      Effect.gen(function* () {
        const path = self.path("coordinator.json")
        const current = yield* self.coordinator()
        if (current) return current
        const initial = { version: 1 as const, nextAutomaticCheckAt: now + initialDelayMs }
        yield* self.guard(path)
        yield* writeJSON(path, initial)
        return initial
      }),
    )
  }
  reserveAutomaticCheck(now: number, intervalMs: number) {
    const self = this
    return this.gateLock(
      Effect.gen(function* () {
        const preferences = yield* self.settings()
        if (!preferences.dreamEnabled) return { reserved: false as const, reason: "disabled" as const }
        const current = yield* self.coordinator()
        if (!current || current.nextAutomaticCheckAt > now || reservationAlive(current))
          return { reserved: false as const, reason: "not-due" as const, coordinator: current }
        const reservation = crypto.randomUUID()
        const next = {
          ...current,
          nextAutomaticCheckAt: now + intervalMs,
          reservation,
          reservationPid: process.pid,
          reservationHost: hostname(),
        }
        yield* writeJSON(self.path("coordinator.json"), next)
        return { reserved: true as const, reservation, coordinator: next }
      }),
    )
  }
  finishAutomaticCheck(reservation: string, updated: boolean, now: number) {
    const self = this
    return this.gateLock(
      Effect.gen(function* () {
        const current = yield* self.coordinator()
        if (!current || current.reservation !== reservation) return
        const next = {
          ...current,
          reservation: undefined,
          reservationPid: undefined,
          reservationHost: undefined,
          lastCheckedAt: now,
          ...(updated ? { lastSuccessfulUpdateAt: now } : {}),
        }
        yield* writeJSON(self.path("coordinator.json"), next)
      }),
    )
  }
  lock<A, E, R>(effect: Effect.Effect<A, E, R>) {
    return this.guard(this.path(".project.lock")).pipe(Effect.andThen(withLock(this.root, ".project.lock", effect, 1)))
  }
  /** Toggle writes and automatic reservations serialize without waiting for graph work locks. */
  gateLock<A, E, R>(effect: Effect.Effect<A, E, R>) {
    return this.guard(this.path(".coordinator.lock")).pipe(
      Effect.andThen(withLock(this.root, ".coordinator.lock", effect)),
    )
  }
  publish(manifest: Manifest) {
    return this.guard(this.path("manifest.json")).pipe(Effect.andThen(writeJSON(this.path("manifest.json"), manifest)))
  }
  generationPath(id: string) {
    if (!validGeneration(id)) throw error("invalid-input", "invalid generation ID")
    return this.path("generations", id)
  }
  /** Materialize an empty staging generation; both adapters initialize lazily. */
  initializeGeneration(id: string) {
    const path = this.config.backend === "sqlite" ? this.generationPath(id) : join(this.generationPath(id), "graphify")
    return this.guard(path).pipe(
      Effect.andThen(
        Effect.tryPromise({
          try: () => mkdir(path, { recursive: true, mode: 0o700 }),
          catch: failure,
        }),
      ),
      Effect.andThen(
        this.generation(id, (lease) => lease.memory.query({ scope: "project", projectKey: this.owner.projectKey })),
      ),
      Effect.asVoid,
    )
  }
  generation<A, E, R>(id: string, work: (lease: Lease) => Effect.Effect<A, E, R>, manifest?: Manifest) {
    const path = this.generationPath(id)
    return Effect.tryPromise({ try: () => assertTree(this.owner.projectRoot, path), catch: failure }).pipe(
      Effect.andThen(
        Effect.acquireUseRelease(
          Effect.try({ try: () => MemoryGraph.makeGeneration(path, this.config), catch: failure }),
          (memory) =>
            work({
              memory: manifest ? bindGeneration(memory, id) : memory,
              store: new DreamStore(path, false),
              manifest: manifest ?? { version: 1, generation: id, revision: "staging" },
            }),
          (memory) => memory.close().pipe(Effect.orDie),
        ),
      ),
    )
  }
  validatePublished(manifest: Manifest) {
    if (!manifest.generation) return Effect.void
    const path = this.generationPath(manifest.generation)
    const artifact = this.config.backend === "sqlite" ? join(path, "memory.sqlite") : join(path, "graphify")
    return this.guard(artifact).pipe(
      Effect.andThen(
        Effect.tryPromise({
          try: async () => {
            const entry = await lstat(artifact)
            if (this.config.backend === "sqlite" ? !entry.isFile() : !entry.isDirectory())
              throw error("io", "published memory artifact is invalid")
          },
          catch: (cause) =>
            cause instanceof MemoryGraph.MemoryGraphError
              ? cause
              : error("io", "published generation is unavailable; no empty fallback"),
        }),
      ),
    )
  }
  /** Sync the complete generation and all directory entries before publishing its pointer. */
  seal(id: string) {
    const path = this.generationPath(id)
    const sync = async (target: string): Promise<void> => {
      const info = await lstat(target)
      if (info.isSymbolicLink()) throw error("invalid-input", "symlink staging paths are rejected")
      if (info.isDirectory()) for (const entry of await readdir(target)) await sync(join(target, entry))
      const file = await open(target, "r")
      await file.sync().finally(() => file.close())
    }
    return this.guard(path).pipe(
      Effect.andThen(
        Effect.tryPromise({
          try: async () => {
            await sync(path)
            for (const target of [dirname(path), this.root, dirname(this.root), this.owner.projectRoot]) {
              const file = await open(target, "r")
              await file.sync().finally(() => file.close())
            }
          },
          catch: failure,
        }),
      ),
    )
  }
  read<A, E, R>(work: (lease: Lease) => Effect.Effect<A, E, R>) {
    return this.manifest().pipe(
      Effect.flatMap((manifest) =>
        manifest.generation
          ? this.validatePublished(manifest).pipe(Effect.andThen(this.generation(manifest.generation, work, manifest)))
          : work({ memory: emptyMemory, store: new DreamStore(this.path("unpublished"), false), manifest }),
      ),
    )
  }
  /** Technical writes initialize only after successful mutation and invalidate rebuild plans before effects. */
  mutate<A, E, R>(work: (lease: Lease) => Effect.Effect<A, E, R>, initialize = false) {
    const self = this
    return this.lock(
      Effect.gen(function* () {
        // Queued jobs reserve the project even before their worker acquires the physical lock.
        const { listOperations, ownerAlive } = yield* Effect.promise(() => import("./graph-operations"))
        const operations = yield* listOperations(self)
        if (operations.some((op) => ["queued", "running"].includes(op.state) && ownerAlive(op)))
          return yield* error("busy", "project has queued or running graph work")
        const previous = yield* self.manifest()
        yield* self.validatePublished(previous)
        if (!previous.generation && !initialize) return yield* error("not-found", "project has no memory graph")
        const next = {
          version: 1 as const,
          generation: previous.generation ?? crypto.randomUUID(),
          revision: crypto.randomUUID(),
        }
        if (previous.generation) yield* self.publish(next)
        const value = yield* self.generation(next.generation, work, next)
        if (!previous.generation) {
          yield* self.seal(next.generation)
          yield* self.publish(next)
        }
        return value
      }),
    )
  }
}

const emptyMemory: MemoryGraph.Interface = {
  query: (query) =>
    Effect.try({
      try: () => {
        if (query.cursor) throw error("conflict", "memory generation no longer exists")
        const invalid = MemoryGraph.validateQuery(query)
        if (invalid) throw invalid
        return MemoryGraph.page([], query)
      },
      catch: failure,
    }),
  retrieve: () => Effect.succeed([]),
  get: () => Effect.fail(error("not-found", "project has no memory graph")),
  traverse: () => Effect.fail(error("not-found", "project has no memory graph")),
  upsert: () => Effect.fail(error("not-found", "project has no memory graph")),
  delete: () => Effect.fail(error("not-found", "project has no memory graph")),
  close: () => Effect.void,
}
export function bindRevision(value: string, generation: string) {
  return `generation:${generation}:${value}`
}
export function rawRevision(value: string, generation: string) {
  const prefix = `generation:${generation}:`
  if (!value.startsWith(prefix)) throw error("conflict", "memory revision belongs to a replaced generation")
  return value.slice(prefix.length)
}
function bindGeneration(memory: MemoryGraph.Interface, generation: string): MemoryGraph.Interface {
  const bindNode = (node: MemoryGraph.MemoryNode) => ({
    ...node,
    revision: bindRevision(MemoryGraph.revision(node), generation),
  })
  const query: MemoryGraph.Interface["query"] = (input) =>
    Effect.gen(function* () {
      const cursor = input.cursor
        ? yield* Effect.try({
            try: () => {
              const value = Schema.decodeUnknownSync(
                Schema.Struct({ generation: Schema.String, cursor: Schema.String }),
              )(JSON.parse(Buffer.from(input.cursor!, "base64url").toString()))
              if (value.generation !== generation)
                throw error("conflict", "memory cursor belongs to a replaced generation")
              return value.cursor
            },
            catch: MemoryGraph.failure,
          })
        : undefined
      const page = yield* memory.query({ ...input, cursor })
      return {
        ...page,
        items: page.items.map((item) => ({
          node: bindNode(item.node),
          revision: bindRevision(item.revision, generation),
        })),
        revision: MemoryGraph.fingerprint([generation, page.revision]),
        nextCursor: page.nextCursor
          ? Buffer.from(JSON.stringify({ generation, cursor: page.nextCursor })).toString("base64url")
          : undefined,
      }
    })
  return {
    query,
    retrieve: (input) => query(input).pipe(Effect.map((page) => page.items.map((item) => item.node))),
    get: (ref) =>
      memory
        .get(ref)
        .pipe(
          Effect.map((value) => ({ node: bindNode(value.node), revision: bindRevision(value.revision, generation) })),
        ),
    upsert: (node, options) =>
      Effect.try({
        try: () => ({
          ...options,
          expectedRevision:
            options?.expectedRevision !== undefined ? rawRevision(options.expectedRevision, generation) : undefined,
        }),
        catch: MemoryGraph.failure,
      }).pipe(
        Effect.flatMap((options) => memory.upsert(node, options)),
        Effect.map(bindNode),
      ),
    delete: (ref, revision) =>
      Effect.try({
        try: () => (revision !== undefined ? rawRevision(revision, generation) : undefined),
        catch: MemoryGraph.failure,
      }).pipe(Effect.flatMap((raw) => memory.delete(ref, raw))),
    traverse: (ref, options) => memory.traverse(ref, options),
    close: () => Effect.void,
  }
}

/** Nearest capsule is authoritative: an unregistered nested capsule never falls through to its parent. */
export function resolveOwner(projects: Pick<Projects.Interface, "owner">, directoryOrKey: string) {
  if (directoryOrKey === "global" || !directoryOrKey)
    return Effect.fail(error("invalid-input", "Memory requires a registered project; global storage is unavailable"))
  const key = !isAbsolute(directoryOrKey)
    ? Effect.succeed(directoryOrKey)
    : Effect.tryPromise({
        try: async () => {
          const canonical = await realpath(directoryOrKey)
          let current = canonical
          while (dirname(current) !== current) {
            if (await Bun.file(join(current, ".positronic", "project.json")).exists()) return current
            current = dirname(current)
          }
          throw error("invalid-input", "Memory requires a registered project capsule")
        },
        catch: failure,
      })
  return key.pipe(
    Effect.flatMap((key) => projects.owner(key)),
    Effect.map((owner) => ({ projectRoot: resolve(owner.projectRoot), projectKey: owner.projectKey })),
    Effect.mapError((cause) =>
      cause instanceof MemoryGraph.MemoryGraphError
        ? cause
        : error("invalid-input", "Memory project is unavailable or unregistered"),
    ),
  )
}
export * as MemoryProjectStorage from "./project-storage"
