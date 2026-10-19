import { cp, readdir } from "node:fs/promises"
import { hostname } from "node:os"
import { Cause, Effect, Schema } from "effect"
import { MemoryEvidence, MemoryGraph } from "@positronic/memory-graphify"
import { MemoryDurability } from "@positronic/memory-graphify/durability"
import { withLock } from "@positronic/memory-graphify/lock"
import { GlobalManifest, GlobalBudget, GlobalStorage, type GlobalLease } from "./global-storage"
import { error } from "./storage"
import type { Candidate } from "./dream-pipeline"
import { TaskStore, LIMITS } from "@/heartbeat/task-store"

export const Action = Schema.Literals(["create", "update", "delete", "recreate"])
const Source = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  revision: Schema.String,
  updatedAt: Schema.optional(Schema.Number),
  projectKey: Schema.optional(MemoryEvidence.ProjectKey),
})
export const Operation = Schema.Struct({
  version: Schema.Literal(2),
  id: Schema.String,
  action: Action,
  idempotencyKey: Schema.String,
  requestHash: Schema.String,
  base: GlobalManifest,
  targetGeneration: Schema.optional(Schema.String),
  state: Schema.Literals(["queued", "running", "success", "partial", "failed"]),
  phase: Schema.Literals(["inventory", "processing", "publishing", "complete"]),
  sources: Schema.Array(Source),
  processed: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  batches: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  analysisCalls: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  budget: GlobalBudget,
  sourceFingerprint: Schema.String,
  pid: Schema.Int.check(Schema.isGreaterThan(0)),
  host: Schema.String,
  createdAt: Schema.String,
  finishedAt: Schema.optional(Schema.String),
  result: Schema.optional(Schema.Literals(["published", "deleted", "no-op", "no-sources"])),
  auditFailed: Schema.optional(Schema.Boolean),
  error: Schema.optional(Schema.String),
  errorCode: Schema.optional(Schema.String),
  resumable: Schema.Boolean,
  attempt: Schema.optional(Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))),
  completionID: Schema.optional(Schema.String),
})
export type Operation = Schema.Schema.Type<typeof Operation>
export interface Completion {
  readonly id: string
  readonly sequence: number
  readonly operationID: string
  readonly attempt: number
  readonly state: "committed"
  readonly operation: Operation
  readonly publishedAt: string
}
export const JOURNAL_TASK = "journalize-dream"
export const completionID = (id: string, attempt: number) =>
  MemoryGraph.fingerprint(["dream-completion-v1", id, attempt])
