import { Context, Effect, Layer, Schema } from "effect"
import { realpath } from "node:fs/promises"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { makeGlobalNode } from "@positronic/runtime/app-node"
import { SessionStore } from "@positronic/opencode-core/session/store"
import { SessionSchema } from "@positronic/opencode-core/session/schema"
import { DreamSnapshot, Journal, Note, Okf } from "@positronic/journal"
import { Paths, Projects } from "@positronic/projects"
import { Policy } from "@positronic/policy-hierarchy"
import { withLock } from "@positronic/memory-graphify/lock"
import { MemoryGraph } from "@positronic/memory-graphify"
import { TaskStore, TaskError, type Task, type Diagnostic } from "@/heartbeat/task-store"
import { Session } from "@/session/session"
import { SessionID } from "@/session/schema"
import { MemoryRuntime } from "@/positronic/memory/runtime"
import { GlobalGraphOperations, JOURNAL_TASK, completionID } from "@/positronic/memory/global-graph-operations"
import { DreamJournalDispatcher, type Work } from "./dream-dispatcher"

export interface Configure {
  readonly expectedRevision: number
  readonly enabled: boolean
  readonly config: DreamJournalDispatcher.Config
  readonly backfill: "none" | "available"
  readonly acknowledgement?: string
}
export interface Interface {
  /**
   * Processes bounded completed Dream attempts inside the existing internal Heartbeat session; owns no Heartbeat control tool.
   * @capability experimental.positronic.heartbeat.journalizeDream.dispatch
   * @invoker runtime
   * @input server-owned internal executionSessionID
   * @output task result { state: succeeded|failed|skipped, committed, skipped, suspended }
   * @example yield* journal.dispatch(internalHeartbeatSessionID)
   * @adr 0025
   */
  readonly dispatch: (
    executionSessionID: string,
  ) => Effect.Effect<
    { state: "succeeded" | "failed" | "skipped"; committed: number; skipped: number; suspended: number },
    Note.Error | TaskError | MemoryGraph.MemoryGraphError
  >
  /**
   * Configures an explicit session-scoped delegation and atomic backfill without replacing the global Heartbeat definition or enabling Dream. Local operator CLI only; no agent tool or HTTP payload conveys a delegation.
   * @capability experimental.positronic.heartbeat.journalizeDream.configure
   * @invoker operator
   * @input Configure { expectedRevision, enabled, config: { sessionIDs, everyMs, batchSize, maxDurationMs, workerVersion, workerSkill }, backfill: none|available, acknowledgement? }
   * @output durable task configuration with activation frontier
   * @example yield* journal.configure({ expectedRevision: 0, enabled: true, config, backfill: "none", acknowledgement: "JOURNALIZE DREAM" })
   * @adr 0025
   */
  readonly configure: (input: Configure) => Effect.Effect<Task, Note.Error | TaskError | MemoryGraph.MemoryGraphError>
  /**
   * Reads task configuration and bounded aggregate backlog/job status without source payloads.
   * @capability experimental.positronic.heartbeat.journalizeDream.status
   * @invoker operator
   * @input none
   * @output task | null, backlog counts/bytes, job counts, up to 50 suspended destination diagnostics without content
   * @example yield* journal.status()
   * @adr 0025
   */
  readonly status: () => Effect.Effect<
    {
      task: {
        id: string
        revision: number
        enabled: boolean
        config: DreamJournalDispatcher.Config
        activatedAt: number
        activationSequence: number
        nextDueAt: number
      } | null
      backlog: readonly { state: string; count: number; bytes: number }[]
      jobs: readonly { state: string; count: number }[]
      diagnostics: readonly Diagnostic[]
    },
    Note.Error | TaskError
  >
}
export class Service extends Context.Service<Service, Interface>()("@positronic/DreamJournal") {}

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const journal = yield* Journal.Service
    const projects = yield* Projects.Service
    const sessions = yield* Session.Service
    const modern = yield* SessionStore.Service
    const policy = yield* Policy.Service
    const fs = yield* FSUtil.Service
    const memory = yield* MemoryRuntime.Storage
    const home = Paths.resolvePositronicPaths().home
    const tasks = new TaskStore(home)
    const verify = Effect.fn("DreamJournal.authorize")(
      function* (work: Work) {
        if (!(yield* tasks.valid(work.task, work.job))) return yield* Note.fail("forbidden", "task-claim-changed")
        const config = yield* Schema.decodeUnknownEffect(DreamJournalDispatcher.Config)(JSON.parse(work.task.config)).pipe(
          Effect.mapError(() => Note.fail("invalid-input", "task-configuration")),
        )
        if (!config.sessionIDs.includes(work.source.id)) return yield* Note.fail("forbidden", "source-not-delegated")
        const heartbeat = yield* sessions
          .get(SessionID.make(work.executionSessionID))
          .pipe(
            Effect.mapError(
              (cause) => Note.fail("forbidden", `heartbeat-session-unavailable:${cause._tag ?? "unknown"}`),
            ),
          )
        if (
          heartbeat.time.archived ||
          heartbeat.directory !== home ||
          heartbeat.metadata?.positronicHeartbeat !== "global" ||
          heartbeat.metadata?.positronicHeartbeatHome !== home
        )
          return yield* Note.fail("forbidden", "heartbeat-session-required")
        const legacy = yield* sessions.get(SessionID.make(work.source.id)).pipe(Effect.option)
        const current =
          legacy._tag === "Some"
            ? { directory: legacy.value.directory, archived: legacy.value.time.archived }
            : yield* modern.get(SessionSchema.ID.make(work.source.id)).pipe(
                Effect.map((value) =>
                  value ? { directory: value.location.directory, archived: value.time.archived } : undefined,
                ),
                Effect.catch(() => Effect.succeed(undefined)),
              )
        if (!current || current.archived) return yield* Note.fail("forbidden", "source-session-unavailable")
        const directory = yield* Effect.tryPromise({
          try: () => realpath(current.directory),
          catch: () => Note.fail("forbidden", "source-origin-unavailable"),
        })
        yield* projects.restore().pipe(Effect.mapError(() => Note.fail("io", "registry-unavailable")))
        const owners = yield* projects.owners().pipe(Effect.mapError(() => Note.fail("io", "registry-unavailable")))
        const owner = owners
          .filter((item) => directory === item.projectRoot || directory.startsWith(item.projectRoot + "/"))
          .toSorted((a, b) => b.projectRoot.length - a.projectRoot.length)[0]
        if (owner?.projectKey !== work.source.projectKey || (!owner && directory !== home))
          return yield* Note.fail("forbidden", "source-origin-changed")
        const target: Note.Target = owner
          ? {
              key: owner.projectKey,
              projectKey: owner.projectKey,
              projectRoot: owner.projectRoot,
              displayName: owner.projectKey,
            }
          : { key: "global", displayName: "Global" }
        for (const permission of [
          "memory_retrieve",
          "memory_provenance",
          "journal_read",
          "journal_provenance",
          "journal_append",
        ]) {
          const decision = yield* policy
            .authorize({
              permission,
              pattern: owner ? `project:${owner.projectKey}` : "global",
              projectPath: owner?.projectRoot,
              sessionID: work.executionSessionID,
            })
            .pipe(Effect.mapError(() => Note.fail("io", "policy-unavailable")))
          if (decision.action !== "allow") return yield* Note.fail("forbidden", "task-policy-denied")
        }
        return target
      },
      Effect.provideService(FSUtil.Service, fs),
    )
    const authorize = (work: Work) =>
      verify(work).pipe(
        Effect.map((target) => ({
          target,
          principal: {
            id: work.job.principal_id,
            invoker: "runtime" as const,
            sessionID: work.source.id,
            read: true,
            provenance: true,
            append: true,
            update: false,
            archive: false,
            authorizationRevision: Journal.fingerprint(
              JSON.stringify([work.task.revision, target.key, work.executionSessionID, work.source.id]),
            ),
            delegation: {
              task: JOURNAL_TASK,
              key: DreamSnapshot.requestKey(work.completion.id, work.job.destination),
              completionID: work.completion.id,
              executionSessionID: work.executionSessionID,
            },
            revalidate: () =>
              Effect.runPromise(
                verify(work).pipe(
                  Effect.map((current) => JSON.stringify(current) === JSON.stringify(target)),
                  Effect.catch(() => Effect.succeed(false)),
                ),
              ),
          } satisfies Note.Principal,
        })),
      )
    const dispatch = Effect.fn("DreamJournal.dispatch")(function* (executionSessionID: string) {
      const task = yield* tasks.get(JOURNAL_TASK)
      if (!task?.enabled) return { state: "skipped" as const, committed: 0, skipped: 0, suspended: 0 }
      const storage = yield* memory.global()
      const operations = new GlobalGraphOperations(storage, tasks)
      return yield* DreamJournalDispatcher.make({ tasks, operations, journal, authorize }).dispatch(executionSessionID)
    })
    const configure = Effect.fn("DreamJournal.configure")(function* (input: Configure) {
      if (input.enabled && process.env.POSITRONIC_JOURNAL_OKF !== "1")
        return yield* Note.fail("disabled", "journal-disabled")
      if (input.enabled && input.acknowledgement !== "JOURNALIZE DREAM")
        return yield* Note.fail("forbidden", "task-acknowledgement-required")
      const config = yield* Schema.decodeUnknownEffect(DreamJournalDispatcher.Config)(input.config).pipe(
        Effect.mapError(() => Note.fail("invalid-input", "task-configuration")),
      )
      const storage = yield* memory.global()
      const operations = new GlobalGraphOperations(storage, tasks)
      return yield* storage.guard(storage.path(".operations.lock")).pipe(
        Effect.andThen(
          withLock(
            storage.root,
            ".operations.lock",
            Effect.gen(function* () {
              const available =
                input.backfill === "available"
                  ? (yield* operations.list()).filter(
                      (op) =>
                        ["success", "partial", "failed"].includes(op.state) &&
                        op.finishedAt &&
                        Okf.validDate(op.finishedAt),
                    )
                  : []
              return yield* tasks.configure(
                JOURNAL_TASK,
                { expectedRevision: input.expectedRevision, enabled: input.enabled, config: JSON.stringify(config) },
                available.map((op) => {
                  const id = op.completionID ?? completionID(op.id, op.attempt ?? 1)
                  return {
                    id,
                    operationID: op.id,
                    attempt: op.attempt ?? 1,
                    payload: JSON.stringify({ ...op, completionID: id }),
                  }
                }),
              )
            }),
            2,
          ),
        ),
      )
    })
    const status = Effect.fn("DreamJournal.status")(function* () {
      const value = yield* tasks.status(JOURNAL_TASK)
      const decoded = value.task
        ? yield* Schema.decodeUnknownEffect(DreamJournalDispatcher.Config)(JSON.parse(value.task.config)).pipe(
            Effect.mapError(() => Note.fail("invalid-input", "task-configuration")),
          )
        : null
      return {
        task: value.task
          ? {
              id: value.task.id,
              revision: value.task.revision,
              enabled: !!value.task.enabled,
              config: decoded!,
              activatedAt: value.task.activated_at,
              activationSequence: value.task.activation_sequence,
              nextDueAt: value.task.next_due_at,
            }
          : null,
        backlog: value.backlog,
        jobs: value.jobs,
        diagnostics: value.diagnostics,
      }
    })
    return { dispatch, configure, status }
  }),
)
export const node = makeGlobalNode({
  service: Service,
  layer,
  deps: [Journal.node, Projects.node, Session.node, SessionStore.node, Policy.node, FSUtil.node, MemoryRuntime.node],
})
export * as DreamJournal from "./dream-journal"
