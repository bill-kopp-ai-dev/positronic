import { cp, readdir } from "node:fs/promises"
import { hostname } from "node:os"
import { Effect, Schema } from "effect"
import { MemoryGraph } from "@positronic/memory-graphify"
import { NonNegativeInt, PositiveInt } from "@opencode-ai/core/schema"
import { ProjectStorage, Manifest, StorageID, error, writeJSON } from "./project-storage"
import { DreamPipeline, type Candidate } from "./dream-pipeline"
import { type Analysis, type Project } from "./dream-store"
import type { Settings } from "./runtime"

export const Action = Schema.Literals(["create", "update", "delete", "recreate"])
export type Action = Schema.Schema.Type<typeof Action>
const Source = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  revision: Schema.String,
  updatedAt: Schema.optional(Schema.Number),
})
export const Budget = Schema.Struct({
  maxBatches: PositiveInt.check(Schema.isLessThanOrEqualTo(10)),
  maxAnalysisCalls: PositiveInt.check(Schema.isLessThanOrEqualTo(200)),
  maxDurationMs: PositiveInt.check(Schema.isLessThanOrEqualTo(1800000)),
})
export type Budget = Schema.Schema.Type<typeof Budget>
export const Operation = Schema.Struct({
  version: Schema.Literal(1),
  id: StorageID,
  projectKey: Schema.String,
  action: Action,
  idempotencyKey: Schema.String,
  requestHash: Schema.String,
  base: Manifest,
  targetGeneration: Schema.optional(StorageID),
  publicationRevision: Schema.String,
  resumeOperationID: Schema.optional(StorageID),
  state: Schema.Literals(["queued", "running", "success", "partial", "failed", "cancelled"]),
  phase: Schema.Literals(["inventory", "processing", "publishing", "complete"]),
  sources: Schema.Array(Source),
  processed: NonNegativeInt,
  batches: NonNegativeInt,
  analysisCalls: NonNegativeInt,
  tokens: NonNegativeInt,
  cost: Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0)),
  unmeteredAnalyses: NonNegativeInt,
  degraded: Schema.Boolean,
  budget: Budget,
  maxInputChars: NonNegativeInt,
  maxOutputTokens: NonNegativeInt,
  pid: PositiveInt,
  host: Schema.String,
  createdAt: Schema.String,
  finishedAt: Schema.optional(Schema.String),
  resumable: Schema.Boolean,
  discarded: Schema.Boolean,
  result: Schema.optional(Schema.Literals(["published", "deleted", "no-op", "no-sources"])),
  auditFailed: Schema.optional(Schema.Boolean),
  cleanupPending: Schema.Boolean,
  error: Schema.optional(Schema.String),
}).annotate({ identifier: "PositronicMemoryGraphOperation" })
export type Operation = Schema.Schema.Type<typeof Operation>
export const Request = Schema.Struct({
  action: Action,
  projectKey: Schema.String,
  idempotencyKey: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(256)),
  expectedRevision: Schema.optional(Schema.String),
  confirmation: Schema.optional(Schema.Struct({ action: Action, projectKey: Schema.String, revision: Schema.String })),
  resumeOperationID: Schema.optional(StorageID),
  budget: Schema.optional(
    Schema.Struct({
      maxBatches: Schema.optional(Budget.fields.maxBatches),
      maxAnalysisCalls: Schema.optional(Budget.fields.maxAnalysisCalls),
      maxDurationMs: Schema.optional(Budget.fields.maxDurationMs),
    }),
  ),
})
export type Request = Schema.Schema.Type<typeof Request>
export interface Dependencies {
  readonly authorize?: (permission: string) => Effect.Effect<void, MemoryGraph.MemoryGraphError>
  readonly settings: Settings["dream"]
  readonly sources: (prior?: Project) => Effect.Effect<readonly Candidate[], MemoryGraph.MemoryGraphError>
  readonly load: (
    source: Schema.Schema.Type<typeof Source>,
  ) => Effect.Effect<Candidate | undefined, MemoryGraph.MemoryGraphError>
  readonly current: (source: Candidate) => Effect.Effect<boolean>
  readonly analyze: (source: Candidate) => Effect.Effect<Analysis>
  readonly propose: DreamPipeline.Dependencies["propose"]
}
export const defaultBudget: Budget = { maxBatches: 10, maxAnalysisCalls: 200, maxDurationMs: 1800000 }
const active = (op: Operation) => op.state === "queued" || op.state === "running"
export function ownerAlive(op: Pick<Operation, "pid" | "host">) {
  if (op.host !== hostname()) return true
  return Effect.runSync(
    Effect.try({
      try: () => {
        process.kill(op.pid, 0)
        return true
      },
      catch: (cause) => !(!!cause && typeof cause === "object" && "code" in cause && cause.code === "ESRCH"),
    }).pipe(Effect.catch((alive) => Effect.succeed(alive))),
  )
}
export interface Interface {
  /**
   * Persists a bounded, idempotent graph operation under project ownership and CAS.
   * Caller must authorize the project; HTTP and CLI preserve contextual confirmation and CAS.
   * @capability experimental.positronic.memory.graph.operate
   * @invoker operator, runtime
   * @input Request (action/projectKey/idempotencyKey/base revision/confirmation/budget/resume)
   * @output Operation; submission is durable before execution
   * @example yield* operations.submit({ action: "create", projectKey, idempotencyKey: "create-1" })
   * @adr 0021
   */
  readonly submit: (input: Request) => Effect.Effect<Operation, MemoryGraph.MemoryGraphError>
  /**
   * Reads a durable operation only in its owning project; callers authorize the project first.
   * @capability experimental.positronic.memory.graph.operation.get
   * @invoker operator, runtime
   * @input operationID in the authorized project
   * @output Operation (phase, progress, budgets, degraded, auditFailed, resumable, cleanupPending)
   * @example yield* operations.get(operationID)
   * @adr 0021
   */
  readonly get: (id: string) => Effect.Effect<Operation, MemoryGraph.MemoryGraphError>
}
export class GraphOperations implements Interface {
  constructor(
    readonly storage: ProjectStorage,
    readonly settings: Settings["dream"],
  ) {}
  get(id: string) {
    return readOperation(this.storage, id)
  }
  list() {
    return listOperations(this.storage)
  }
  save(op: Operation) {
    const path = operationPath(this.storage, op.id)
    return this.storage.guard(path).pipe(
      Effect.andThen(Schema.decodeUnknownEffect(Operation)(op)),
      Effect.mapError(() => error("io", "invalid operation record")),
      Effect.flatMap((op) => writeJSON(path, op)),
    )
  }
  private recover() {
    const self = this
    return Effect.gen(function* () {
      const manifest = yield* self.storage.manifest()
      for (const op of yield* self.list()) {
        if (
          op.phase === "publishing" &&
          manifest.revision === op.publicationRevision &&
          manifest.generation === op.targetGeneration
        ) {
          const auditFailed = yield* self.storage.audit({
            capability: "experimental.positronic.memory.graph.operate",
            operationID: op.id,
            action: op.action,
            result: "publication recovered",
          })
          yield* self.save({
            ...op,
            auditFailed: op.auditFailed || auditFailed,
            state: "success",
            phase: "complete",
            result: op.action === "delete" ? "deleted" : "published",
            resumable: false,
            error: undefined,
            finishedAt: new Date().toISOString(),
          })
          continue
        }
        if (!active(op) || ownerAlive(op)) continue
        yield* self.save({
          ...op,
          state: "partial",
          resumable: true,
          error: "abandoned owner recovered",
          finishedAt: new Date().toISOString(),
        })
      }
    })
  }
  submit(input: Request) {
    const self = this
    return Effect.gen(function* () {
      const repeated = (yield* self.list()).find((op) => op.idempotencyKey === input.idempotencyKey)
      if (
        repeated &&
        ((active(repeated) && ownerAlive(repeated)) || (!active(repeated) && repeated.phase !== "publishing"))
      ) {
        if (repeated.requestHash !== requestHash(input, { ...defaultBudget, ...input.budget }))
          return yield* error("conflict", "operation key has different parameters")
        return repeated
      }
      return yield* self.storage.lock(
        Effect.gen(function* () {
          if (input.projectKey !== self.storage.owner.projectKey)
            return yield* error("forbidden", "operation project differs from authorized project")
          if (
            !input.idempotencyKey.trim() ||
            input.idempotencyKey.length > 256 ||
            !["create", "update", "delete", "recreate"].includes(input.action)
          )
            return yield* error("invalid-input", "invalid graph action or idempotency key")
          const budget = { ...defaultBudget, ...input.budget }
          if (
            Object.entries(budget).some(
              ([key, value]) => !Number.isInteger(value) || value < 1 || value > defaultBudget[key as keyof Budget],
            )
          )
            return yield* error("invalid-input", "operation budget must be positive and within the server ceiling")
          const hash = requestHash(input, budget)
          yield* self.recover()
          const operations = yield* self.list()
          const repeated = operations.find((op) => op.idempotencyKey === input.idempotencyKey)
          if (repeated) {
            if (repeated.requestHash !== hash) return yield* error("conflict", "operation key has different parameters")
            return repeated
          }
          if (operations.some(active)) return yield* error("busy", "project already has a graph operation")
          const base = yield* self.storage.manifest()
          if ((input.action === "create") === !!base.generation)
            return yield* error("conflict", "graph action precondition changed")
          if (input.expectedRevision !== undefined && input.expectedRevision !== base.revision)
            return yield* error("conflict", "graph revision changed")
          if (input.action === "delete" || input.action === "recreate") {
            if (
              !input.expectedRevision ||
              input.confirmation?.action !== input.action ||
              input.confirmation.projectKey !== input.projectKey ||
              input.confirmation.revision !== base.revision
            )
              return yield* error("forbidden", "contextual graph confirmation required")
          }
          const resume = input.resumeOperationID
            ? yield* self.get(input.resumeOperationID)
            : input.action === "update"
              ? operations
                  .toSorted((a, b) => a.createdAt.localeCompare(b.createdAt))
                  .findLast(
                    (op) =>
                      op.action === "update" &&
                      op.resumable &&
                      !op.discarded &&
                      op.base.revision === base.revision &&
                      op.base.generation === base.generation,
                  )
              : undefined
          if (
            resume &&
            (resume.action !== input.action ||
              !resume.resumable ||
              resume.discarded ||
              resume.base.revision !== base.revision ||
              resume.base.generation !== base.generation)
          )
            return yield* error("conflict", "staging cannot resume against the current graph; restart required")
          const now = new Date().toISOString()
          const op: Operation = {
            version: 1,
            id: crypto.randomUUID(),
            projectKey: input.projectKey,
            action: input.action,
            idempotencyKey: input.idempotencyKey,
            requestHash: hash,
            base,
            targetGeneration: input.action === "delete" ? undefined : (resume?.targetGeneration ?? crypto.randomUUID()),
            publicationRevision: crypto.randomUUID(),
            resumeOperationID: resume?.id,
            state: "queued",
            phase: resume?.phase === "publishing" ? "processing" : (resume?.phase ?? "inventory"),
            sources: resume?.sources ?? [],
            processed: resume?.processed ?? 0,
            batches: 0,
            analysisCalls: 0,
            tokens: 0,
            cost: 0,
            unmeteredAnalyses: 0,
            degraded: resume?.degraded ?? false,
            budget,
            // Aggregate budget across the operation, not a per-call ceiling: up to
            // maxBatches * maxSessions analyses, each bounded by the per-call input/output.
            maxInputChars: budget.maxBatches * self.settings.maxSessions * self.settings.maxInput,
            maxOutputTokens: budget.maxBatches * self.settings.maxSessions * self.settings.maxOutput,
            pid: process.pid,
            host: hostname(),
            createdAt: now,
            resumable: false,
            discarded: false,
            cleanupPending: false,
          }
          // Explicit replacement/delete invalidates pending staging, but retains files for recovery/readers.
          for (const old of operations.filter((old) => old.resumable && !old.discarded))
            yield* self.save({ ...old, discarded: true, resumable: false })
          yield* self.save(op)
          return op
        }),
      )
    })
  }
  /** Executes all admitted batches while holding the common project mutation lock. */
  execute(id: string, deps: Dependencies) {
    const self = this
    return self.storage.lock(
      Effect.gen(function* () {
        let op = yield* self.get(id)
        if (op.state === "success" || op.discarded) return op
        if (!active(op)) return op // Replay never authorizes a new budget.
        if (op.pid !== process.pid || op.host !== hostname())
          return yield* error("busy", "operation belongs to another worker")
        const save = () => self.save(op)
        const base = yield* self.storage.manifest()
        if (base.revision !== op.base.revision || base.generation !== op.base.generation) {
          op = {
            ...op,
            state: "failed",
            resumable: false,
            error: "operation graph base changed",
            finishedAt: new Date().toISOString(),
          }
          yield* save()
          return yield* error("conflict", "operation graph base changed")
        }
        const started = Date.now()
        const work = Effect.gen(function* () {
          op = { ...op, state: "running" }
          yield* save()
          if (op.action === "delete") {
            yield* deps.authorize?.("memory_delete") ?? Effect.void
            op = { ...op, phase: "publishing", cleanupPending: true }
            yield* save()
            yield* self.storage.publish({ version: 1, revision: op.publicationRevision })
            const auditFailed = yield* self.storage.audit({
              capability: "experimental.positronic.memory.graph.operate",
              operationID: op.id,
              action: op.action,
              result: "deleted",
            })
            op = {
              ...op,
              auditFailed,
              state: "success",
              phase: "complete",
              result: "deleted",
              finishedAt: new Date().toISOString(),
            }
            yield* save()
            return op
          }
          if (op.phase === "inventory" && !op.sources.length) {
            const candidates = yield* self.storage.read((lease) =>
              lease.store
                .read()
                .pipe(
                  Effect.flatMap((state) =>
                    deps.sources(op.action === "update" ? state.projects[op.projectKey] : undefined),
                  ),
                ),
            )
            if (candidates.length > 10000)
              return yield* error(
                "invalid-input",
                "operation source inventory exceeds 10000; narrow scope before rebuilding",
              )
            if (!candidates.length && op.action !== "create") {
              op = {
                ...op,
                state: "success",
                phase: "complete",
                result: op.action === "update" ? "no-op" : "no-sources",
                finishedAt: new Date().toISOString(),
              }
              yield* save()
              return op
            }
            // No transcripts or secrets are persisted in the operation inventory.
            const distinct = new Map<string, Candidate>()
            for (const candidate of candidates) {
              const previous = distinct.get(candidate.id)
              if (previous && previous.revision !== candidate.revision)
                return yield* error("conflict", "source changed while collecting inventory")
              distinct.set(candidate.id, candidate)
            }
            op = {
              ...op,
              sources: [...distinct.values()].map(({ id, title, revision, updatedAt }) => ({
                id,
                title: title.slice(0, 256),
                revision,
                updatedAt,
              })),
            }
            yield* save()
          }
          if (op.phase === "inventory") {
            // A failed/interrupted clone can leave partial files. A fresh destination keeps retry atomic.
            op = { ...op, targetGeneration: crypto.randomUUID() }
            yield* save()
            if (op.action === "update") {
              const from = self.storage.generationPath(op.base.generation!)
              const to = self.storage.generationPath(op.targetGeneration!)
              yield* self.storage.generation(op.base.generation!, () => Effect.void)
              yield* self.storage.guard(to)
              yield* Effect.tryPromise({
                try: () => cp(from, to, { recursive: true, errorOnExist: true, force: false }),
                catch: () => error("io", "cannot stage graph update"),
              })
            }
            // Empty creation still needs a real adapter artifact before the common publication path.
            if (!op.sources.length) yield* self.storage.initializeGeneration(op.targetGeneration!)
            op = { ...op, phase: "processing" }
            yield* save()
          }
          const generation = op.targetGeneration!
          // Revalidate the entire pinned inventory on resume, including previously processed sources.
          for (const source of op.sources) {
            const candidate = yield* deps.load(source)
            if (!candidate || candidate.revision !== source.revision || !(yield* deps.current(candidate))) {
              op = {
                ...op,
                state: "partial",
                resumable: false,
                error: "source changed, disappeared or became active; restart required",
                finishedAt: new Date().toISOString(),
              }
              yield* save()
              return op
            }
          }
          while (op.processed < op.sources.length) {
            if (
              op.batches >= op.budget.maxBatches ||
              op.analysisCalls >= op.budget.maxAnalysisCalls ||
              Date.now() - started >= op.budget.maxDurationMs
            )
              break
            const count = Math.min(self.settings.maxSessions, op.budget.maxAnalysisCalls - op.analysisCalls)
            const sources = op.sources.slice(op.processed, op.processed + count)
            const candidates = yield* Effect.forEach(sources, (source) => deps.load(source))
            if (candidates.some((candidate, index) => !candidate || candidate.revision !== sources[index].revision)) {
              op = { ...op, error: "source changed; restart required", resumable: false, state: "partial" }
              yield* save()
              return op
            }
            const batch = candidates.filter((candidate): candidate is Candidate => !!candidate)
            const completed = yield* self.storage.generation(generation, (lease) =>
              Effect.gen(function* () {
                const batchKey = `${op.id}:${op.processed}`
                const run = yield* lease.store.submit(op.projectKey, self.storage.owner.projectRoot, false, batchKey)
                const result = yield* DreamPipeline.execute(run, {
                  store: lease.store,
                  memory: {
                    query: (query) => lease.memory.query(query),
                    retrieve: (query) => lease.memory.retrieve(query),
                    get: (ref) => lease.memory.get(ref),
                    traverse: (ref, options) => lease.memory.traverse(ref, options),
                    close: () => Effect.void,
                    upsert: (node, options) =>
                      (deps.authorize?.("memory_upsert") ?? Effect.void).pipe(
                        Effect.andThen(lease.memory.upsert(node, options)),
                        Effect.tap(() =>
                          self.storage
                            .audit({
                              capability: "experimental.positronic.memory.upsert",
                              ref: MemoryGraph.ref(node),
                              invoker: "runtime",
                              runID: run.id,
                              result: "committed",
                            })
                            .pipe(
                              Effect.tap((failed) => {
                                op = { ...op, auditFailed: op.auditFailed || failed }
                                return save()
                              }),
                            ),
                        ),
                      ),
                    delete: (ref, revision) =>
                      (deps.authorize?.("memory_delete") ?? Effect.void).pipe(
                        Effect.andThen(lease.memory.delete(ref, revision)),
                      ),
                  },
                  settings: {
                    ...self.settings,
                    maxDuration: Math.min(
                      self.settings.maxDuration,
                      Math.max(1, op.budget.maxDurationMs - (Date.now() - started)),
                    ),
                  },
                  candidates: () => Effect.succeed(batch),
                  current: deps.current,
                  analyze: (candidate) => {
                    // Reserve each call durably before entering the LLM boundary, including interrupted calls.
                    if (op.analysisCalls >= op.budget.maxAnalysisCalls)
                      return Effect.die("operation analysis budget exhausted")
                    op = { ...op, analysisCalls: op.analysisCalls + 1, unmeteredAnalyses: op.unmeteredAnalyses + 1 }
                    return save().pipe(
                      Effect.orDie,
                      Effect.andThen(deps.analyze(candidate)),
                      Effect.tap((analysis) => {
                        op = {
                          ...op,
                          tokens: op.tokens + (analysis.tokens ?? 0),
                          cost: op.cost + (analysis.cost ?? 0),
                          unmeteredAnalyses:
                            op.unmeteredAnalyses - Number(analysis.tokens !== undefined && analysis.cost !== undefined),
                          degraded: op.degraded || !!analysis.fallback,
                        }
                        return save().pipe(Effect.orDie)
                      }),
                    )
                  },
                  propose: deps.propose,
                })
                const state = yield* lease.store.read()
                const complete = batch.every(
                  (candidate) => state.projects[op.projectKey]?.checkpoints[candidate.id] === candidate.revision,
                )
                return { complete, result }
              }),
            )
            op = { ...op, batches: op.batches + 1, degraded: op.degraded || completed.result.degraded }
            if (!completed.complete || completed.result.state !== "success") {
              op = {
                ...op,
                state: "partial",
                resumable: true,
                error: completed.result.error ?? "batch incomplete",
                finishedAt: new Date().toISOString(),
              }
              yield* save()
              return op
            }
            op = { ...op, processed: op.processed + batch.length }
            yield* save()
          }
          if (op.processed < op.sources.length) {
            op = {
              ...op,
              state: "partial",
              resumable: true,
              error: "operation budget exhausted; new explicit authorization required",
              finishedAt: new Date().toISOString(),
            }
            yield* save()
            return op
          }
          for (const source of op.sources) {
            const candidate = yield* deps.load(source)
            if (!candidate || candidate.revision !== source.revision || !(yield* deps.current(candidate))) {
              op = {
                ...op,
                state: "partial",
                resumable: false,
                error: "source changed before publication; restart required",
                finishedAt: new Date().toISOString(),
              }
              yield* save()
              return op
            }
          }
          const current = yield* self.storage.manifest()
          if (current.revision !== op.base.revision || current.generation !== op.base.generation)
            return yield* error("conflict", "graph changed during staging")
          // Every adapter lease has been closed before the single publication pointer is changed.
          yield* self.storage.seal(generation)
          op = { ...op, phase: "publishing", cleanupPending: !!op.base.generation }
          yield* save()
          yield* self.storage.publish({ version: 1, generation, revision: op.publicationRevision })
          const auditFailed =
            (yield* self.storage.audit({
              capability: "experimental.positronic.memory.graph.operate",
              operationID: op.id,
              action: op.action,
              result: "published",
            })) || op.auditFailed
          op = {
            ...op,
            auditFailed,
            state: "success",
            phase: "complete",
            result: "published",
            finishedAt: new Date().toISOString(),
          }
          yield* save()
          return op
        }).pipe(
          Effect.timeout(op.budget.maxDurationMs),
          Effect.mapError((cause) =>
            cause instanceof MemoryGraph.MemoryGraphError ? cause : error("io", "operation deadline exceeded"),
          ),
          Effect.catchCause((cause) =>
            Effect.gen(function* () {
              // Terminal states must not regress on a late failure (e.g. cleanup failure after
              // publication). Only mark partial when the operation is still active.
              if (op.state === "success" || op.state === "failed") {
                return yield* Effect.failCause(cause)
              }
              op = {
                ...op,
                state: "partial",
                resumable: true,
                error: "operation failed; staging retained",
                finishedAt: new Date().toISOString(),
              }
              yield* save()
              return yield* Effect.failCause(cause)
            }),
          ),
          Effect.onInterrupt(() => {
            // Success is terminal and must not regress into a cancelled state under interrupt.
            if (op.state === "success" || op.state === "failed") return Effect.void
            op = {
              ...op,
              state: "cancelled",
              resumable: true,
              error: "worker interrupted; staging retained",
              finishedAt: new Date().toISOString(),
            }
            return save().pipe(Effect.orDie)
          }),
        )
        return yield* work
      }),
    )
  }
}
export * as MemoryGraphOperations from "./graph-operations"

