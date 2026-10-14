import { Cause, Effect, Schema } from "effect"
import { DreamSnapshot, Journal, Note } from "@positronic/journal"
import { TaskStore, TaskError, type Task, type Job } from "@/heartbeat/task-store"
import { GlobalGraphOperations, JOURNAL_TASK, type Completion } from "@/positronic/memory/global-graph-operations"

export const Config = Schema.Struct({
  version: Schema.Literal(1),
  sessionIDs: Schema.Array(Note.ID).check(Schema.isMinLength(1), Schema.isMaxLength(128)),
  everyMs: Schema.Int.check(Schema.isBetween({ minimum: 60_000, maximum: 30 * 86400_000 })),
  batchSize: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 })),
  maxDurationMs: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 60_000 })),
  workerVersion: Schema.Int.check(Schema.isGreaterThan(0)),
  workerSkill: Schema.Literal("journaling-dream-worker"),
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export type Config = Schema.Schema.Type<typeof Config>
export const defaults = {
  version: 1,
  everyMs: 30 * 60_000,
  batchSize: 20,
  maxDurationMs: 30_000,
  workerVersion: 1,
  workerSkill: "journaling-dream-worker",
} as const
export interface Work {
  readonly task: Task & { token: string }
  readonly job: Job
  readonly completion: Completion
  readonly source: Completion["operation"]["sources"][number]
  readonly executionSessionID: string
}
interface Dependencies {
  readonly tasks: TaskStore
  readonly operations: GlobalGraphOperations
  readonly journal: Pick<Journal.Interface, "request" | "operation" | "noteAppend">
  readonly authorize: (work: Work) => Effect.Effect<{ target: Note.Target; principal: Note.Principal }, Note.Error>
  readonly now?: () => number
  readonly fault?: (point: "prepared" | "appended" | "checkpoint" | "ack") => void
}
function projection(completion: Completion, source: Work["source"]): DreamSnapshot.Projection {
  const op = completion.operation
  if (op.action === "delete" || !["success", "partial", "failed"].includes(op.state) || !op.finishedAt)
    throw Note.fail("invalid-input", "dream-conclusion")
  const diagnostic = [
    "interrupted",
    "budget-exhausted",
    "source-changed",
    "revision-changed",
    "permission-insufficient",
    "invalid-contract",
  ].includes(op.errorCode ?? "")
    ? (op.errorCode as DreamSnapshot.Projection["diagnostic"])
    : op.errorCode
      ? ("unavailable" as const)
      : undefined
  return {
    completionID: completion.id,
    operationID: op.id,
    attempt: completion.attempt,
    sourceSessionID: source.id,
    projectKey: source.projectKey,
    action: op.action,
    state: op.state as DreamSnapshot.Projection["state"],
    phase: op.phase,
    createdAt: op.createdAt,
    finishedAt: op.finishedAt,
    processed:
      (() => {
        const idx = op.sources.findIndex((item) => item.id === source.id)
        return idx >= 0 && idx < op.processed ? 1 : 0
      })(),
    ...(op.sources.length === 1 ? { batches: op.batches, analysisCalls: op.analysisCalls } : {}),
    result: op.result === "deleted" ? undefined : op.result,
    resumable: op.resumable,
    diagnostic,
  }
}

