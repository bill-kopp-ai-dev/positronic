import { Cause, Context, Effect, Layer, Option, Scope } from "effect"
import { join } from "node:path"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { makeGlobalNode } from "@positronic/runtime/app-node"
import { SessionStore } from "@positronic/opencode-core/session/store"
import { SessionV2 } from "@positronic/opencode-core/session"
import { AgentV2 } from "@positronic/opencode-core/agent"
import { PluginV2 } from "@positronic/opencode-core/plugin"
import { LocationServiceMap } from "@positronic/opencode-core/location-service-map"
import { SessionSchema } from "@positronic/opencode-core/session/schema"
import { Journal, JournalOutbox, JournalSync, Note, Reconciliation } from "@positronic/journal"
import { Paths, Projects } from "@positronic/projects"
import { Policy } from "@positronic/policy-hierarchy"
import { Session } from "@/session/session"
import { Agent } from "@/agent/agent"
import { Project } from "@/project/project"
import { InstanceRef } from "@/effect/instance-ref"
import { SessionID } from "@/session/schema"
import { MemoryAccess } from "../memory/access"
import { MemoryRuntime } from "../memory/runtime"

/** Constructed only by authenticated handlers and tool execution contexts. */
export interface Actor {
  readonly invoker: "operator" | "agent" | "runtime"
  readonly sessionID?: string
  readonly inheritedRules?: readonly Policy.Rule[]
  readonly acknowledgedPermissions?: readonly string[]
  /** Server-created per-operation delegation; never accepted from a payload. */
  readonly delegation?: Extract<NonNullable<Note.Principal["delegation"]>, { task: "journal-compact" | "memory-maintenance" }>
  readonly revalidateDelegation?: () => Promise<boolean>
}
interface Dependencies {
  readonly home?: string
  readonly journal: Pick<
    Journal.Interface,
    | "request"
    | "noteRead"
    | "noteHistory"
    | "noteSource"
    | "noteList"
    | "noteSearch"
    | "noteIndex"
    | "storageStats"
    | "repoMaintenance"
    | "agingCandidates"
    | "noteAppend"
    | "noteUpdate"
    | "noteDelete"
    | "setProtected"
    | "setLifecycle"
    | "flagForReview"
    | "resolveReview"
    | "reinforce"
    | "compact"
    | "restore"
    | "operation"
    | "reconcile"
  >
  readonly project: (key: string) => Effect.Effect<Note.Target, Note.Error>
  readonly sessionProject: (sessionID: string) => Effect.Effect<string | undefined, Note.Error>
  readonly authorize: Policy.Interface["authorize"]
  readonly syncSource?: (
    target: Note.Target,
    noteId: string,
    principal: Note.Principal,
    actor: Actor,
  ) => Effect.Effect<void, Note.Error>
  readonly sourceStatus?: (
    target: Note.Target,
    noteId: string,
    principal: Note.Principal,
  ) => Effect.Effect<"pending" | "synced" | "unavailable", Note.Error>
  readonly sourceProjection?: (
    target: Note.Target,
    noteId: string,
    principal: Note.Principal,
    revision?: string,
  ) => Effect.Effect<Note.MemoryProjection, Note.Error>
  readonly memoryAvailable?: () => Effect.Effect<boolean, Note.Error>
  readonly sourceIsSuppressed?: (sourceId: string) => Effect.Effect<boolean, Note.Error>
  readonly retractSource?: (
    source: import("@positronic/journal").JournalSource.SourceDescription,
    actor: Actor,
    reason: string,
  ) => Effect.Effect<void, Note.Error>
  readonly suppressSource?: (source: import("@positronic/journal").JournalSource.SourceDescription, reason: string) => Effect.Effect<void, Note.Error>
  readonly restoreSource?: (source: import("@positronic/journal").JournalSource.SourceDescription) => Effect.Effect<void, Note.Error>
  readonly graphConnections?: (
    source: import("@positronic/journal").JournalSource.SourceDescription,
    actor: Actor,
  ) => Effect.Effect<number | undefined, Note.Error>
}

/** Retracts first and acknowledges the durable suppression only after success. */
export async function completeSourceRetraction(input: {
  readonly outbox: JournalOutbox.Outbox
  readonly source: import("@positronic/journal").JournalSource.SourceDescription
  readonly reason: string
  readonly retract: (source: import("@positronic/journal").JournalSource.SourceDescription, reason: string) => Promise<unknown>
}): Promise<void> {
  await input.retract(input.source, input.reason)
  input.outbox.markSourceRetracted(input.source.sourceId, input.source.sourceRevision)
}

