import { Context, Effect, Layer } from "effect"
import { realpath } from "node:fs/promises"
import { makeGlobalNode } from "@positronic/runtime/app-node"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { SessionStore } from "@positronic/opencode-core/session/store"
import { SessionSchema } from "@positronic/opencode-core/session/schema"
import { Journal, JournalDisk, Note } from "@positronic/journal"
import { Heartbeat } from "@positronic/heartbeat"
import { Paths, Projects } from "@positronic/projects"
import { Policy } from "@positronic/policy-hierarchy"
import { Session } from "@/session/session"
import { SessionID } from "@/session/schema"
import { TaskStore } from "@/heartbeat/task-store"
import { MemoryAccess } from "@/positronic/memory/access"
import { JournalAccess, type Actor } from "./access"
import { MaintenanceDispatcher, type Work, type Candidate, type TaskID } from "./maintenance-dispatcher"

export interface Configure {
  task: TaskID
  expectedRevision: number
  enabled: boolean
  config: MaintenanceDispatcher.Config
  acknowledgement?: string
}

const make = Effect.gen(function* () {
  const access = yield* JournalAccess.Service
  const journal = yield* Journal.Service
  const memory = yield* MemoryAccess.Service
  const sessions = yield* Session.Service
  const modern = yield* SessionStore.Service
  const projects = yield* Projects.Service
  const fs = yield* FSUtil.Service
  const policy = yield* Policy.Service
  const heartbeat = yield* Heartbeat.Service
  const home = Paths.resolvePositronicPaths().home
  const tasks = new TaskStore(home)
  const locate = Effect.fn("JournalMaintenance.locate")(function* (id: string) {
    const old = yield* sessions.get(SessionID.make(id)).pipe(Effect.option)
    if (old._tag === "Some") {
      if (old.value.time.archived) return yield* Note.fail("forbidden", "maintenance-source-archived")
      return old.value.directory
    }
    const current = yield* modern.get(SessionSchema.ID.make(id)).pipe(Effect.mapError(() => Note.fail("forbidden", "maintenance-source-unavailable")))
    if (!current || current.time.archived) return yield* Note.fail("forbidden", "maintenance-source-unavailable")
    return current.location.directory
  })
  const target = Effect.fn("JournalMaintenance.target")(function* (sourceSessionID: string) {
    const path = yield* locate(sourceSessionID)
    const directory = yield* Effect.tryPromise({ try: () => realpath(path), catch: () => Note.fail("forbidden", "maintenance-source-unavailable") })
    const owners = yield* projects.owners().pipe(Effect.provideService(FSUtil.Service, fs), Effect.mapError(() => Note.fail("io", "registry-unavailable")))
    const owner = owners.filter((p) => directory === p.projectRoot || directory.startsWith(p.projectRoot + "/"))
      .toSorted((a, b) => b.projectRoot.length - a.projectRoot.length)[0]
    if (!owner && directory !== home) return yield* Note.fail("forbidden", "maintenance-origin-unavailable")
    return owner?.projectKey ?? "global"
  })
  const authorize = Effect.fn("JournalMaintenance.authorize")(function* (work: Work) {
    const key = yield* target(work.sourceSessionID)
    const valid = () => Effect.runPromise(Effect.gen(function* () {
      if (!(yield* tasks.validTask(work.task))) return false
      const hb = yield* sessions.get(SessionID.make(work.executionSessionID)).pipe(Effect.option)
      return hb._tag === "Some" && !hb.value.time.archived && hb.value.directory === home &&
        hb.value.metadata?.positronicHeartbeat === "global" && hb.value.metadata?.positronicHeartbeatHome === home &&
        (yield* target(work.sourceSessionID)) === key
    }).pipe(Effect.catch(() => Effect.succeed(false))))
    if (!(yield* Effect.promise(valid))) return yield* Note.fail("forbidden", "maintenance-claim-changed")
    const actor = (candidate?: Candidate): Actor => ({
      invoker: "runtime", sessionID: work.sourceSessionID,
      revalidateDelegation: valid,
      delegation: {
        task: "memory-maintenance",
        key: Journal.fingerprint(JSON.stringify([work.task.id, work.task.revision, work.task.next_due_at, work.sourceSessionID, candidate?.noteId, candidate?.revision, candidate?.action])),
        action: candidate?.action === "cool" ? "cool" : candidate?.action === "archive" ? "archive" : "inspect",
        ...(candidate ? { noteId: candidate.noteId, revision: candidate.revision } : {}),
      },
    })
    const inspect = actor()
    yield* access.resolveContext(key, inspect, "read")
    const connections = (id: string) => access.resolveContext(key, inspect, "read").pipe(
      Effect.flatMap((ctx) => journal.noteIdentity(ctx.target, id, ctx.principal)),
      Effect.flatMap((source) => memory.journalConnections(source, { invoker: "runtime", sessionID: work.sourceSessionID })),
      Effect.mapError(() => Note.fail("io", "maintenance-graph-unknown")),
    )
    return {
      list: (filter: Note.Filter) => access.noteList(key, filter, inspect),
      read: (id: string) => access.noteRead(key, id, inspect),
      connections,
      apply: (candidate: Candidate) => Effect.gen(function* () {
        if (!work.config.delegation.includes(candidate.action) || candidate.action === "compact")
          return yield* Note.fail("forbidden", "maintenance-action-not-delegated")
        const actionActor = actor(candidate)
        const request = yield* access.request(key, actionActor)
        const prior = yield* access.operation(key, { requestId: request.requestId }, actionActor).pipe(
          Effect.catch((cause) => cause.reason === "not-found" ? Effect.succeed(undefined) : Effect.fail(cause)),
        )
        if (prior?.committed) return prior
        const current = yield* access.noteRead(key, candidate.noteId, inspect)
        if (current.summary.documentRevision !== candidate.revision || current.summary.protected || current.summary.archived || current.summary.pendingReview)
          return yield* Note.fail("conflict", "maintenance-plan-changed")
        if ((yield* connections(candidate.noteId)) !== 0) return yield* Note.fail("conflict", "maintenance-graph-unknown")
        return yield* (candidate.action === "cool"
          ? access.setLifecycle(key, candidate.noteId, { requestId: request.requestId, expectedRevision: candidate.revision, lifecycle: "cold", reason: candidate.reason }, actionActor)
          : access.noteDelete(key, candidate.noteId, { requestId: request.requestId, expectedRevision: candidate.revision, reason: candidate.reason }, actionActor))
      }),
      reconcile: () => access.noteList(key, { limit: 1 }, inspect).pipe(Effect.asVoid),
    }
  })
  const worker = MaintenanceDispatcher.make({ tasks, authorize })
  const configure = Effect.fn("JournalMaintenance.configure")(function* (input: Configure) {
    const config = yield* Effect.try({ try: () => MaintenanceDispatcher.decode(input.config), catch: () => Note.fail("invalid-input", "maintenance-configuration") })
    if (input.enabled) {
      if (process.env.POSITRONIC_JOURNAL_OKF !== "1") return yield* Note.fail("disabled", "journal-disabled")
      if (input.acknowledgement !== "MEMORY MAINTENANCE") return yield* Note.fail("forbidden", "maintenance-consent-required")
      if (!(yield* heartbeat.get())) return yield* Note.fail("conflict", "configure-heartbeat-first")
      for (const session of config.sessionIDs) yield* target(session)
    }
    if (input.task === "memory-maintenance" && config.delegation.includes("compact"))
      return yield* Note.fail("invalid-input", "compact-delegation-requires-weekly-task")
    if (input.task === "memory-compaction" && config.delegation.some((action) => action !== "compact"))
      return yield* Note.fail("invalid-input", "weekly-task-is-agent-compaction-only")
    return yield* tasks.configure(input.task, { expectedRevision: input.expectedRevision, enabled: input.enabled, config: JSON.stringify(config) })
  })
  const status = Effect.fn("JournalMaintenance.status")(function* () {
    const definition = yield* heartbeat.get()
    const everyMs = definition?.heartbeat.everyMs ?? null
    const entries = yield* Effect.forEach(MaintenanceDispatcher.TASKS, (id) => Effect.gen(function* () {
      const task = yield* tasks.get(id)
      const config = task ? yield* Effect.try({ try: () => MaintenanceDispatcher.decode(JSON.parse(task.config)), catch: () => Note.fail("corrupt", "maintenance-configuration") }) : null
      return { id, revision: task?.revision ?? 0, enabled: !!task?.enabled, config, nextDueAt: task?.next_due_at ?? null,
        heartbeatEveryMs: everyMs, effectiveMinimumMs: config && everyMs ? Math.max(everyMs, config.everyMs) : null,
        cadence: "first-heartbeat-opportunity-after-nextDueAt", reports: yield* tasks.reports(id) }
    }))
    return { tasks: entries, cadenceWarning: "Tasks run only inside the existing Heartbeat. Changing a task never reduces the Heartbeat interval.",
      memoryQuotaEnforced: false, retention: "retain-all-until-policy" }
  })
  const disk = Effect.fn("JournalMaintenance.disk")(function* () {
    const decision = yield* policy.authorize({ permission: "journal_maintenance", pattern: "global" })
    if (decision.action !== "allow") return yield* Note.fail("forbidden", "journal-stats-admin-only")
    return yield* Effect.tryPromise({ try: () => JournalDisk.usage(home), catch: () => Note.fail("io", "journal-disk-unavailable") })
  })
  return { dispatch: worker.dispatch, configure, status, disk }
})
type Implementation = Effect.Success<typeof make>
export interface Interface {
  /**
   * Configures one opt-in maintenance task with source sessions, CAS revision, budgets and explicit action delegation. Local operator CLI only; never replaces the Heartbeat definition.
   * @capability experimental.positronic.heartbeat.maintenance.configure
   * @invoker operator
   * @input Configure { task, expectedRevision, enabled, config, acknowledgement? }
   * @output durable Task with revision and next_due_at
   * @example yield* service.configure({ task: "memory-maintenance", expectedRevision: 0, enabled: true, config, acknowledgement: "MEMORY MAINTENANCE" })
   * @adr 0027
   */
  readonly configure: Implementation["configure"]
  /**
   * Runs only due maintenance tasks inside the admitted global Heartbeat. Freezes dry-runs before scoped mutations and persists per-source reports; compaction proposals remain pending-agent.
   * @capability experimental.positronic.heartbeat.maintenance.dispatch
   * @invoker runtime
   * @input server-owned internal Heartbeat sessionID
   * @output bounded task states skipped|succeeded|pending|failed
   * @example yield* service.dispatch(internalHeartbeatSessionID)
   * @adr 0027
   */
  readonly dispatch: Implementation["dispatch"]
  /**
   * Reads task settings, effective cadence and bounded per-source maintenance reports through the local operator CLI.
   * @capability experimental.positronic.heartbeat.maintenance.status
   * @invoker operator
   * @input none
   * @output tasks, nextDueAt, heartbeatEveryMs, effectiveMinimumMs and durable reports
   * @example positronic heartbeat memory-maintenance status
   * @adr 0027
   */
  readonly status: Implementation["status"]
  /**
   * Inventories administrator-only apparent/allocated disk usage with partial coverage, enforced Journal scope and separately observed Memory generations.
   * @capability experimental.positronic.heartbeat.maintenance.disk
   * @invoker operator with global journal_maintenance allow
   * @input none
   * @output categorized usage, availableBytes, coverage=partial, memoryQuotaEnforced=false, retention
   * @example positronic heartbeat memory-maintenance disk
   * @adr 0027
   */
  readonly disk: Implementation["disk"]
}
export class Service extends Context.Service<Service, Interface>()("@positronic/JournalMaintenance") {}
export const node = makeGlobalNode({ service: Service, layer: Layer.effect(Service, make),
  deps: [JournalAccess.node, Journal.node, MemoryAccess.node, Session.node, SessionStore.node, Projects.node, FSUtil.node, Policy.node, Heartbeat.node] })
export * as JournalMaintenanceRuntime from "./maintenance-runtime"