export function make(deps: Dependencies) {
  const now = deps.now ?? Date.now
  const dispatch = Effect.fn("JournalizeDream.dispatch")(function* (executionSessionID: string) {
    const task = yield* deps.tasks.claimTask(JOURNAL_TASK)
    if (!task) return { state: "skipped" as const, committed: 0, skipped: 0, suspended: 0 }
    const config = yield* Schema.decodeUnknownEffect(Schema.UnknownFromJsonString.pipe(Schema.decodeTo(Config)))(
      task.config,
    ).pipe(
      Effect.mapError(() => new TaskError({ reason: "io", message: "journal task configuration is corrupt" })),
      Effect.catch((cause) =>
        deps.tasks
          .releaseTask(JOURNAL_TASK, task.token, now() + 60_000, task.revision)
          .pipe(Effect.andThen(Effect.fail(cause))),
      ),
    )
    const work = Effect.gen(function* () {
      const started = now()
      let used = 0
      let committed = 0
      let skipped = 0
      let suspended = 0
      const completions = yield* deps.operations.completions({ limit: config.batchSize, due: true })
      for (const completion of completions) {
        const op = completion.operation
        const excluded =
          op.action === "delete" ? "administrative-delete" : !op.sources.length ? "no-verified-source" : undefined
        const sources = excluded ? [{ id: "none", revision: "", title: "" }] : op.sources
        const existing = new Map(
          (yield* deps.tasks.jobs(JOURNAL_TASK, completion.id)).map((job) => [job.destination, job]),
        )
        const priority = (source: typeof sources[number]) => {
          const state = existing.get(excluded ? "none" : DreamSnapshot.destination(source.projectKey,source.id))?.state
          return !state || state === "pending" ? 0 : state === "claimed" ? 1 : state === "suspended" ? 2 : 3
        }
        for (const source of sources.toSorted((a,b) => priority(a)-priority(b))) {
          const destination = excluded ? "none" : DreamSnapshot.destination(source.projectKey, source.id)
          if (["committed", "skipped"].includes(existing.get(destination)?.state ?? "")) continue
          if (used >= config.batchSize || now() - started >= config.maxDurationMs) break
          const job = yield* deps.tasks.claimJob(task, {
            sourceID: completion.id,
            sourceKey: source.id,
            destination,
            principalID: excluded
              ? "process:positronic-dream-journal"
              : `process:positronic-dream-journal:${source.id}`,
          })
          if (!job || job.state !== "claimed") continue
          used++
          if (excluded) {
            yield* deps.tasks.complete(task, job, "skipped", excluded)
            skipped++
            continue
          }
          const processJob = Effect.gen(function* () {
            if (!config.sessionIDs.includes(source.id)) return yield* Note.fail("forbidden", "source-not-delegated")
            const authority = yield* deps.authorize({ task, job, completion, source, executionSessionID })
            const requestID =
              job.request_id ?? (yield* deps.journal.request(authority.target, authority.principal)).requestId
            // Look up the durable canonical commit before formatting or attempting another append.
            const prior = yield* deps.journal
              .operation(authority.target, { requestId: requestID }, authority.principal)
              .pipe(
                Effect.catch((cause) =>
                  cause.reason === "not-found" ? Effect.succeed(undefined) : Effect.fail(cause),
                ),
              )
            if (prior?.committed) {
              yield* deps.tasks.complete(task, job, "committed", "recovered-commit", prior.noteId)
              return
            }
            if (prior && !prior.committed && prior.state !== "interrupted") return yield* Note.fail("conflict", "journal-operation-interrupted")
            const draft = job.draft
              ? yield* Schema.decodeUnknownEffect(Schema.UnknownFromJsonString.pipe(Schema.decodeTo(Note.Content)))(
                  job.draft,
                )
              : yield* Effect.try({
                  try: () => DreamSnapshot.toDreamSnapshotNote(projection(completion, source)),
                  catch: () => Note.fail("invalid-input", "dream-conclusion"),
                })
            yield* deps.tasks.prepare(task, job, requestID, JSON.stringify(draft))
            yield* Effect.sync(() => deps.fault?.("prepared"))
            const result = yield* deps.journal.noteAppend(
              authority.target,
              { requestId: requestID, ifAbsent: true, input: draft },
              authority.principal,
            )
            if (!result.committed) return yield* Note.fail("io", "journal-not-committed")
            yield* Effect.sync(() => deps.fault?.("appended"))
            yield* deps.tasks.complete(task, job, "committed", "canonical-commit", result.noteId)
            yield* Effect.sync(() => deps.fault?.("checkpoint"))
          }).pipe(
            Effect.catchCause((cause) => {
              const failure = cause.reasons
                .filter(Cause.isFailReason)
                .map((reason) => reason.error)
                .find((error) => error instanceof Note.Error)
              const reason = [
                "source-not-delegated",
                "source-session-unavailable",
                "source-origin-changed",
                "task-policy-denied",
                "task-claim-changed",
                "authorization-changed",
                "journal-operation-interrupted",
                "dream-conclusion",
              ].includes(failure?.code ?? "")
                ? (failure?.code ?? "authorization-or-publication-unavailable")
                : "authorization-or-publication-unavailable"
              return deps.tasks.complete(task, job, "suspended", reason).pipe(Effect.ignore, Effect.as(false))
            }),
            Effect.map((result) => result !== false),
          )
          if (yield* processJob) committed++
          else suspended++
        }
        const jobs = yield* deps.tasks.jobs(JOURNAL_TASK, completion.id)
        if (jobs.length === sources.length && jobs.every((job) => ["committed", "skipped"].includes(job.state))) {
          yield* deps.operations.acknowledgeCompletion(completion.id, sources.length)
          yield* Effect.sync(() => deps.fault?.("ack"))
        } else
          yield* deps.tasks.defer(
            JOURNAL_TASK,
            completion.id,
            now() + (jobs.some((job) => job.state === "suspended") ? 60_000 : 0),
          )
        if (used >= config.batchSize || now() - started >= config.maxDurationMs) break
      }
      return {
        state: suspended ? ("failed" as const) : used ? ("succeeded" as const) : ("skipped" as const),
        committed,
        skipped,
        suspended,
      }
    })
    return yield* work.pipe(
      Effect.ensuring(
        deps.tasks.releaseTask(JOURNAL_TASK, task.token, now() + config.everyMs, task.revision).pipe(Effect.orDie),
      ),
    )
  })
  return { dispatch }
}
export * as DreamJournalDispatcher from "./dream-dispatcher"