export function make(deps: Dependencies) {
  const context = Effect.fn("JournalAccess.context")(function* (
    key: string,
    actor: Actor,
    operation: "read" | "append" | "update" | "archive" | "request" | "protect" | "lifecycle" | "review" | "resolveReview" | "reinforce" | "compact" | "restore" | "maintenance" | "reconcile",
  ) {
    // The role gate precedes target resolution; an operator cannot probe a target through content writes.
    const compactArchive = actor.invoker === "runtime" && operation === "archive" && actor.delegation?.task === "journal-compact"
    const maintenance = actor.invoker === "runtime" && actor.delegation?.task === "memory-maintenance" && !!actor.revalidateDelegation
    if (maintenance && !(yield* Effect.tryPromise({ try: actor.revalidateDelegation!, catch: () => Note.fail("forbidden", "maintenance-revoked") })))
      return yield* Note.fail("forbidden", "maintenance-revoked")
    const maintenanceArchive = maintenance && operation === "archive" && actor.delegation?.task === "memory-maintenance" && actor.delegation.action === "archive"
    if (actor.invoker === "runtime" && !compactArchive && !maintenance) return yield* Note.fail("forbidden", "delegation-required")
    if ((operation === "append" || operation === "update") && actor.invoker !== "agent")
      return yield* Note.fail("forbidden", "agent-content-only")
    if (operation === "archive" && actor.invoker !== "operator" && !compactArchive && !maintenanceArchive)
      return yield* Note.fail("forbidden", "operator-archive-only")
    if ((operation === "protect" || operation === "resolveReview") && actor.invoker !== "operator")
      return yield* Note.fail("forbidden", "operator-only")
    if (operation === "restore" && actor.invoker !== "operator") return yield* Note.fail("forbidden", "operator-only")
    if (operation === "maintenance" && actor.invoker !== "operator") return yield* Note.fail("forbidden", "operator-only")
    if (operation === "reconcile" && actor.invoker !== "operator") return yield* Note.fail("forbidden", "operator-only")
    if (operation === "reinforce" && actor.invoker !== "agent") return yield* Note.fail("forbidden", "agent-only")
    if (operation === "compact" && actor.invoker !== "agent") return yield* Note.fail("forbidden", "agent-only")
    if (actor.invoker === "agent" && !actor.sessionID) return yield* Note.fail("forbidden", "session-required")
    const sessionProject = actor.invoker === "agent" || maintenance ? yield* deps.sessionProject(actor.sessionID!) : undefined
    if (!Note.isTargetName(key)) return yield* Note.fail("invalid-input", "target-id")
    const target: Note.Target = key === "global" ? { key: "global", displayName: "Global" } : yield* deps.project(key)
    if ((actor.invoker === "agent" || maintenance) && target.projectKey !== sessionProject) return yield* Note.fail("not-found")
    const permitted = (permission: string) =>
      deps
        .authorize({
          permission,
          pattern: target.projectKey ? `project:${target.projectKey}` : "global",
          projectPath: target.projectRoot,
          sessionID: actor.sessionID,
          inheritedRules: actor.inheritedRules,
        })
        .pipe(
          Effect.map(
            (decision) =>
              decision.action === "allow" ||
              (decision.action === "ask" && !!actor.acknowledgedPermissions?.includes(permission)),
          ),
          Effect.mapError(() => Note.fail("io", "policy-unavailable")),
        )
    const administrative = () => actor.invoker === "operator"
      ? deps.authorize({ permission: "journal_maintenance", pattern: "global" }).pipe(
          Effect.map((decision) => decision.action === "allow"),
          Effect.mapError(() => Note.fail("io", "policy-unavailable")),
        )
      : Effect.succeed(false)
    const stats = yield* administrative()
    const grants = yield* Effect.all({
      read: permitted("journal_read"),
      provenance: permitted("journal_provenance"),
      append: permitted("journal_append"),
      update: permitted("journal_update"),
      archive: permitted("journal_archive"),
      setProtected: permitted("journal_protect"),
      setLifecycle: permitted("journal_lifecycle"),
      review: permitted("journal_review"),
      reinforce: permitted("journal_reinforce"),
      restore: permitted("journal_restore"),
      maintenance: permitted("journal_maintenance"),
      compact: permitted("journal_compact"),
      reconcile: permitted("journal_reconcile"),
    })
    const principal: Note.Principal = {
      id: actor.invoker === "operator" ? "operator" : `session:${actor.sessionID}`,
      invoker: actor.invoker,
      sessionID: actor.sessionID,
      stats,
      ...grants,
      // Operator imports are permitted only through `reconcile`, with both
      // maintenance and append grants. Direct noteAppend remains agent-only
      // at the operation role gate above.
      append:
        (actor.invoker === "agent" || (actor.invoker === "operator" && grants.reconcile && stats)) && grants.append,
      update: actor.invoker === "agent" && grants.update,
      archive: (actor.invoker === "operator" || compactArchive || maintenanceArchive) && grants.archive,
      setProtected: actor.invoker === "operator" && grants.setProtected,
      setLifecycle: (actor.invoker === "operator" || actor.invoker === "agent" || (maintenance && actor.delegation?.task === "memory-maintenance" && actor.delegation.action === "cool")) && grants.setLifecycle,
      review: grants.review,
      reinforce: actor.invoker === "agent" && grants.reinforce,
      restore: actor.invoker === "operator" && grants.restore,
      maintenance: actor.invoker === "operator" && grants.maintenance,
      compact: actor.invoker === "agent" && grants.compact,
      reconcile: actor.invoker === "operator" && grants.reconcile,
      authorizationRevision: Journal.fingerprint(
        JSON.stringify([actor.invoker, actor.sessionID, target.key, grants, actor.inheritedRules]),
      ),
      ...(actor.delegation ? { delegation: actor.delegation } : {}),
      revalidate: () =>
        Effect.runPromise(
          Effect.gen(function* () {
            if (maintenance && !(yield* Effect.promise(actor.revalidateDelegation!))) return false
            if ((actor.invoker === "agent" || compactArchive || maintenance) && actor.sessionID && (yield* deps.sessionProject(actor.sessionID)) !== target.projectKey)
              return false
            if (key !== "global") {
              const latest = yield* deps.project(key)
              if (latest.key !== target.key || latest.projectRoot !== target.projectRoot) return false
            }
            const latest = yield* Effect.all({
              read: permitted("journal_read"),
              provenance: permitted("journal_provenance"),
              append: permitted("journal_append"),
              update: permitted("journal_update"),
              archive: permitted("journal_archive"),
              setProtected: permitted("journal_protect"),
              setLifecycle: permitted("journal_lifecycle"),
              review: permitted("journal_review"),
              reinforce: permitted("journal_reinforce"),
              restore: permitted("journal_restore"),
              maintenance: permitted("journal_maintenance"),
              compact: permitted("journal_compact"),
              reconcile: permitted("journal_reconcile"),
            })
            return (yield* administrative()) === stats && JSON.stringify(latest) === JSON.stringify(grants)
          }),
        ),
    }
    if (!principal.read || !principal.provenance)
      return yield* Note.fail(operation === "read" ? "not-found" : "forbidden")
    const operationGrant =
      operation === "protect"
        ? principal.setProtected
        : operation === "lifecycle"
          ? principal.setLifecycle
          : operation === "review" || operation === "resolveReview"
            ? principal.review
            : operation === "reinforce"
              ? principal.reinforce
              : operation === "compact"
                ? principal.compact
              : operation === "request"
                ? principal.append || principal.update || principal.archive || principal.setProtected || principal.setLifecycle || principal.review || principal.reinforce || principal.restore || principal.compact || principal.reconcile
                : operation === "read"
                  ? true
                  : operation === "restore"
                    ? principal.restore
                    : operation === "maintenance"
                      ? principal.maintenance
                      : operation === "reconcile"
                        ? principal.reconcile
                    : principal[operation]
    if (!operationGrant) return yield* Note.fail("forbidden")
    return { target, principal }
  })
  const sync = (target: Note.Target, noteId: string, principal: Note.Principal, actor: Actor) =>
    deps.syncSource?.(target, noteId, principal, actor).pipe(
      Effect.catchCause((cause) => Effect.logError("journal projection sync failed", { cause })),
    ) ?? Effect.void
  const revalidate = (principal: Note.Principal) => principal.revalidate
    ? Effect.tryPromise({ try: principal.revalidate, catch: () => Note.fail("forbidden", "authorization-changed") }).pipe(
      Effect.flatMap((valid) => valid ? Effect.void : Effect.fail(Note.fail("forbidden", "authorization-changed"))),
    ) : Effect.void
  const availability = () => deps.memoryAvailable?.().pipe(Effect.catch(() => Effect.succeed(false))) ?? Effect.succeed(true)
  const memoryProjection = (target: Note.Target, noteId: string, principal: Note.Principal, revision?: string, available?: boolean) =>
    Effect.gen(function* () {
      const projection: Note.MemoryProjection = yield* (deps.sourceProjection?.(target, noteId, principal, revision) ??
        (deps.sourceStatus?.(target, noteId, principal).pipe(Effect.map((memory) => ({ memory }))) ??
          Effect.succeed({ memory: "pending" as const }))).pipe(
        Effect.catch(() => Effect.succeed<Note.MemoryProjection>({
          memory: "unavailable", memoryDiagnostic: { state: "unavailable", retryable: false },
        })),
      )
      if (projection.memoryDiagnostic?.state === "ineligible" || projection.memoryDiagnostic?.state === "stale") return projection
      const ready = available ?? (yield* availability())
      if (!ready) return {
        memory: "unavailable" as const,
        memoryDiagnostic: {
          ...projection.memoryDiagnostic,
          state: projection.memoryDiagnostic && !projection.memoryDiagnostic.retryable && projection.memoryDiagnostic.state !== "synced"
            ? projection.memoryDiagnostic.state : "unavailable" as const,
          retryable: projection.memoryDiagnostic?.retryable ?? false, available: false,
        },
      }
      return projection
    }).pipe(Effect.tap(() => revalidate(principal)))
  const memoryStatus = (target: Note.Target, noteId: string, principal: Note.Principal) =>
    memoryProjection(target, noteId, principal).pipe(Effect.map((projection) => projection.memory))
  const pageProjection = (target: Note.Target, page: Note.Page, principal: Note.Principal) =>
    Effect.gen(function* () {
      const available = yield* availability()
      const sources = yield* Effect.forEach(page.items, (item) =>
        memoryProjection(target, item.noteId, principal, item.documentRevision, available),
      )
      yield* revalidate(principal)
      return { ...page, projectionStatus: Note.aggregateProjection(page.projectionStatus.index, sources) }
    })
  const compactWithContext = Effect.fn("JournalAccess.compactWithContext")(function* (
    key: string,
    target: Note.Target,
    principal: Note.Principal,
    input: Note.CompactRequest,
    actor: Actor,
  ) {
    const sources = yield* Effect.forEach(input.sources, (item) =>
      Effect.gen(function* () {
        const detail = yield* deps.journal.noteRead(target, item.noteId, principal)
        if (detail.summary.documentRevision !== item.expectedRevision) return yield* Note.fail("conflict", "revision-changed")
        if (detail.summary.archived) {
          if (input.dryRun) return yield* Note.fail("conflict", "compact-source-archived")
          return { noteId: item.noteId, documentRevision: item.expectedRevision, sourceBytes: Buffer.byteLength(detail.document), graphConnections: undefined, archived: true }
        }
        if (detail.summary.protected)
          return yield* Note.fail("conflict", detail.summary.protected ? "note-protected" : "note-archived")
        if (detail.summary.pendingReview || detail.summary.status === "deprecated")
          return yield* Note.fail("conflict", "compact-source-ineligible")
        const updatedAt = Date.parse(detail.summary.generatedAt)
        const cutoff = new Date(Date.now())
        const day = cutoff.getUTCDate()
        cutoff.setUTCDate(1)
        cutoff.setUTCMonth(cutoff.getUTCMonth() - 6)
        const lastDay = new Date(Date.UTC(cutoff.getUTCFullYear(), cutoff.getUTCMonth() + 1, 0)).getUTCDate()
        cutoff.setUTCDate(Math.min(day, lastDay))
        if (!Number.isFinite(updatedAt) || updatedAt >= cutoff.getTime())
          return yield* Note.fail("conflict", "compact-source-too-recent")
        const source = yield* deps.journal.noteSource(target, item.noteId, principal)
        const graphConnections = yield* (deps.graphConnections?.(source, actor) ?? Effect.succeed(undefined)).pipe(
          Effect.catch(() => Effect.succeed(undefined)),
        )
        return { noteId: item.noteId, documentRevision: item.expectedRevision, sourceBytes: Buffer.byteLength(detail.document), graphConnections, archived: false }
      }),
    )
    if (new Set(sources.map((source) => source.noteId)).size !== sources.length)
      return yield* Note.fail("invalid-input", "compact-source-duplicate")
    const planRevision = Journal.fingerprint(JSON.stringify([target.key, input.sources, input.synthesis, sources]))
    const estimatedReductionBytes = sources.reduce((sum, source) => sum + source.sourceBytes, 0) - Buffer.byteLength(input.synthesis.body)
    if (input.dryRun)
      return {
        state: "preview" as const,
        planRevision,
        estimatedReductionBytes,
        sources: sources.map((source) => ({ ...source, graphConnections: source.graphConnections ?? null })),
      }
    const mutation = yield* deps.journal.compact(
      target,
      { ...input, dryRun: false },
      Object.fromEntries(sources.map((source) => [source.noteId, source.graphConnections])),
      principal,
    )
    yield* sync(target, mutation.noteId, principal, actor)
    const projectedMutation = yield* mutationStatus(target, mutation.noteId, principal, mutation)
    const activeSources = sources.filter((source) => !source.archived)
    if (activeSources.some((source) => source.graphConnections === undefined || source.graphConnections !== 0))
      return {
        state: "archive-pending" as const,
        planRevision,
        operationId: mutation.operationId,
        synthesis: projectedMutation,
        estimatedReductionBytes,
        sources: sources.map((source) => ({ ...source, graphConnections: source.graphConnections ?? null })),
      }
    if ((yield* memoryStatus(target, mutation.noteId, principal)) !== "synced")
      return {
        state: "synthesis-pending" as const,
        planRevision,
        operationId: mutation.operationId,
        synthesis: projectedMutation,
        estimatedReductionBytes,
        sources: sources.map((source) => ({ ...source, graphConnections: source.graphConnections ?? null })),
      }
    const refreshed = yield* Effect.forEach(sources, (source) =>
      Effect.gen(function* () {
        if (source.archived) return { ...source, graphConnections: null }
        const latest = yield* deps.journal.noteRead(target, source.noteId, principal)
        if (latest.summary.documentRevision !== source.documentRevision)
          return { ...source, graphConnections: null, archived: false }
        const description = yield* deps.journal.noteSource(target, source.noteId, principal)
        const graphConnections = yield* (deps.graphConnections?.(description, actor) ?? Effect.succeed(undefined)).pipe(
          Effect.catch(() => Effect.succeed(undefined)),
        )
        return { ...source, graphConnections: graphConnections ?? null, archived: false }
      }),
    )
    if (refreshed.some((source) => !source.archived && source.graphConnections !== 0))
      return {
        state: "archive-pending" as const,
        planRevision,
        operationId: mutation.operationId,
        synthesis: projectedMutation,
        estimatedReductionBytes,
        sources: refreshed,
      }
    const completedResult = yield* Effect.forEach(refreshed, (source) =>
      Effect.gen(function* () {
        if (source.archived) return source
        const previous = yield* deps.journal.noteRead(target, source.noteId, principal)
        if (previous.summary.archived) {
          if (previous.summary.documentRevision !== source.documentRevision)
            return { ...source, archived: false }
          return { ...source, archived: true }
        }
        const delegatedActor: Actor = {
          invoker: "runtime",
          // Runtime delegation is server-owned and must not inherit the
          // caller's sessionID; an operator-initiated compact had no session
          // to project, and a sessionID carried into the runtime context
          // would later produce `session-unavailable` on fan-out.
          sessionID: undefined,
          inheritedRules: actor.inheritedRules,
          acknowledgedPermissions: actor.acknowledgedPermissions,
          delegation: {
            task: "journal-compact",
            key: `${mutation.operationId}:${source.noteId}`,
            sourceNotes: [{ noteId: source.noteId, revision: source.documentRevision }],
          },
        }
        const delegated = yield* context(key, delegatedActor, "archive")
        const handle = yield* deps.journal.request(target, delegated.principal)
        const description = yield* deps.journal.noteSource(target, source.noteId, delegated.principal)
        yield* (deps.suppressSource?.(description, `compacted:${mutation.noteId}`) ?? Effect.void)
        const archived = yield* deps.journal.noteDelete(
          target,
          source.noteId,
          { requestId: handle.requestId, expectedRevision: source.documentRevision, reason: `compacted into ${mutation.noteId}` },
          delegated.principal,
        ).pipe(
          Effect.catch((cause) =>
            (deps.restoreSource?.(description) ?? Effect.void).pipe(
              Effect.andThen(sync(target, source.noteId, delegated.principal, delegatedActor)),
              Effect.andThen(Effect.fail(cause)),
            ),
          ),
        )
        yield* (deps.retractSource?.(description, delegatedActor, `compacted:${mutation.noteId}`) ?? Effect.void).pipe(
          Effect.catch(() => Effect.void),
        )
        return { ...source, graphConnections: source.graphConnections ?? null, archived: archived.committed }
      }).pipe(Effect.catch(() => Effect.succeed({ ...source, graphConnections: source.graphConnections ?? null, archived: false }))),
    )
    const completed = completedResult.map((source) => ({ ...source, graphConnections: source.graphConnections ?? null }))
    return {
      state: completed.every((source) => source.archived) ? ("completed" as const) : ("archive-pending" as const),
      planRevision,
      operationId: mutation.operationId,
      synthesis: projectedMutation,
      estimatedReductionBytes,
      sources: completed,
    }
  })
  const mutationStatus = (target: Note.Target, noteId: string, principal: Note.Principal, result: Note.Mutation) =>
    memoryProjection(target, noteId, principal, result.documentRevision).pipe(
      Effect.map((memory) => {
        const projectionStatus = { ...result.projectionStatus, ...memory }
        return { ...result, syncStatus: Note.syncStatus(projectionStatus), projectionStatus }
      }),
    )
  return {
    /** Server-only resolver used by the durable bridge to reconstruct and revalidate the original session. */
    resolveContext: context,
    request: (key: string, actor: Actor) =>
      context(key, actor, "request").pipe(Effect.flatMap((ctx) => deps.journal.request(ctx.target, ctx.principal))),
    noteRead: (key: string, noteId: string, actor: Actor) =>
      context(key, actor, "read").pipe(
        Effect.flatMap((ctx) =>
          deps.journal.noteRead(ctx.target, noteId, ctx.principal).pipe(
            Effect.flatMap((detail) =>
              memoryProjection(ctx.target, noteId, ctx.principal, detail.summary.documentRevision).pipe(
                Effect.map((memory) => {
                  const projectionStatus = { ...detail.projectionStatus, ...memory }
                  return { ...detail, syncStatus: Note.syncStatus(projectionStatus), projectionStatus }
                }),
              ),
            ),
          ),
        ),
      ),
    /** Local operator-only repair path; it revalidates the exact active revision before enqueue. */
    reproject: (key: string, noteId: string, expectedRevision: string, actor: Actor) =>
      Effect.gen(function* () {
        if (key !== "global" || actor.invoker !== "operator") return yield* Note.fail("forbidden", "journal-reproject-operator-only")
        const ctx = yield* context(key, actor, "read")
        const detail = yield* deps.journal.noteRead(ctx.target, noteId, ctx.principal)
        if (detail.summary.documentRevision !== expectedRevision) return yield* Note.fail("conflict", "journal-reproject-revision-changed")
        const source = yield* deps.journal.noteSource(ctx.target, noteId, ctx.principal)
        if (source.sourceRevision !== expectedRevision) return yield* Note.fail("conflict", "journal-reproject-revision-changed")
        if (yield* (deps.sourceIsSuppressed?.(source.sourceId) ?? Effect.succeed(false)))
          return yield* Note.fail("forbidden", "journal-reproject-suppressed")
        yield* revalidate(ctx.principal)
        yield* sync(ctx.target, noteId, ctx.principal, actor)
        return yield* memoryProjection(ctx.target, noteId, ctx.principal, detail.summary.documentRevision)
      }),
    noteHistory: (key: string, noteId: string, query: Note.HistoryQuery, actor: Actor) =>
      context(key, actor, "read").pipe(
        Effect.flatMap((ctx) => deps.journal.noteHistory(ctx.target, noteId, query, ctx.principal)),
      ),
    noteList: (key: string, filter: Note.Filter, actor: Actor) =>
      context(key, actor, "read").pipe(
        Effect.flatMap((ctx) => deps.journal.noteList(ctx.target, filter, ctx.principal).pipe(
          Effect.flatMap((page) => pageProjection(ctx.target, page, ctx.principal)),
        )),
      ),
    noteSearch: (key: string, filter: Note.Filter, actor: Actor) =>
      context(key, actor, "read").pipe(
        Effect.flatMap((ctx) => deps.journal.noteSearch(ctx.target, filter, ctx.principal).pipe(
          Effect.flatMap((page) => pageProjection(ctx.target, page, ctx.principal)),
        )),
      ),
    noteIndex: (key: string, filter: Note.Filter, actor: Actor) =>
      context(key, actor, "read").pipe(
        Effect.flatMap((ctx) => Effect.gen(function* () {
          // Both primitives use the same authorized cursor; never compose status from another page generation.
          const result = yield* deps.journal.noteIndex(ctx.target, filter, ctx.principal)
          const page = yield* deps.journal.noteList(ctx.target, filter, ctx.principal)
          if (page.generation !== result.generation) return yield* Note.fail("conflict", "cursor-stale")
          const projected = yield* pageProjection(ctx.target, page, ctx.principal)
          return { ...result, projectionStatus: projected.projectionStatus }
        })),
      ),
    storageStats: (key: string, actor: Actor) =>
      context(key, actor, "maintenance").pipe(
        Effect.flatMap((ctx) =>
          Effect.gen(function* () {
            // Storage authorization runs before reading any global inventory or graph status.
            const result: Note.StorageStats = yield* deps.journal.storageStats(ctx.target, ctx.principal)
            if (!deps.sourceStatus && !deps.sourceProjection) return result
            const available = yield* availability()
            const diagnostics: Record<string, number> = {}
            const graphSync = { pending: 0, synced: 0, unavailable: 0, coverage: available ? "partial" as const : "unavailable" as const }

            for (const archive of [false, true]) {
              let cursor: string | undefined
              do {
                const page = yield* deps.journal.noteList(
                  ctx.target,
                  { archive, limit: Note.LIMITS.page, cursor },
                  ctx.principal,
                )
                for (const item of page.items) {
                  const projection = yield* memoryProjection(ctx.target, item.noteId, ctx.principal, item.documentRevision, available)
                  graphSync[projection.memory]++
                  if (projection.memoryDiagnostic) {
                    const state = projection.memoryDiagnostic.state
                    diagnostics[state] = (diagnostics[state] ?? 0) + 1
                    if (projection.memoryDiagnostic.retryable) diagnostics.recoverable = (diagnostics.recoverable ?? 0) + 1
                  }
                }
                cursor = page.nextCursor
              } while (cursor)
            }
            if (
              ctx.principal.revalidate &&
              !(yield* Effect.tryPromise({
                try: ctx.principal.revalidate,
                catch: () => Note.fail("forbidden", "authorization-changed"),
              }))
            ) return yield* Note.fail("forbidden", "authorization-changed")
            const total = graphSync.pending + graphSync.synced + graphSync.unavailable
            return { ...result, graphSync: {
              ...graphSync,
              coverage: !available || (total > 0 && diagnostics.unavailable === total) ? "unavailable" as const : "partial" as const,
              ...(deps.sourceProjection ? { diagnostics } : {}),
            } }
          }),
        ),
      ),
    repoMaintenance: (key: string, input: Note.RepoMaintenanceRequest, actor: Actor) =>
      context(key, actor, "maintenance").pipe(Effect.flatMap((ctx) => deps.journal.repoMaintenance(ctx.target, input, ctx.principal))),
    agingCandidates: (key: string, actor: Actor) =>
      context(key, actor, "read").pipe(Effect.flatMap((ctx) => deps.journal.agingCandidates(ctx.target, ctx.principal))),
    noteAppend: (key: string, input: Note.Append, actor: Actor) =>
      context(key, actor, "append").pipe(
        Effect.flatMap((ctx) =>
          deps.journal.noteAppend(ctx.target, input, ctx.principal).pipe(
            Effect.flatMap((result) => sync(ctx.target, result.noteId, ctx.principal, actor).pipe(
              Effect.andThen(mutationStatus(ctx.target, result.noteId, ctx.principal, result)),
            )),
          ),
        ),
      ),
    noteUpdate: (key: string, noteId: string, input: Note.Update, actor: Actor) =>
      context(key, actor, "update").pipe(
        Effect.flatMap((ctx) =>
          deps.journal.noteUpdate(ctx.target, noteId, input, ctx.principal).pipe(
            Effect.flatMap((result) => sync(ctx.target, noteId, ctx.principal, actor).pipe(
              Effect.andThen(mutationStatus(ctx.target, noteId, ctx.principal, result)),
            )),
          ),
        ),
      ),
    noteDelete: (key: string, noteId: string, input: Note.Archive, actor: Actor) =>
      context(key, actor, "archive").pipe(
        Effect.flatMap((ctx) =>
          (deps.retractSource
            ? deps.journal.noteSource(ctx.target, noteId, ctx.principal).pipe(
                Effect.flatMap((source) =>
                  (deps.suppressSource?.(source, input.reason) ?? Effect.void).pipe(
                    Effect.andThen(
                      deps.journal.noteDelete(ctx.target, noteId, input, ctx.principal).pipe(
                        Effect.catch((cause) =>
                          (deps.restoreSource?.(source) ?? Effect.void).pipe(
                            Effect.andThen(sync(ctx.target, noteId, ctx.principal, actor)),
                            Effect.andThen(Effect.fail(cause)),
                          ),
                        ),
                        Effect.tap(() =>
                          deps.retractSource!(source, actor, input.reason).pipe(Effect.catch(() => Effect.void)),
                        ),
                      ),
                    ),
                  ),
                ),
                Effect.catch((cause) =>
                  cause instanceof Note.Error && cause.code === "journal-source-ineligible"
                    ? deps.journal.noteDelete(ctx.target, noteId, input, ctx.principal)
                    : Effect.fail(cause),
                ),
              )
            : deps.journal.noteDelete(ctx.target, noteId, input, ctx.principal)).pipe(
            Effect.flatMap((result) => mutationStatus(ctx.target, noteId, ctx.principal, result)),
          ),
        ),
      ),
    setProtected: (key: string, noteId: string, input: Note.SetProtected, actor: Actor) =>
      context(key, actor, "protect").pipe(
        Effect.flatMap((ctx) =>
          deps.journal.setProtected(ctx.target, noteId, input, ctx.principal).pipe(
            Effect.flatMap((result) => sync(ctx.target, noteId, ctx.principal, actor).pipe(
              Effect.andThen(mutationStatus(ctx.target, noteId, ctx.principal, result)),
            )),
          ),
        ),
      ),
    setLifecycle: (key: string, noteId: string, input: Note.SetLifecycle, actor: Actor) =>
      context(key, actor, "lifecycle").pipe(
        Effect.flatMap((ctx) => Effect.gen(function* () {
          const source = input.lifecycle === "cold" && deps.suppressSource
            ? yield* deps.journal.noteSource(ctx.target, noteId, ctx.principal).pipe(
                Effect.catch((cause) => cause.code === "journal-source-ineligible" ? Effect.succeed(undefined) : Effect.fail(cause)),
              )
            : undefined
          if (source) yield* deps.suppressSource!(source, "journal note cooled")
          const result = yield* deps.journal.setLifecycle(ctx.target, noteId, input, ctx.principal).pipe(
            Effect.catch((cause) => (source ? deps.restoreSource?.(source) ?? Effect.void : Effect.void).pipe(
              Effect.andThen(Effect.fail(cause)),
            )),
          )
          if (source) yield* (deps.retractSource?.(source, actor, "journal note cooled") ?? Effect.void).pipe(Effect.ignore)
          if (input.lifecycle === "active") yield* sync(ctx.target, noteId, ctx.principal, actor)
          return yield* mutationStatus(ctx.target, noteId, ctx.principal, result)
        })),
      ),
    flagForReview: (key: string, noteId: string, input: Note.FlagReview, actor: Actor) =>
      context(key, actor, "review").pipe(
        Effect.flatMap((ctx) =>
          deps.journal.flagForReview(ctx.target, noteId, input, ctx.principal).pipe(
            Effect.flatMap((result) => sync(ctx.target, noteId, ctx.principal, actor).pipe(
              Effect.andThen(mutationStatus(ctx.target, noteId, ctx.principal, result)),
            )),
          ),
        ),
      ),
    resolveReview: (key: string, noteId: string, input: Note.ResolveReview, actor: Actor) =>
      context(key, actor, "resolveReview").pipe(
        Effect.flatMap((ctx) =>
          deps.journal.resolveReview(ctx.target, noteId, input, ctx.principal).pipe(
            Effect.flatMap((result) => sync(ctx.target, noteId, ctx.principal, actor).pipe(
              Effect.andThen(mutationStatus(ctx.target, noteId, ctx.principal, result)),
            )),
          ),
        ),
      ),
    reinforce: (key: string, noteId: string, input: Note.Reinforce, actor: Actor) =>
      context(key, actor, "reinforce").pipe(
        Effect.flatMap((ctx) =>
          deps.journal.reinforce(ctx.target, noteId, input, ctx.principal).pipe(
            Effect.flatMap((result) => mutationStatus(ctx.target, noteId, ctx.principal, result)),
          ),
        ),
      ),
    compact: (key: string, input: Note.CompactRequest, actor: Actor) =>
      context(key, actor, "compact").pipe(
        Effect.flatMap((ctx) => compactWithContext(key, ctx.target, ctx.principal, input, actor)),
      ),
    restore: (key: string, noteId: string, input: Note.Restore, actor: Actor) =>
      context(key, actor, "restore").pipe(
        Effect.flatMap((ctx) =>
          deps.journal.restore(ctx.target, noteId, input, ctx.principal).pipe(
            Effect.flatMap((result) => sync(ctx.target, noteId, ctx.principal, actor).pipe(
              Effect.andThen(mutationStatus(ctx.target, noteId, ctx.principal, result)),
            )),
          ),
        ),
      ),
    operation: (key: string, query: { operationId?: string; requestId?: string }, actor: Actor) =>
      context(key, actor, "read").pipe(
        Effect.flatMap((ctx) => deps.journal.operation(ctx.target, query, ctx.principal).pipe(
          Effect.flatMap((result) => mutationStatus(ctx.target, result.noteId, ctx.principal, result)),
        )),
      ),
    reconcile: (
      key: string,
      input: Omit<Reconciliation.ApplyInput, "journal" | "principal" | "target" | "home">,
      actor: Actor,
    ) => {
      const reconcileJournal = deps.journal.reconcile?.bind(deps.journal)
      if (!reconcileJournal)
        return Effect.fail(Note.fail("disabled", "reconcile-not-available"))
      return context(key, actor, "reconcile").pipe(
        Effect.flatMap((ctx) =>
          Effect.tryPromise({
            try: () =>
              reconcileJournal({
                ...input,
                home: deps.home ?? Paths.resolvePositronicPaths().home,
                target: ctx.target,
                principal: ctx.principal,
              }) as unknown as Promise<Reconciliation.ApplyResult>,
            catch: (cause) => {
              if (cause instanceof Note.Error) return cause
              if (cause && typeof cause === "object" && "code" in cause) {
                const reasonValue = (cause as { reason?: unknown }).reason
                const reason: Note.Error["reason"] =
                  reasonValue === "io" ||
                  reasonValue === "invalid-input" ||
                  reasonValue === "not-found" ||
                  reasonValue === "conflict" ||
                  reasonValue === "forbidden" ||
                  reasonValue === "payload-too-large" ||
                  reasonValue === "journal-full" ||
                  reasonValue === "corrupt" ||
                  reasonValue === "legacy-journal" ||
                  reasonValue === "disabled"
                    ? reasonValue
                    : "io"
                return Note.fail(reason, String((cause as { code: unknown }).code))
              }
              return Note.fail("io", "reconcile-unavailable")
            },
          }).pipe(
            Effect.flatMap((result) =>
              input.dryRun
                ? Effect.succeed(result)
                : Effect.forEach(
                    result.projections.filter((item) => item.action === "created"),
                    (item) => sync(ctx.target, item.noteId, ctx.principal, actor),
                    { concurrency: 1 },
                  ).pipe(Effect.as(result)),
            ),
          ),
        ),
      )
    },
  }
}
export type Interface = ReturnType<typeof make>
export class Service extends Context.Service<Service, Interface>()("@positronic/JournalAccess") {}
export const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const journal = yield* Journal.Service
    const projects = yield* Projects.Service
    const sessions = yield* Session.Service
    const legacyAgents = yield* Agent.Service
    const legacyProjects = yield* Project.Service
    const v2 = yield* SessionStore.Service
    const locations = yield* LocationServiceMap.Service
    const policy = yield* Policy.Service
    const fs = yield* FSUtil.Service
    const memory = yield* MemoryAccess.Service
    const memoryStorage = yield* MemoryRuntime.Storage
    const outbox = new JournalOutbox.Outbox(join(Paths.resolvePositronicPaths().home, "journal-state", "outbox.sqlite"))
    const project = (key: string) =>
      Effect.gen(function* () {
        yield* projects.restore()
        const summary = yield* projects
          .info(key)
          .pipe(
            Effect.mapError((cause) =>
              Note.fail(
                cause instanceof Projects.RegistryError && ["not-found", "outside-root"].includes(cause.reason)
                  ? "not-found"
                  : "io",
              ),
            ),
          )
        return {
          key: summary.projectKey,
          projectKey: summary.projectKey,
          projectRoot: summary.projectRoot,
          displayName: summary.displayName,
        }
      }).pipe(Effect.provideService(FSUtil.Service, fs))
    const sessionProject = (sessionID: string) =>
      Effect.gen(function* () {
        const sessionV2 = Option.getOrUndefined(yield* Effect.serviceOption(SessionV2.Service))
        const placement = sessionV2
          ? yield* sessionV2.placement(SessionSchema.ID.make(sessionID)).pipe(Effect.catch(() => Effect.succeed(undefined)))
          : undefined
        if (placement?.selection === "global") return undefined
        if (placement?.selection === "project") {
          if (!placement.projectKey) return undefined
          return yield* projects
            .owner(placement.projectKey)
            .pipe(Effect.map((owner) => owner.projectKey), Effect.catch(() => Effect.succeed(undefined)))
        }
        const modern = yield* v2
          .get(SessionSchema.ID.make(sessionID))
          .pipe(Effect.catch(() => Effect.succeed(undefined)))
        const directory =
          modern?.location.directory ??
          (yield* sessions.get(SessionID.make(sessionID)).pipe(
            Effect.map((session) => session.directory),
            Effect.mapError(() => Note.fail("forbidden", "session-unavailable")),
          ))
        const owners = yield* projects.owners().pipe(Effect.mapError(() => Note.fail("io", "registry-unavailable")))
        return owners
          .filter((owner) => directory === owner.projectRoot || directory.startsWith(owner.projectRoot + "/"))
          .toSorted((a, b) => b.projectRoot.length - a.projectRoot.length)[0]?.projectKey
      }).pipe(Effect.provideService(FSUtil.Service, fs))
    const memoryActor = (actor: Actor): MemoryAccess.Actor => ({
      invoker: actor.invoker,
      sessionID: actor.sessionID,
      inheritedRules: actor.inheritedRules,
      acknowledgedPermissions: actor.acknowledgedPermissions,
    })
    const syncSource: NonNullable<Dependencies["syncSource"]> = (target, noteId, principal, actor) =>
      Effect.gen(function* () {
        const source = yield* journal.noteSource(target, noteId, principal).pipe(
          Effect.catch((cause) =>
            cause.code !== "journal-source-ineligible"
              ? Effect.fail(cause)
              : Effect.gen(function* () {
                  const identity = yield* journal.noteIdentity(target, noteId, principal)
                  // Suppression survives an unavailable Memory backend. Recovery
                  // retracts the previous committed source using its durable receipt.
                  yield* Effect.try({
                    try: () => outbox.suppressSource(identity.sourceId, "journal source is ineligible"),
                    catch: () => Note.fail("io", "journal-outbox-unavailable"),
                  })
                  yield* Effect.sync(scheduleRecovery)
                  return undefined
                }),
          ),
        )
        if (!source) return
        yield* Effect.tryPromise({
          try: async () => {
            const queued = await outbox.enqueue({ source, authorizationRevision: principal.authorizationRevision })
            outbox.restoreSource(source.sourceId, source.sourceRevision)
            await JournalSync.drain({
              outbox,
              id: queued.id,
              adapter: {
                current: async (entry) => {
                  if (principal.revalidate && !(await principal.revalidate())) return undefined
                  const current = await Effect.runPromise(journal.noteSource(target, noteId, principal))
                  return {
                    source: current,
                    authorizationRevision: principal.authorizationRevision,
                  }
                },
                commit: async (current, authorizationRevision) => {
                  if (principal.revalidate && !(await principal.revalidate()))
                    throw Note.fail("forbidden", "journal-authorization-revoked")
                  const authorizedLinks: string[] = []
                  for (const linkedNote of current.links) {
                    const linked = await Effect.runPromise(
                      journal.noteSource(target, linkedNote, principal).pipe(
                        Effect.match({ onFailure: () => false, onSuccess: () => true }),
                      ),
                    )
                    if (linked) authorizedLinks.push(linkedNote)
                  }
                  const committed = await Effect.runPromise(memory.journalCommit(current, memoryActor(actor), authorizedLinks))
                  return committed.evidenceID
                },
              },
            })
            scheduleRecovery()
          },
          catch: () => Note.fail("io", "journal-bridge-unavailable"),
        })
      }).pipe(Effect.asVoid)
    const sourceProjection: NonNullable<Dependencies["sourceProjection"]> = (target, noteId, principal, revision) =>
      journal.noteSource(target, noteId, principal).pipe(
        Effect.flatMap((source) => {
          if (revision && source.sourceRevision !== revision)
            return Effect.succeed<Note.MemoryProjection>({ memory: "unavailable", memoryDiagnostic: { state: "stale", retryable: false } })
          return Effect.try({ try: () => outbox.sourceProjection(source.sourceId, source.sourceRevision), catch: () => Note.fail("io", "journal-outbox-unavailable") })
        }),
        Effect.catch((cause) => Effect.succeed<Note.MemoryProjection>({
          memory: "unavailable", memoryDiagnostic: {
            state: cause.code === "journal-source-ineligible" ? "ineligible" : "unavailable", retryable: false,
          },
        })),
      )
    const memoryAvailable = () => memoryStorage.global().pipe(
      Effect.flatMap((storage) => storage.manifest()),
      Effect.map((manifest) => !!manifest.generation),
      Effect.mapError(() => Note.fail("io", "journal-memory-unavailable")),
    )
    const suppressSource: NonNullable<Dependencies["suppressSource"]> = (source, reason) =>
      Effect.try({ try: () => outbox.suppressSource(source.sourceId, reason), catch: () => Note.fail("io", "journal-outbox-unavailable") }).pipe(
        Effect.tap(() => Effect.sync(scheduleRecovery)),
        Effect.asVoid,
      )
    const restoreSource: NonNullable<Dependencies["restoreSource"]> = (source) =>
      Effect.try({ try: () => outbox.restoreSource(source.sourceId, source.sourceRevision, Date.now(), "rollback"), catch: () => Note.fail("io", "journal-outbox-unavailable") }).pipe(Effect.asVoid)
    const retractSource: NonNullable<Dependencies["retractSource"]> = (source, actor, reason) =>
      Effect.tryPromise({
        try: async () => {
          outbox.suppressSource(source.sourceId, reason)
          await completeSourceRetraction({
            outbox,
            source,
            reason,
            retract: (current, detail) => Effect.runPromise(memory.journalRetract(current, memoryActor(actor), detail)),
          })
        },
        catch: () => Note.fail("io", "journal-bridge-retract-unavailable"),
      }).pipe(Effect.asVoid)
    const graphConnections: NonNullable<Dependencies["graphConnections"]> = (source, actor) =>
      memory.journalConnections(source, memoryActor(actor)).pipe(Effect.mapError(() => Note.fail("io", "journal-graph-query-unavailable")))
    const access = make({ journal, project, sessionProject, authorize: policy.authorize, syncSource, sourceProjection, memoryAvailable, sourceIsSuppressed: (sourceId) => Effect.try({ try: () => outbox.sourceIsSuppressed(sourceId), catch: () => Note.fail("io", "journal-outbox-unavailable") }), retractSource, suppressSource, restoreSource, graphConnections })
    const recoveryActor = (sessionID: string | undefined, target?: Note.Target, expectedRevision?: string) => Effect.gen(function* () {
      if (target && expectedRevision) {
        const operator: Actor = { invoker: "operator" }
        const ctx = yield* access.resolveContext(target.key, operator, "read").pipe(Effect.catch(() => Effect.succeed(undefined)))
        if (ctx?.principal.authorizationRevision === expectedRevision) return operator
      }
      if (!sessionID) return yield* Note.fail("forbidden", "journal-recovery-authority-unavailable")
      // V1 and V2 share Session storage, but their Agent permission sets differ.
      // Accept only a current server-owned candidate that matches the persisted authority.
      const legacy = yield* sessions.get(SessionID.make(sessionID)).pipe(Effect.catch(() => Effect.succeed(undefined)))
      if (legacy) {
        const owned = yield* legacyProjects.fromDirectory(legacy.directory)
        const agent = yield* (legacy.agent ? legacyAgents.get(legacy.agent) : legacyAgents.defaultInfo()).pipe(
          Effect.provideService(InstanceRef, { directory: legacy.directory, worktree: owned.sandbox, project: owned.project }),
        )
        if (agent) {
          const actor: Actor = { invoker: "agent", sessionID, inheritedRules: agent.permission }
          if (!target || !expectedRevision) return actor
          const ctx = yield* access.resolveContext(target.key, actor, "read").pipe(Effect.catch(() => Effect.succeed(undefined)))
          if (ctx?.principal.authorizationRevision === expectedRevision) return actor
        }
      }
      const session = yield* v2.get(SessionSchema.ID.make(sessionID)).pipe(Effect.catch(() => Effect.succeed(undefined)))
      if (!session) return yield* Note.fail("forbidden", "journal-recovery-authority-unavailable")
      const inheritedRules = yield* Effect.gen(function* () {
        const plugins = yield* PluginV2.Service
        yield* plugins.wait(PluginV2.ID.make("config-agent")).pipe(Effect.timeout("10 seconds"))
        const agents = yield* AgentV2.Service
        const agent = yield* agents.resolve(session.agent)
        if (!agent) return yield* Note.fail("forbidden", "journal-recovery-agent-unavailable")
        return agent.permissions.map((rule) => ({ permission: rule.action, pattern: rule.resource, action: rule.effect }))
      }).pipe(Effect.provide(locations.get(session.location)), Effect.mapError(() => Note.fail("io", "journal-recovery-agent-unavailable")))
      return { invoker: "agent" as const, sessionID, inheritedRules }
    })
    const drainPending = () =>
      Effect.tryPromise({
        try: async (signal) => {
          await JournalSync.drain({
            outbox,
            adapter: {
              current: async (entry) => {
                const target = entry.source.projectKey
                  ? await Effect.runPromise(project(entry.source.projectKey))
                  : { key: "global", displayName: "Global" }
                const actor = await Effect.runPromise(recoveryActor(entry.source.sessionID, target, entry.authorizationRevision), { signal })
                const ctx = await Effect.runPromise(access.resolveContext(target.key, actor, "read"))
                if (ctx.principal.authorizationRevision !== entry.authorizationRevision) return undefined
                if (ctx.principal.revalidate && !(await ctx.principal.revalidate())) return undefined
                const current = await Effect.runPromise(journal.noteSource(target, entry.source.noteId, ctx.principal))
                return { source: current, authorizationRevision: ctx.principal.authorizationRevision }
              },
              commit: async (source, authorizationRevision) => {
                const target = source.projectKey
                  ? await Effect.runPromise(project(source.projectKey))
                  : { key: "global", displayName: "Global" }
                const actor = await Effect.runPromise(recoveryActor(source.sessionID, target, authorizationRevision), { signal })
                const ctx = await Effect.runPromise(access.resolveContext(target.key, actor, "read"))
                if (ctx.principal.authorizationRevision !== authorizationRevision)
                  throw Note.fail("forbidden", "journal-authorization-revoked")
                const authorizedLinks: string[] = []
                for (const linkedNote of source.links) {
                  const linked = await Effect.runPromise(
                    journal.noteSource(target, linkedNote, ctx.principal).pipe(
                      Effect.match({ onFailure: () => false, onSuccess: () => true }),
                    ),
                  )
                  if (linked) authorizedLinks.push(linkedNote)
                }
                const committed = await Effect.runPromise(memory.journalCommit(source, memoryActor(actor), authorizedLinks))
                return committed.evidenceID
              },
            },
          })
          for (const pending of outbox.pendingRetractions()) {
            const source = pending.source
            const target = source.projectKey
              ? await Effect.runPromise(project(source.projectKey)).catch(() => undefined)
              : { key: "global", displayName: "Global" }
            if (!target) continue
            const actor = await Effect.runPromise(
              recoveryActor(source.sessionID, target, pending.authorizationRevision),
              { signal },
            )
            const ctx = await Effect.runPromise(access.resolveContext(target.key, actor, "read")).catch(() => undefined)
            if (!ctx) continue
            const current = await Effect.runPromise(journal.noteSource(target, source.noteId, ctx.principal).pipe(
              Effect.match({ onFailure: (cause) => cause, onSuccess: (value) => value }),
            ))
            if (!(current instanceof Note.Error)) {
              outbox.restoreSource(source.sourceId, current.sourceRevision)
              await outbox.enqueue({ source: current, authorizationRevision: ctx.principal.authorizationRevision })
              continue
            }
            if (current.code !== "journal-source-ineligible") continue
            try {
              await completeSourceRetraction({
                outbox,
                source,
                reason: pending.reason,
                retract: (current, detail) => Effect.runPromise(memory.journalRetract(current, memoryActor(actor), detail)),
              })
            } catch {
              // Keep the durable suppression pending; a later recovery tick retries with current grants.
            }
          }
        },
        catch: (cause) => (cause instanceof Note.Error ? cause : Note.fail("io", "journal-recovery-unavailable")),
      }).pipe(Effect.catchCause((cause) => Cause.hasInterruptsOnly(cause)
        ? Effect.void : Effect.logError("journal outbox recovery failed", { cause })))
    const scope = yield* Scope.Scope
    let recoveryTimer: ReturnType<typeof setTimeout> | undefined
    let closing = false
    const scheduleRecovery = () => {
      if (closing || recoveryTimer) return
      let hasRecoverable = false
      try {
        hasRecoverable = outbox.hasRecoverable()
      } catch {
        return
      }
      if (!hasRecoverable) return
      recoveryTimer = setTimeout(() => {
        recoveryTimer = undefined
        if (closing) return
        startRecovery()
      }, 60_000)
      recoveryTimer.unref()
    }
    const startRecovery = () => {
      Effect.runFork(drainPending().pipe(Effect.ensuring(Effect.sync(scheduleRecovery)), Effect.forkIn(scope)))
    }
    // Location services can depend on JournalAccess. Recover only after this layer is published.
    const startupTimer = setTimeout(() => { if (!closing) startRecovery() }, 0)
    startupTimer.unref()
    yield* Scope.addFinalizer(scope, Effect.sync(() => {
      closing = true
      clearTimeout(startupTimer)
      if (recoveryTimer) clearTimeout(recoveryTimer)
    }))
    return access
  }),
)
export const node = makeGlobalNode({
  service: Service,
  layer,
  deps: [Journal.node, Projects.node, Policy.node, Session.node, SessionStore.node, FSUtil.node, MemoryAccess.node, MemoryRuntime.node, LocationServiceMap.node, Agent.node, Project.node],
})
export * as JournalAccess from "./access"
