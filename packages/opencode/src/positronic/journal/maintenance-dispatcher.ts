import { Cause, Effect, Schema } from "effect"
import { Note } from "@positronic/journal"
import { TaskStore, type Task } from "@/heartbeat/task-store"

export const TASKS = ["memory-maintenance", "memory-compaction"] as const
export type TaskID = typeof TASKS[number]
export const Config = Schema.Struct({
  version: Schema.Literal(1),
  policyVersion: Schema.Literal("journal-maintenance-v1"),
  sessionIDs: Schema.Array(Note.ID).check(Schema.isMinLength(1), Schema.isMaxLength(128)),
  everyMs: Schema.Int.check(Schema.isBetween({ minimum: 60_000, maximum: 30 * 86400_000 })),
  coldDays: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 3650 })),
  archiveDays: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 3650 })),
  maxSources: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 128 })),
  maxNotes: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 })),
  maxActions: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 20 })),
  maxBytes: Schema.Int.check(Schema.isBetween({ minimum: 8192, maximum: 256 * 1024 })),
  maxDurationMs: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 60_000 })),
  delegation: Schema.Array(Schema.Literals(["cool", "archive", "compact"])).check(Schema.isMaxLength(3)),
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export type Config = typeof Config.Type
export const defaults: Config = {
  version: 1, policyVersion: "journal-maintenance-v1", sessionIDs: [], everyMs: 86400_000,
  coldDays: 90, archiveDays: 180, maxSources: 4, maxNotes: 20, maxActions: 5,
  maxBytes: 128 * 1024, maxDurationMs: 30_000, delegation: [],
}
export function decode(value: unknown): Config {
  const config = Schema.decodeUnknownSync(Config)(value)
  if (config.archiveDays <= config.coldDays || new Set(config.sessionIDs).size !== config.sessionIDs.length ||
    new Set(config.delegation).size !== config.delegation.length)
    throw Note.fail("invalid-input", "maintenance-configuration")
  return config
}
export interface Candidate {
  noteId: string
  revision: string
  action: "cool" | "archive" | "compact"
  graph: number | "unknown"
  reason: string
  state: "planned" | "committed" | "pending-agent" | "denied" | "failed"
  projectionStatus?: Note.Mutation["projectionStatus"]
}
export interface Report {
  version: 1
  sessionID: string
  inspected: number
  bytes: number
  protected: number
  unknown: number
  lastNoteID?: string
  candidates: Candidate[]
  phase: "dry-run" | "reconciled" | "failed"
  retention: "retain-all-until-policy"
  diagnostic?: "authorization-or-storage-unavailable"
}
export interface Work {
  task: Task & { token: string }
  config: Config
  sourceSessionID: string
  executionSessionID: string
}
export interface Authority {
  list: (filter: Note.Filter) => Effect.Effect<Note.Page, Note.Error>
  read: (id: string) => Effect.Effect<typeof Note.Detail.Type, Note.Error>
  connections: (id: string) => Effect.Effect<number | undefined, Note.Error>
  apply: (candidate: Candidate) => Effect.Effect<Note.Mutation, Note.Error>
  reconcile: () => Effect.Effect<void, Note.Error>
}
interface Dependencies {
  tasks: TaskStore
  authorize: (work: Work) => Effect.Effect<Authority, Note.Error>
  now?: () => number
}

