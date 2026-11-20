import { appendFile, chmod, cp, lstat, mkdir, open, readdir, rm } from "node:fs/promises"
import { dirname, join } from "node:path"
import { hostname } from "node:os"
import { Effect, Schema } from "effect"
import { GlobalMemoryAdapter, MemoryEvidence, MemoryGraph } from "@positronic/memory-graphify"
import { JournalOutbox } from "@positronic/journal"
import { MemoryDurability } from "@positronic/memory-graphify/durability"
import { withLock } from "@positronic/memory-graphify/lock"
import { Paths } from "@positronic/projects"
import { StorageID, error } from "./storage"

const GlobalGenerationID = StorageID.check(
  Schema.isPattern(/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/),
)

export const GlobalManifest = Schema.Struct({
  version: Schema.Literal(2),
  target: Schema.Literal("global"),
  schemaVersion: Schema.Literal(3),
  backend: Schema.Literals(["graphify", "sqlite"]),
  revision: Schema.String,
  generation: Schema.optional(GlobalGenerationID),
})
export type GlobalManifest = Schema.Schema.Type<typeof GlobalManifest>
const BudgetLimit = Schema.Int.check(Schema.isGreaterThan(0))
export const GlobalBudget = Schema.Struct({
  maxBatches: BudgetLimit.check(Schema.isLessThanOrEqualTo(10)),
  maxAnalysisCalls: BudgetLimit.check(Schema.isLessThanOrEqualTo(200)),
  maxDurationMs: BudgetLimit.check(Schema.isLessThanOrEqualTo(1800000)),
  maxInputChars: BudgetLimit,
  maxOutputTokens: BudgetLimit,
})
export const SourceSelection = Schema.Struct({
  version: Schema.Literal(1),
  includeProjectKeys: Schema.optional(Schema.Array(MemoryEvidence.ProjectKey)),
  excludeProjectKeys: Schema.Array(MemoryEvidence.ProjectKey),
  includeGlobal: Schema.Boolean,
})
export const GlobalSettings = Schema.Struct({
  version: Schema.Literal(2),
  target: Schema.Literal("global"),
  revision: Schema.String,
  dreamEnabled: Schema.Boolean,
  intervalHours: Schema.Finite.check(Schema.isGreaterThan(0)),
  budget: GlobalBudget,
  sources: SourceSelection,
})
export type GlobalSettings = Schema.Schema.Type<typeof GlobalSettings>
export const GlobalCoordinator = Schema.Struct({
  version: Schema.Literal(2),
  target: Schema.Literal("global"),
  nextAutomaticCheckAt: Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0)),
  lastCheckedAt: Schema.optional(Schema.Finite),
  lastSuccessfulUpdateAt: Schema.optional(Schema.Finite),
  reservation: Schema.optional(
    Schema.Struct({ id: Schema.String, pid: Schema.Int.check(Schema.isGreaterThan(0)), host: Schema.String }),
  ),
})
export interface GlobalLease {
  readonly memory: GlobalMemoryAdapter.GlobalAdapter
  readonly manifest: GlobalManifest
  readonly dreamRoot: string
}
const missing = (cause: unknown) => !!cause && typeof cause === "object" && "code" in cause && cause.code === "ENOENT"
const failure = (cause: unknown) =>
  cause instanceof MemoryGraph.MemoryGraphError
    ? cause
    : error("io", "global memory state unavailable or incompatible; original files preserved")