function operationPath(storage: ProjectStorage, id: string) {
  if (!/^[a-f0-9-]{36}$/.test(id)) throw error("invalid-input", "invalid operation ID")
  return storage.path("operations", `${id}.json`)
}
export function readOperation(storage: ProjectStorage, id: string) {
  return Effect.gen(function* () {
    const path = yield* Effect.try({ try: () => operationPath(storage, id), catch: MemoryGraph.failure })
    yield* storage.guard(path)
    if (!(yield* Effect.promise(() => Bun.file(path).exists())))
      return yield* error("not-found", "operation not found in this project")
    const op = yield* storage.readJSON(path, Operation)
    if (
      op.processed > op.sources.length ||
      (op.action !== "delete" && !op.targetGeneration) ||
      new Set(op.sources.map((source) => source.id)).size !== op.sources.length
    )
      return yield* error("io", "corrupt operation progress; original files preserved")
    if (op.id !== id || op.projectKey !== storage.owner.projectKey)
      return yield* error("not-found", "operation is unavailable in this project")
    return op
  })
}
export function listOperations(storage: ProjectStorage) {
  return storage.guard(storage.path("operations")).pipe(
    Effect.andThen(
      Effect.tryPromise({
        try: () =>
          readdir(storage.path("operations")).catch((cause: NodeJS.ErrnoException) => {
            if (cause.code === "ENOENT") return []
            throw cause
          }),
        catch: () => error("io", "operation inventory unavailable"),
      }),
    ),
    Effect.flatMap((files) =>
      Effect.forEach(
        files.filter((name) => /^[a-f0-9-]{36}\.json$/.test(name)),
        (name) => readOperation(storage, name.slice(0, -5)),
      ),
    ),
    Effect.map((ops) => ops.toSorted((a, b) => a.createdAt.localeCompare(b.createdAt))),
  )
}

function requestHash(input: Request, budget: Budget) {
  return MemoryGraph.fingerprint({
    action: input.action,
    projectKey: input.projectKey,
    idempotencyKey: input.idempotencyKey,
    expectedRevision: input.expectedRevision,
    confirmation: input.confirmation
      ? {
          action: input.confirmation.action,
          projectKey: input.confirmation.projectKey,
          revision: input.confirmation.revision,
        }
      : undefined,
    resumeOperationID: input.resumeOperationID,
    budget: {
      maxBatches: budget.maxBatches,
      maxAnalysisCalls: budget.maxAnalysisCalls,
      maxDurationMs: budget.maxDurationMs,
    },
  })
}