export function make(deps: Dependencies) {
  const now = deps.now ?? Date.now
  const dispatchOne = Effect.fn("JournalMaintenance.dispatchTask")(function* (id: TaskID, executionSessionID: string) {
    const task = yield* deps.tasks.claimTask(id)
    if (!task) return { task: id, state: "skipped" as const }
    let finished = false
    const run = Effect.gen(function* () {
      const config = yield* Effect.try({ try: () => decode(JSON.parse(task.config)), catch: () => Note.fail("invalid-input", "maintenance-configuration") })
      const started = now()
      let actions = 0
      let bytes = 0
      let sources = 0
      const stored = yield* deps.tasks.reports(id)
      const complete = new Set(stored.filter((r) => r.revision === task.revision && r.due_at === task.next_due_at &&
        (JSON.parse(r.report) as Report).phase === "reconciled").map((r) => r.destination))
      const orderedSessions = config.sessionIDs.toSorted((a, b) =>
        (stored.find((r) => r.destination === a)?.finished_at ?? 0) - (stored.find((r) => r.destination === b)?.finished_at ?? 0))
      for (const sourceSessionID of orderedSessions) {
        if (complete.has(sourceSessionID)) continue
        if (sources >= config.maxSources || bytes >= config.maxBytes || now() - started >= config.maxDurationMs) break
        sources++
        const result = yield* Effect.gen(function* () {
          const authority = yield* deps.authorize({ task, config, sourceSessionID, executionSessionID })
          const previous = stored.find((r) => r.destination === sourceSessionID)
          const saved = previous ? JSON.parse(previous.report) as Report : undefined
          const resume = previous?.revision === task.revision && previous.due_at === task.next_due_at && saved?.phase === "dry-run"
          const report: Report = resume ? saved! : {
            version: 1, sessionID: sourceSessionID, inspected: 0, bytes: 0, protected: 0, unknown: 0,
            candidates: [], phase: "dry-run", retention: "retain-all-until-policy",
          }
          if (!resume) {
            // List the bounded Journal inventory, then rotate by stable identity between runs.
            const notes: Note.Summary[] = []
            let cursor: string | undefined
            do {
              const page = yield* authority.list({ limit: 100, ...(cursor ? { cursor } : {}) })
              notes.push(...page.items)
              cursor = page.nextCursor
            } while (cursor && notes.length < Note.LIMITS.notes)
            const ordered = notes.filter((n) => !n.archived).toSorted((a, b) => a.noteId.localeCompare(b.noteId))
            const offset = saved?.lastNoteID ? ordered.findIndex((n) => n.noteId > saved.lastNoteID!) : 0
            const rotated = offset > 0 ? [...ordered.slice(offset), ...ordered.slice(0, offset)] : ordered
            for (const summary of rotated.slice(0, config.maxNotes)) {
              if (bytes + Note.LIMITS.documentBytes > config.maxBytes || now() - started >= config.maxDurationMs) break
              const detail = yield* authority.read(summary.noteId)
              const size = Buffer.byteLength(detail.document)
              bytes += size
              report.bytes += size
              report.inspected++
              report.lastNoteID = summary.noteId
              if (summary.protected) { report.protected++; continue }
              if (summary.pendingReview || summary.status === "deprecated") continue
              const age = now() - Date.parse(summary.generatedAt)
              if (!Number.isFinite(age) || age <= config.coldDays * 86400_000) continue
              const graph = yield* authority.connections(summary.noteId).pipe(Effect.catch(() => Effect.succeed(undefined)))
              if (graph === undefined) { report.unknown++; continue }
              if (graph !== 0) continue
              // Six calendar months remains a lower bound for substitution (ADR 0026).
              const cutoff = new Date(now())
              const day = cutoff.getUTCDate()
              cutoff.setUTCDate(1)
              cutoff.setUTCMonth(cutoff.getUTCMonth() - 6)
              cutoff.setUTCDate(Math.min(day, new Date(Date.UTC(cutoff.getUTCFullYear(), cutoff.getUTCMonth() + 1, 0)).getUTCDate()))
              const action = id === "memory-compaction" ? "compact" : summary.lifecycle === "active" ? "cool" : "archive"
              if ((action === "archive" || action === "compact") && age <= config.archiveDays * 86400_000) continue
              if (action === "compact" && Date.parse(summary.generatedAt) >= cutoff.getTime()) continue
              report.candidates.push({ noteId: summary.noteId, revision: summary.documentRevision, action, graph,
                reason: `age-and-complete-zero-degree:${config.policyVersion}`, state: "planned" })
            }
            // Freeze the dry-run and revisions before the first action; restart reuses this plan.
            yield* deps.tasks.report(task, sourceSessionID, JSON.stringify(report))
          }
          for (const candidate of report.candidates) {
            if (candidate.state !== "planned") continue
            if (actions >= config.maxActions || now() - started >= config.maxDurationMs || bytes + 4 * Note.LIMITS.documentBytes > config.maxBytes) break
            if (!config.delegation.includes(candidate.action)) { candidate.state = "denied"; continue }
            // Factual synthesis needs an authorized agent, semantic review and durable sources.
            if (candidate.action === "compact") { candidate.state = "pending-agent"; continue }
            actions++
            bytes += 4 * Note.LIMITS.documentBytes
            const result = yield* authority.apply(candidate).pipe(Effect.catch(() => Effect.succeed(undefined)))
            candidate.state = result?.committed ? "committed" : "failed"
            if (result) candidate.projectionStatus = result.projectionStatus
            yield* deps.tasks.report(task, sourceSessionID, JSON.stringify(report))
          }
          yield* authority.reconcile()
          if (!report.candidates.some((c) => c.state === "planned" || c.state === "failed")) report.phase = "reconciled"
          // Retry failures on the same immutable plan, not a newly selected archive after cooling.
          for (const candidate of report.candidates) if (candidate.state === "failed") candidate.state = "planned"
          yield* deps.tasks.report(task, sourceSessionID, JSON.stringify(report))
          if (report.phase === "reconciled") complete.add(sourceSessionID)
          return true
        }).pipe(Effect.catch(() => Effect.gen(function* () {
          const current = yield* deps.tasks.reports(id)
          const previous = current.find((r) => r.destination === sourceSessionID)
          // Preserve an already frozen plan when authorization or reconciliation fails.
          const report = previous?.revision === task.revision && previous.due_at === task.next_due_at
            ? previous.report : JSON.stringify({ version: 1, sessionID: sourceSessionID, inspected: 0, bytes: 0,
              protected: 0, unknown: 0, candidates: [], phase: "failed", retention: "retain-all-until-policy",
              diagnostic: "authorization-or-storage-unavailable" } satisfies Report)
          yield* deps.tasks.report(task, sourceSessionID, report)
          return false
        }).pipe(Effect.catch(() => Effect.succeed(false)))))
        if (!result) continue
      }
      finished = config.sessionIDs.every((session) => complete.has(session))
      return { task: id, state: finished ? "succeeded" as const : "pending" as const }
    })
    return yield* run.pipe(Effect.ensuring(
      Effect.gen(function* () {
        const interval = Effect.runSync(Effect.try({ try: () => decode(JSON.parse(task.config)).everyMs, catch: () => 60_000 }).pipe(Effect.catch((ms) => Effect.succeed(ms))))
        yield* deps.tasks.releaseTask(id, task.token, finished ? now() + interval : task.next_due_at, task.revision)
      }).pipe(Effect.orDie),
    ))
  })
  const dispatch = Effect.fn("JournalMaintenance.dispatch")(function* (executionSessionID: string) {
    return yield* Effect.forEach(TASKS, (task) => dispatchOne(task, executionSessionID).pipe(
      Effect.catchCause((cause) => Cause.hasInterruptsOnly(cause)
        ? Effect.interrupt
        : Effect.succeed({ task, state: "failed" as const })),
    ))
  })
  return { dispatch }
}

export * as MaintenanceDispatcher from "./maintenance-dispatcher"