export const Request = Schema.Struct({
  version: Schema.Literal(3),
  target: Schema.Literal("global"),
  sourceFingerprint: Schema.String,
  budget: GlobalBudget,
  action: Action,
  idempotencyKey: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(256)),
  expectedRevision: Schema.String,
  confirmation: Schema.optional(
    Schema.Struct({ action: Action, revision: Schema.String, acknowledgement: Schema.String }),
  ),
  resumeOperationID: Schema.optional(Schema.String),
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export type Request = Schema.Schema.Type<typeof Request>
export interface Dependencies {
  readonly sources: (
    lease: GlobalLease,
    rebuild?: boolean,
  ) => Effect.Effect<readonly Candidate[], MemoryGraph.MemoryGraphError>
  readonly load: (
    source: Operation["sources"][number],
  ) => Effect.Effect<Candidate | undefined, MemoryGraph.MemoryGraphError>
  readonly current: (candidate: Candidate) => Effect.Effect<boolean>
  /** Authorization and evidence conversion are server-owned and happen before each commit. */
  readonly process: (
    lease: GlobalLease,
    candidate: Candidate,
    operationID: string,
  ) => Effect.Effect<void, MemoryGraph.MemoryGraphError>
  readonly authorize: (
    permission: "memory_upsert" | "memory_delete",
    candidate?: Pick<Candidate, "origin">,
  ) => Effect.Effect<void, MemoryGraph.MemoryGraphError>
}

const active = (op: Operation) => op.state === "queued" || op.state === "running"
const pathFor = (storage: GlobalStorage, id: string) => {
  if (!/^[a-f0-9-]{36}$/.test(id)) throw error("invalid-input", "invalid operation ID")
  return storage.path("operations", `${id}.json`)
}
const terminal = (operation: Operation) => ["success", "partial", "failed"].includes(operation.state)

/** Global generation staging, source pinning, durable progress and manifest CAS. */
export class GlobalGraphOperations {
  constructor(
    readonly storage: GlobalStorage,
    readonly tasks = new TaskStore(storage.home),
    readonly options: { fault?: (point: "reserved" | "terminal" | "handoff") => void } = {},
  ) {}

  read(id: string) {
    return Effect.try({ try: () => pathFor(this.storage, id), catch: MemoryGraph.failure }).pipe(
      Effect.flatMap((path) =>
        this.storage.guard(path).pipe(
          Effect.andThen(
            Effect.tryPromise({
              try: () => Bun.file(path).json(),
              catch: () => error("not-found", "operation unavailable"),
            }),
          ),
          Effect.flatMap((value) =>
            Schema.decodeUnknownEffect(Operation)(value).pipe(
              Effect.mapError(() => error("io", "operation record is corrupt")),
            ),
          ),
          Effect.flatMap((op) =>
            op.id === id ? Effect.succeed(op) : Effect.fail(error("io", "operation identity mismatch")),
          ),
        ),
      ),
    )
  }

  list() {
    const directory = this.storage.path("operations")
    return this.storage.guard(directory).pipe(
      Effect.andThen(
        Effect.tryPromise({
          try: () =>
            readdir(directory).catch((cause: NodeJS.ErrnoException) => {
              if (cause.code === "ENOENT") return []
              throw cause
            }),
          catch: () => error("io", "operation inventory unavailable"),
        }),
      ),
      Effect.flatMap((files) =>
        Effect.forEach(
          files.filter((name) => /^[a-f0-9-]{36}\.json$/.test(name)),
          (name) => this.read(name.slice(0, -5)),
        ),
      ),
      Effect.map((items) => items.toSorted((a, b) => a.createdAt.localeCompare(b.createdAt))),
    )
  }

  private save(op: Operation) {
    if (op.completionID && Buffer.byteLength(JSON.stringify(op)) > LIMITS.payload)
      return Effect.fail(error("invalid-input", "operation exceeds its completion reservation"))
    const path = pathFor(this.storage, op.id)
    return this.storage.guard(path).pipe(Effect.andThen(MemoryDurability.writeJSON(path, op)))
  }

  private publishCompletion(op: Operation) {
    if (!terminal(op) || !op.completionID) return Effect.void
    return this.tasks
      .publish(JOURNAL_TASK, {
        id: op.completionID,
        operationID: op.id,
        attempt: op.attempt ?? 1,
        payload: JSON.stringify(op),
      })
      .pipe(Effect.mapError((cause) => error(cause.reason === "busy" ? "busy" : "io", cause.message)))
  }

  /** Terminal file precedes handoff. Its admitted reservation and stable ID survive crashes and resume. */
  private finish(op: Operation) {
    const self = this
    return self.storage.guard(self.storage.path(".terminal.lock")).pipe(
      Effect.andThen(
        withLock(
          self.storage.root,
          ".terminal.lock",
          Effect.gen(function* () {
            const current = yield* self.read(op.id)
            if ((current.attempt ?? 1) !== (op.attempt ?? 1)) return yield* error("conflict", "stale operation attempt")
            if (terminal(current)) {
              yield* self.publishCompletion(current)
              return current
            }
            yield* self.save(op)
            yield* Effect.sync(() => self.options.fault?.("terminal"))
            yield* self.publishCompletion(op)
            yield* Effect.sync(() => self.options.fault?.("handoff"))
            return op
          }),
          2,
        ),
      ),
    )
  }

  recoverCompletions() {
    const self = this
    return self
      .list()
      .pipe(
        Effect.flatMap((items) =>
          Effect.forEach(items, (op) => self.publishCompletion(op), { concurrency: 1, discard: true }),
        ),
      )
  }

  completions(input: { afterSequence?: number; limit?: number; due?: boolean } = {}) {
    return this.recoverCompletions().pipe(
      Effect.andThen(this.tasks.sources(JOURNAL_TASK, { ...input, limit: input.limit ?? 100 })),
      Effect.flatMap((items) =>
        Effect.forEach(items, (item) =>
          Schema.decodeUnknownEffect(Schema.UnknownFromJsonString.pipe(Schema.decodeTo(Operation)))(item.payload).pipe(
            Effect.mapError(() => error("io", "completion payload is corrupt")),
            Effect.map(
              (operation): Completion => ({
                id: item.id,
                sequence: item.sequence,
                operationID: item.operation_id,
                attempt: item.attempt,
                state: "committed",
                operation,
                publishedAt: item.published_at!,
              }),
            ),
          ),
        ),
      ),
      Effect.mapError((cause) => (cause instanceof MemoryGraph.MemoryGraphError ? cause : error("io", cause.message))),
    )
  }

  acknowledgeCompletion(id: string, destinations: number) {
    return this.tasks
      .acknowledge(JOURNAL_TASK, id, destinations)
      .pipe(Effect.mapError((cause) => error("conflict", cause.message)))
  }

  recover() {
    const self = this
    const work = Effect.gen(function* () {
      const manifest = yield* self.storage.manifest()
      const operations = yield* self.list()
      yield* self.recoverCompletions()
      yield* self.tasks
        .releaseReservations(
          JOURNAL_TASK,
          operations.flatMap((op) => (op.completionID ? [op.completionID] : [])),
        )
        .pipe(Effect.mapError((cause) => error("io", cause.message)))
      for (const op of operations) {
        if (!active(op)) continue
        const published =
          (op.action === "delete" && !manifest.generation && manifest.revision !== op.base.revision) ||
          (op.action !== "delete" && !!op.targetGeneration && manifest.generation === op.targetGeneration)
        if (op.phase === "publishing" && published) {
          const auditFailed = yield* self.storage.audit({
            capability: "experimental.positronic.memory.graph.operate",
            operationID: op.id,
            action: op.action,
            result: op.action === "delete" ? "deleted; recovered" : "published; recovered",
            origins: op.sources.map(({ id, projectKey }) => ({ sessionID: id, projectKey })),
          })
          yield* self.finish({
            ...op,
            auditFailed: op.auditFailed || auditFailed,
            state: "success",
            phase: "complete",
            result: op.action === "delete" ? "deleted" : "published",
            resumable: false,
            error: undefined,
            errorCode: undefined,
            finishedAt: new Date().toISOString(),
          })
          continue
        }
        const alive =
          op.host !== hostname() ||
          Effect.runSync(
            Effect.try({
              try: () => {
                process.kill(op.pid, 0)
                return true
              },
              catch: (cause) => !(!!cause && typeof cause === "object" && "code" in cause && cause.code === "ESRCH"),
            }).pipe(Effect.catch((value) => Effect.succeed(value))),
          )
        if (!alive)
          yield* self.finish({
            ...op,
            state: "partial",
            resumable: op.action !== "delete",
            error: "abandoned global operation recovered",
            errorCode: "interrupted",
            finishedAt: new Date().toISOString(),
          })
      }
    })
    return self.storage
      .guard(self.storage.path(".operations.lock"))
      .pipe(Effect.andThen(withLock(self.storage.root, ".operations.lock", work, 2)))
  }

  submit(input: Request) {
    const self = this
    return self.storage.guard(self.storage.path(".operations.lock")).pipe(
      Effect.andThen(self.storage.guard(self.storage.path(".terminal.lock"))),
      Effect.andThen(
        withLock(
          self.storage.root,
          ".operations.lock",
          withLock(
            self.storage.root,
            ".terminal.lock",
            Effect.gen(function* () {
              yield* Schema.decodeUnknownEffect(Request)(input, { onExcessProperty: "error" }).pipe(
                Effect.mapError(() => error("invalid-input", "version 3 global operation contract required")),
              )
              yield* self.recoverCompletions()
              const admitted = yield* self.list()
              yield* self.tasks
                .releaseReservations(
                  JOURNAL_TASK,
                  admitted.flatMap((op) => (op.completionID ? [op.completionID] : [])),
                )
                .pipe(Effect.mapError((cause) => error("io", cause.message)))
              const repeated = admitted.find((op) => op.idempotencyKey === input.idempotencyKey)
              if (repeated) {
                const requestHash = MemoryGraph.fingerprint(input)
                if (repeated.requestHash !== requestHash)
                  return yield* error("conflict", "operation key has different parameters")
                return repeated
              }
              const configuration = yield* self.storage.settings()
              if (input.sourceFingerprint !== MemoryGraph.fingerprint(configuration.sources))
                return yield* error("conflict", "global source selection changed")
              if (
                Object.entries(input.budget).some(
                  ([key, value]) => value > configuration.budget[key as keyof typeof configuration.budget],
                )
              )
                return yield* error("invalid-input", "operation budget exceeds global settings")
              const base = yield* self.storage.manifest()
              if (input.expectedRevision !== undefined && input.expectedRevision !== base.revision)
                return yield* error("conflict", "global graph revision changed")
              yield* input.action === "delete" || input.action === "recreate"
                ? input.confirmation?.action === input.action &&
                  input.confirmation.acknowledgement ===
                    (input.action === "delete" ? "DELETE GLOBAL MEMORY" : "RECREATE GLOBAL MEMORY")
                  ? Effect.void
                  : error("forbidden", "global destructive confirmation required")
                : Effect.void
              const ops = yield* self.list()
              if (input.confirmation && input.confirmation.revision !== base.revision)
                return yield* error("conflict", "global destructive confirmation is stale")
              if (input.resumeOperationID) {
                const previous = ops.find((op) => op.id === input.resumeOperationID)
                if (
                  !previous ||
                  previous.action !== input.action ||
                  previous.state !== "partial" ||
                  !previous.resumable ||
                  previous.base.revision !== base.revision ||
                  previous.base.generation !== base.generation ||
                  previous.action === "delete"
                )
                  return yield* error("conflict", "global operation cannot resume against the current graph")
                if (ops.some((op) => active(op))) return yield* error("busy", "global Memory already has an operation")
                const attempt = (previous.attempt ?? 1) + 1
                const completion = completionID(previous.id, attempt)
                const captured = yield* self.tasks
                  .reserve(JOURNAL_TASK, completion, previous.id, attempt)
                  .pipe(Effect.mapError((cause) => error(cause.reason === "busy" ? "busy" : "io", cause.message)))
                const resumed: Operation = {
                  ...previous,
                  idempotencyKey: input.idempotencyKey,
                  requestHash: MemoryGraph.fingerprint(input),
                  state: "queued",
                  pid: process.pid,
                  host: hostname(),
                  createdAt: new Date().toISOString(),
                  finishedAt: undefined,
                  error: undefined,
                  errorCode: undefined,
                  resumable: false,
                  attempt,
                  completionID: captured ? completion : undefined,
                  budget: input.budget,
                  sourceFingerprint: input.sourceFingerprint,
                }
                yield* Effect.sync(() => self.options.fault?.("reserved"))
                yield* self.save(resumed)
                return resumed
              }
              if (ops.some(active)) return yield* error("busy", "global Memory already has an operation")
              if (input.action === "create" && base.generation)
                return yield* error("conflict", "global graph already exists")
              if ((input.action === "update" || input.action === "delete") && !base.generation)
                return yield* error("conflict", "global graph is absent")
              const id = crypto.randomUUID()
              const completion = completionID(id, 1)
              const captured = yield* self.tasks
                .reserve(JOURNAL_TASK, completion, id, 1)
                .pipe(Effect.mapError((cause) => error(cause.reason === "busy" ? "busy" : "io", cause.message)))
              const op: Operation = {
                version: 2,
                id,
                action: input.action,
                idempotencyKey: input.idempotencyKey,
                requestHash: MemoryGraph.fingerprint(input),
                base,
                targetGeneration: input.action === "delete" ? undefined : crypto.randomUUID(),
                state: "queued",
                phase: "inventory",
                sources: [],
                processed: 0,
                batches: 0,
                analysisCalls: 0,
                budget: input.budget,
                sourceFingerprint: input.sourceFingerprint,
                pid: process.pid,
                host: hostname(),
                createdAt: new Date().toISOString(),
                resumable: false,
                attempt: 1,
                completionID: captured ? completion : undefined,
              }
              yield* Effect.sync(() => self.options.fault?.("reserved"))
              yield* self.save(op)
              return op
            }),
            2,
          ),
          2,
        ),
      ),
    )
  }

  execute(id: string, deps: Dependencies) {
    const self = this
    const work = self.storage.guard(self.storage.path(".global-operation.lock")).pipe(
      Effect.andThen(
        withLock(
          self.storage.root,
          ".global-operation.lock",
          Effect.gen(function* () {
            let op = yield* self.read(id)
            if (!active(op)) return op
            if (op.pid !== process.pid || op.host !== hostname())
              return yield* error("busy", "operation belongs to another worker")
            const configuration = yield* self.storage.settings()
            if (op.sourceFingerprint !== MemoryGraph.fingerprint(configuration.sources))
              return yield* error("conflict", "global source selection changed")
            const base = yield* self.storage.manifest()
            if (base.revision !== op.base.revision || base.generation !== op.base.generation)
              return yield* error("conflict", "global graph base changed")
            op = { ...op, state: "running" }
            yield* self.save(op)
            const started = Date.now()
            if (op.action === "delete") {
              yield* deps.authorize("memory_delete")
              op = { ...op, phase: "publishing" }
              yield* self.save(op)
              yield* self.storage.delete(base.revision)
              const auditFailed = yield* self.storage.audit({
                capability: "experimental.positronic.memory.graph.operate",
                operationID: op.id,
                action: op.action,
                result: "deleted",
                origins: [],
              })
              op = {
                ...op,
                auditFailed,
                state: "success",
                phase: "complete",
                result: "deleted",
                finishedAt: new Date().toISOString(),
              }
              yield* self.finish(op)
              return op
            }
            if (op.phase === "inventory") {
              op = { ...op, targetGeneration: crypto.randomUUID() }
              yield* self.save(op)
              if ((op.action === "update" || op.action === "recreate") && op.base.generation)
                yield* self.storage.copyGeneration(op.base.generation, op.targetGeneration!)
              else yield* self.storage.initializeGeneration(op.targetGeneration!)
              if (op.action === "recreate") yield* deps.authorize("memory_delete")
              const candidates = yield* self.storage.generation(op.targetGeneration!, (lease) =>
                deps.sources(lease, op.action === "recreate"),
              )
              if (!candidates.length && op.action === "recreate") {
                op = {
                  ...op,
                  state: "success",
                  phase: "complete",
                  result: "no-sources",
                  finishedAt: new Date().toISOString(),
                }
                yield* self.finish(op)
                return op
              }
              // Preserve human supports; rebuild only session evidence with full administrative authority.
              if (op.action === "recreate")
                yield* self.storage.generation(op.targetGeneration!, (lease) => lease.memory.retractSessionEvidence())
              if (!candidates.length && op.action === "update") {
                op = {
                  ...op,
                  state: "success",
                  phase: "complete",
                  result: "no-op",
                  finishedAt: new Date().toISOString(),
                }
                yield* self.finish(op)
                return op
              }
              if (candidates.length > 10000)
                return yield* error("invalid-input", "global source inventory exceeds limit")
              if (new Set(candidates.map((item) => item.id)).size !== candidates.length)
                return yield* error("conflict", "duplicate session identity in global source inventory")
              op = {
                ...op,
                sources: candidates.map(({ id, title, revision, updatedAt, origin }) => ({
                  id,
                  title: title.slice(0, 256),
                  revision,
                  updatedAt,
                  projectKey: origin?.projectKey,
                })),
                targetGeneration: op.targetGeneration,
              }
              yield* self.save(op)
              op = { ...op, phase: "processing" }
              yield* self.save(op)
            }
            for (const source of op.sources) {
              const identity = { origin: { projectKey: source.projectKey, resolution: "verified" as const } }
              yield* deps.authorize("memory_upsert", identity)
              const candidate = yield* deps.load(source)
              if (!candidate || candidate.revision !== source.revision || !(yield* deps.current(candidate))) {
                op = {
                  ...op,
                  state: "partial",
                  resumable: false,
                  error: "source changed or became active; restart required",
                  errorCode: "source-changed",
                  finishedAt: new Date().toISOString(),
                }
                yield* self.finish(op)
                return op
              }
            }
            if (op.action === "recreate") yield* deps.authorize("memory_delete")
            if (op.sources.length === 0) yield* deps.authorize("memory_upsert")
            const generation = op.targetGeneration!
            while (op.processed < op.sources.length) {
              if (
                Date.now() - started >= op.budget.maxDurationMs ||
                op.batches >= op.budget.maxBatches ||
                op.analysisCalls >= op.budget.maxAnalysisCalls
              ) {
                op = {
                  ...op,
                  state: "partial",
                  resumable: true,
                  error: "operation budget exhausted",
                  errorCode: "budget-exhausted",
                  finishedAt: new Date().toISOString(),
                }
                yield* self.finish(op)
                return op
              }
              const end = Math.min(
                op.sources.length,
                op.processed + 20,
                op.processed + op.budget.maxAnalysisCalls - op.analysisCalls,
              )
              const sources = op.sources.slice(op.processed, end)
              yield* self.storage.generation(generation, (lease) =>
                Effect.forEach(
                  sources,
                  (source) =>
                    Effect.gen(function* () {
                      const identity = { origin: { projectKey: source.projectKey, resolution: "verified" as const } }
                      yield* deps.authorize("memory_upsert", identity)
                      const candidate = yield* deps.load(source)
                      if (!candidate || candidate.revision !== source.revision || !(yield* deps.current(candidate)))
                        return yield* error("conflict", "pinned source changed during processing")
                      op = { ...op, analysisCalls: op.analysisCalls + 1 }
                      yield* self.save(op)
                      yield* deps.process(lease, candidate, op.id)
                      op = { ...op, processed: op.processed + 1 }
                      yield* self.save(op)
                    }),
                  { concurrency: 1 },
                ),
              )
              op = { ...op, batches: op.batches + 1 }
              yield* self.save(op)
            }
            for (const source of op.sources) {
              const identity = { origin: { projectKey: source.projectKey, resolution: "verified" as const } }
              yield* deps.authorize("memory_upsert", identity)
              const candidate = yield* deps.load(source)
              if (!candidate || candidate.revision !== source.revision || !(yield* deps.current(candidate)))
                return yield* error("conflict", "global source changed before publication")
            }
            const current = yield* self.storage.manifest()
            if (current.revision !== op.base.revision || current.generation !== op.base.generation)
              return yield* error("conflict", "global graph changed during staging")
            yield* self.storage.seal(generation)
            op = { ...op, phase: "publishing" }
            yield* self.save(op)
            yield* self.storage.publish(generation, op.base.revision)
            const auditFailed = yield* self.storage.audit({
              capability: "experimental.positronic.memory.graph.operate",
              operationID: op.id,
              action: op.action,
              result: "published",
              origins: op.sources.map(({ id, projectKey }) => ({ sessionID: id, projectKey })),
            })
            op = {
              ...op,
              auditFailed,
              state: "success",
              phase: "complete",
              result: "published",
              finishedAt: new Date().toISOString(),
            }
            yield* self.finish(op)
            return op
          }),
          2,
        ),
      ),
    )
    return work.pipe(
      Effect.catchCause((cause) => {
        const failure = cause.reasons
          .filter(Cause.isFailReason)
          .map((reason) => reason.error)
          .find((error) => error instanceof MemoryGraph.MemoryGraphError)
        // A repeated submit can meet the existing worker's lock. It must never rewrite that worker's progress.
        if (failure?.reason === "busy") return Effect.failCause(cause)
        const errorCode =
          failure?.reason === "conflict"
            ? /source/.test(failure.message)
              ? "source-changed"
              : "revision-changed"
            : failure?.reason === "forbidden"
              ? "permission-insufficient"
              : failure?.reason === "invalid-input"
                ? "invalid-contract"
                : "interrupted"
        return self.read(id).pipe(
          Effect.flatMap((op) =>
            active(op)
              ? self.finish({
                  ...op,
                  state: "partial",
                  resumable: errorCode === "interrupted",
                  errorCode,
                  error: failure?.message ?? "global operation interrupted; staging retained",
                  finishedAt: new Date().toISOString(),
                })
              : Effect.void,
          ),
          Effect.andThen(Effect.failCause(cause)),
        )
      }),
    )
  }
}

export * as MemoryGlobalGraphOperations from "./global-graph-operations"