/** HOME authority is supplied by server startup Paths, never from directory or a view filter. */
export class GlobalStorage {
  readonly home: string
  readonly backend: "graphify" | "sqlite"
  constructor(paths: Pick<Paths.PositronicPaths, "home">, config: MemoryGraph.MemoryConfigInput = {}) {
    this.home = paths.home
    this.backend = MemoryGraph.resolveConfig(paths.home, config).backend
  }
  get root() {
    return join(this.home, "memory")
  }
  path(...parts: string[]) {
    return join(this.root, ...parts)
  }
  audit(value: Record<string, unknown>) {
    const path = this.path("audit.jsonl")
    return this.guard(path).pipe(
      Effect.andThen(Effect.tryPromise({
        try: async () => {
          await mkdir(this.root, { recursive: true, mode: 0o700 })
          await appendFile(path, JSON.stringify({ ts: new Date().toISOString(), ...value }) + "\n", { mode: 0o600 })
          return false
        },
        catch: () => true,
      })),
      Effect.catch(() => Effect.succeed(true)),
    )
  }
  guard(target = this.root) {
    return Effect.tryPromise({ try: () => MemoryDurability.assertPath(this.home, target, this.root), catch: failure })
  }
  private tree(target: string): Effect.Effect<void, MemoryGraph.MemoryGraphError> {
    const self = this
    return self.guard(target).pipe(
      Effect.andThen(Effect.tryPromise({ try: () => readdir(target, { withFileTypes: true }), catch: failure })),
      Effect.flatMap((entries) =>
        Effect.forEach(entries, (entry) =>
          entry.isDirectory() ? self.tree(join(target, entry.name)) : self.guard(join(target, entry.name)),
        ),
      ),
      Effect.asVoid,
    )
  }
  private readJSON<S extends Schema.Top>(target: string, schema: S, absent: Schema.Schema.Type<S>) {
    return this.guard(target).pipe(
      Effect.andThen(
        Effect.tryPromise({
          try: () =>
            Bun.file(target)
              .json()
              .catch((cause: unknown) => {
                if (missing(cause)) return absent
                throw cause
              }),
          catch: failure,
        }),
      ),
      Effect.flatMap((value) =>
        Schema.decodeUnknownEffect(schema)(value).pipe(
          Effect.mapError(() => error("io", "incompatible or corrupt global memory state; explicit reset required")),
        ),
      ),
    )
  }
  manifest() {
    const self = this
    return self
      .readJSON(self.path("manifest.json"), GlobalManifest, {
        version: 2,
        target: "global",
        schemaVersion: 3,
        backend: self.backend,
        revision: "absent-global-v2",
      })
      .pipe(
        Effect.flatMap((manifest) => {
          if (manifest.backend !== self.backend)
            return Effect.fail(error("io", "global memory backend differs from published storage"))
          return self.compatible().pipe(Effect.as(manifest))
        }),
      )
  }
  /** Refuse legacy artifacts at the chosen root; never reinterpret an old graph as new absence. */
  private compatible() {
    return this.settings().pipe(
      Effect.andThen(this.coordinator()),
      Effect.andThen(this.guard()),
      Effect.andThen(
        Effect.tryPromise({
          try: async () => {
            const entries = await readdir(this.root).catch((cause: unknown) => {
              if (missing(cause)) return []
              throw cause
            })
            const allowed = new Set([
              "manifest.json",
              "settings.json",
              "coordinator.json",
              "operations",
              "generations",
              "audit.jsonl",
              ".global.lock",
              ".coordinator.lock",
              ".operations.lock",
              ".global-operation.lock",
              ".terminal.lock",
            ])
            if (entries.some((name) => !allowed.has(name) && !/\.[a-f0-9-]{36}\.tmp$/.test(name)))
              throw error(
                "io",
                "incompatible global memory artifacts; run `positronic memory admin archive` to free storage; original files preserved",
              )
          },
          catch: failure,
        }),
      ),
    )
  }
  settings() {
    return this.readJSON(this.path("settings.json"), GlobalSettings, {
      version: 2,
      target: "global",
      revision: "absent-global-v2",
      dreamEnabled: false,
      intervalHours: 6,
      budget: {
        maxBatches: 10,
        maxAnalysisCalls: 200,
        maxDurationMs: 1800000,
        maxInputChars: 12000,
        maxOutputTokens: 1024,
      },
      sources: { version: 1, excludeProjectKeys: [], includeGlobal: true },
    })
  }
  setDreamEnabled(enabled: boolean, expectedRevision: string) {
    const self = this
    return self.gateLock(
      Effect.gen(function* () {
        const current = yield* self.settings()
        if (current.revision !== expectedRevision) return yield* error("conflict", "global settings revision changed")
        const next = { ...current, dreamEnabled: enabled, revision: crypto.randomUUID() }
        yield* self.guard(self.path("settings.json"))
        yield* MemoryDurability.writeJSON(self.path("settings.json"), next)
        return next
      }),
    )
  }
  coordinator() {
    return this.readJSON(this.path("coordinator.json"), Schema.Union([GlobalCoordinator, Schema.Undefined]), undefined)
  }
  reserveAutomaticCheck(now: number, intervalMs?: number) {
    const self = this
    return self.gateLock(
      Effect.gen(function* () {
        const settings = yield* self.settings()
        if (!settings.dreamEnabled) return { reserved: false as const, reason: "disabled" as const }
        const current = yield* self.coordinator()
        if (
          current &&
          (current.nextAutomaticCheckAt > now || (current.reservation && (yield* alive(current.reservation))))
        )
          return { reserved: false as const, reason: "not-due" as const }
        const reservation = { id: crypto.randomUUID(), pid: process.pid, host: hostname() }
        const next = {
          ...current,
          version: 2 as const,
          target: "global" as const,
          nextAutomaticCheckAt: now + (intervalMs ?? settings.intervalHours * 60 * 60 * 1000),
          reservation,
        }
        yield* self.guard(self.path("coordinator.json"))
        yield* MemoryDurability.writeJSON(self.path("coordinator.json"), next)
        return { reserved: true as const, reservation: reservation.id }
      }),
    )
  }
  finishAutomaticCheck(reservation: string, updated: boolean, now: number) {
    const self = this
    return self.gateLock(
      Effect.gen(function* () {
        const current = yield* self.coordinator()
        if (!current || current.reservation?.id !== reservation) return
        yield* self.guard(self.path("coordinator.json"))
        yield* MemoryDurability.writeJSON(self.path("coordinator.json"), {
          ...current,
          reservation: undefined,
          lastCheckedAt: now,
          ...(updated ? { lastSuccessfulUpdateAt: now } : {}),
        })
      }),
    )
  }
  lock<A, E, R>(effect: Effect.Effect<A, E, R>) {
    return this.read(() => Effect.void).pipe(
      Effect.andThen(this.guard(this.path(".global.lock"))),
      Effect.andThen(withLock(this.root, ".global.lock", effect, 1)),
    )
  }
  gateLock<A, E, R>(effect: Effect.Effect<A, E, R>) {
    return this.read(() => Effect.void).pipe(
      Effect.andThen(this.guard(this.path(".coordinator.lock"))),
      Effect.andThen(withLock(this.root, ".coordinator.lock", effect)),
    )
  }
  generationPath(id: string) {
    if (!Schema.is(GlobalGenerationID)(id)) throw error("invalid-input", "invalid global generation identity")
    return this.path("generations", id)
  }
  generation<A, E, R>(id: string, work: (lease: GlobalLease) => Effect.Effect<A, E, R>, manifest?: GlobalManifest) {
    const root = this.generationPath(id)
    const visibleJournalSources = new JournalOutbox.Outbox(join(this.home, "journal-state", "outbox.sqlite")).publishedSources()
    const evidenceVisible = (sourceId: string, sourceRevision: string) =>
      visibleJournalSources.has(`${sourceId}:${sourceRevision}`)
    return this.tree(root).pipe(
      Effect.andThen(
        Effect.acquireUseRelease(
          Effect.succeed(new GlobalMemoryAdapter.GlobalAdapter(root, this.backend, id, evidenceVisible)),
          (memory) =>
            work({
              memory,
              dreamRoot: join(root, "dream"),
              manifest: manifest ?? {
                version: 2,
                target: "global",
                schemaVersion: 3,
                backend: this.backend,
                generation: id,
                revision: "staging",
              },
            }),
          (memory) => memory.close(),
        ),
      ),
    )
  }
  initializeGeneration(id: string) {
    const root = this.generationPath(id)
    return this.manifest().pipe(
      Effect.andThen(this.guard(root)),
      Effect.andThen(Effect.tryPromise({ try: () => mkdir(root, { recursive: true, mode: 0o700 }), catch: failure })),
      Effect.andThen(this.generation(id, (lease) => lease.memory.initialize())),
    )
  }
  read<A, E, R>(work: (lease: GlobalLease | undefined) => Effect.Effect<A, E, R>) {
    return this.manifest().pipe(
      Effect.flatMap((manifest) =>
        manifest.generation
          ? this.generation(
              manifest.generation,
              (lease) => lease.memory.validate().pipe(Effect.andThen(work(lease))),
              manifest,
            )
          : work(undefined),
      ),
    )
  }
  /** Full validation of the published graph; the document is read and validated. */
  validate() {
    return this.read((lease) => Effect.succeed(lease)).pipe(Effect.as(this))
  }
  /** Cheap revalidation of the published storage, without materializing the graph. */
  assertReadable() {
    return this.manifest().pipe(
      Effect.flatMap((manifest) =>
        manifest.generation
          ? this.generation(manifest.generation, (lease) => lease.memory.assertReadable(), manifest)
          : Effect.void,
      ),
    )
  }
  seal(id: string) {
    const root = this.generationPath(id)
    const sync = async (target: string): Promise<void> => {
      await MemoryDurability.assertPath(this.home, target, this.root)
      const stat = await lstat(target)
      if (stat.isDirectory()) for (const name of await readdir(target)) await sync(join(target, name))
      const file = await open(target, "r")
      await file.sync().finally(() => file.close())
    }
    return this.guard(root).pipe(
      Effect.andThen(
        Effect.tryPromise({
          try: async () => {
            await sync(root)
            for (const target of [dirname(root), this.root, this.home, dirname(this.home)]) {
              const file = await open(target, "r")
              await file.sync().finally(() => file.close())
            }
          },
          catch: failure,
        }),
      ),
    )
  }
  /** CAS publishes only a sealed, readable v3 generation; readers keep retired generations. */
  publish(generation: string, expectedRevision: string) {
    return this.lock(this.publishLocked(generation, expectedRevision))
  }
  /** Explicit global delete is a manifest CAS; retired generations remain available to existing readers. */
  delete(expectedRevision: string) {
    const self = this
    return self.lock(Effect.gen(function* () {
      const current = yield* self.manifest()
      if (current.revision !== expectedRevision) return yield* error("conflict", "global graph revision changed")
      if (!current.generation) return yield* error("conflict", "global memory is already absent")
      const next = { ...current, generation: undefined, revision: crypto.randomUUID() }
      yield* self.guard(self.path("manifest.json"))
      yield* MemoryDurability.writeJSON(self.path("manifest.json"), next)
      return next
    }))
  }
  /** Explicit first publication only; never import local graphs, preferences or checkpoints. */
  createEmpty(expectedRevision: string) {
    const self = this
    return self.lock(
      Effect.gen(function* () {
        const current = yield* self.manifest()
        if (current.revision !== expectedRevision) return yield* error("conflict", "global graph revision changed")
        if (current.generation) return yield* error("conflict", "global memory is already published; use update")
        const generation = crypto.randomUUID()
        yield* self.initializeGeneration(generation)
        return yield* self.publishLocked(generation, expectedRevision)
      }),
    )
  }
  private publishLocked(generation: string, expectedRevision: string) {
    const self = this
    return Effect.gen(function* () {
      const previous = yield* self.manifest()
      if (previous.revision !== expectedRevision) return yield* error("conflict", "global graph revision changed")
      yield* self.generation(generation, (lease) => lease.memory.query(emptyPrincipal))
      yield* self.seal(generation)
      const next = { ...previous, generation, revision: crypto.randomUUID() }
      yield* self.guard(self.path("manifest.json"))
      yield* MemoryDurability.writeJSON(self.path("manifest.json"), next)
      return next
    })
  }
  /** Conservative revision advance before technical writes preserves invalidation on crash. */
  mutate<A, E, R>(work: (lease: GlobalLease) => Effect.Effect<A, E, R>) {
    const self = this
    return self.lock(
      Effect.gen(function* () {
        const current = yield* self.manifest()
        if (!current.generation) return yield* error("not-found", "global memory is not published")
        const next = { ...current, revision: crypto.randomUUID() }
        yield* self.generation(current.generation, (lease) => lease.memory.query(emptyPrincipal))
        yield* self.guard(self.path("manifest.json"))
        yield* MemoryDurability.writeJSON(self.path("manifest.json"), next)
        return yield* self.generation(current.generation, work, next)
      }),
    )
  }
  copyGeneration(from: string, to: string) {
    return this.lock(
      this.tree(this.generationPath(from)).pipe(
        Effect.andThen(this.guard(this.generationPath(to))),
        Effect.andThen(
          Effect.tryPromise({
            try: async () => {
              if (
                (await Bun.file(join(this.generationPath(to), "memory.sqlite")).exists()) ||
                (await lstat(this.generationPath(to))
                  .then(() => true)
                  .catch((cause: unknown) => {
                    if (missing(cause)) return false
                    throw cause
                  }))
              )
                throw error("conflict", "staging generation already exists")
              await mkdir(dirname(this.generationPath(to)), { recursive: true, mode: 0o700 })
              await cp(this.generationPath(from), this.generationPath(to), {
                recursive: true,
                errorOnExist: true,
                force: false,
              })
              // Bun versions differ in cp mode preservation. A generation remains private
              // before any lease can open it, independently of the process umask.
              await chmod(this.generationPath(to), 0o700)
              for (const entry of await readdir(this.generationPath(to), { recursive: true, withFileTypes: true })) {
                await chmod(join(entry.parentPath, entry.name), entry.isDirectory() ? 0o700 : 0o600)
              }
            },
            catch: failure,
          }),
        ),
      ),
    )
  }
  /**
   * Operator command: move a previous-format root out of the way so a fresh global
   * graph may be published. The move is non-destructive; legacy files stay available
   * beside $POSITRONIC_HOME under a timestamped sibling. The next startup will refuse
   * the same shape unless the operator removes or archives the directory again.
   *
   * The guard is intentionally bypassed: archives must succeed even when the source
   * root is the reason storage is incompatible (non-private files, foreign owner,
   * or stale artifacts) so the operator can recover without manually chmod-ing them.
   */
  archiveLegacy(): Effect.Effect<
    { archive: string; renamed: readonly string[] },
    MemoryGraph.MemoryGraphError
  > {
    const self = this
    return Effect.gen(function* () {
      const exists: readonly string[] = yield* Effect.tryPromise({
        try: async () => {
          try {
            return await readdir(self.root)
          } catch (cause) {
            if (missing(cause)) return []
            throw cause
          }
        },
        catch: failure,
      })
      if (exists.length === 0)
        return yield* error("not-found", "global memory directory is empty; nothing to archive")
      const stamp = new Date().toISOString().replace(/[:.]/g, "-")
      const archive = join(self.home, `memory.${stamp}.bak`)
      const renamed: string[] = []
      yield* Effect.tryPromise({
        try: async () => {
          for (const entry of exists) {
            await mkdir(archive, { recursive: true, mode: 0o700 })
            await cp(join(self.root, entry), join(archive, entry), {
              recursive: true,
              errorOnExist: true,
              force: false,
            })
            renamed.push(entry)
          }
          await rm(self.root, { recursive: true, force: true })
        },
        catch: failure,
      })
      return { archive, renamed }
    }).pipe(Effect.withSpan("positronic.memory.archiveLegacy"))
  }
}
const emptyGrant: MemoryEvidence.Grant = { projectKeys: [], sessionIDs: [], global: false }
const emptyPrincipal: MemoryEvidence.Principal = {
  id: "storage-validator",
  authorizationRevision: "internal",
  administrative: false,
  read: emptyGrant,
  write: emptyGrant,
  traverse: emptyGrant,
  provenance: emptyGrant,
}
function alive(reservation: { pid: number; host: string }) {
  if (reservation.host !== hostname()) return Effect.succeed(true)
  return Effect.try({
    try: () => {
      process.kill(reservation.pid, 0)
      return true
    },
    catch: (cause) => !(!!cause && typeof cause === "object" && "code" in cause && cause.code === "ESRCH"),
  }).pipe(Effect.catch((value) => Effect.succeed(value)))
}
export * as MemoryGlobalStorage from "./global-storage"
