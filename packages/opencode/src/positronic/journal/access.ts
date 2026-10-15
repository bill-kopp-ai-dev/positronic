import { Context, Effect, Layer, Scope } from "effect"
import { join } from "node:path"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { makeGlobalNode } from "@opencode-ai/core/effect/app-node"
import { SessionStore } from "@opencode-ai/core/session/store"
import { SessionSchema } from "@opencode-ai/core/session/schema"
import { Journal, JournalOutbox, JournalSync, Note } from "@positronic/journal"
import { Paths, Projects } from "@positronic/projects"
import { Policy } from "@positronic/policy-hierarchy"
import { Session } from "@/session/session"
import { SessionID } from "@/session/schema"
import { MemoryAccess } from "../memory/access"

/** Constructed only by authenticated handlers and tool execution contexts. */
export interface Actor {
  readonly invoker: "operator" | "agent" | "runtime"
  readonly sessionID?: string
  readonly inheritedRules?: readonly Policy.Rule[]
  readonly acknowledgedPermissions?: readonly string[]
}
interface Dependencies {
  readonly journal: Pick<
    Journal.Interface,
    | "request"
    | "noteRead"
    | "noteSource"
    | "noteList"
    | "noteSearch"
    | "noteIndex"
    | "noteAppend"
    | "noteUpdate"
    | "noteDelete"
    | "operation"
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
  readonly retractSource?: (
    source: import("@positronic/journal").JournalSource.SourceDescription,
    actor: Actor,
    reason: string,
  ) => Effect.Effect<void, Note.Error>
}

export function make(deps: Dependencies) {
  const context = Effect.fn("JournalAccess.context")(function* (
    key: string,
    actor: Actor,
    operation: "read" | "append" | "update" | "archive" | "request",
  ) {
    // The role gate precedes target resolution; an operator cannot probe a target through content writes.
    if (actor.invoker === "runtime") return yield* Note.fail("forbidden", "delegation-required")
    if ((operation === "append" || operation === "update") && actor.invoker !== "agent")
      return yield* Note.fail("forbidden", "agent-content-only")
    if (operation === "archive" && actor.invoker !== "operator")
      return yield* Note.fail("forbidden", "operator-archive-only")
    if (actor.invoker === "agent" && !actor.sessionID) return yield* Note.fail("forbidden", "session-required")
    const sessionProject = actor.invoker === "agent" ? yield* deps.sessionProject(actor.sessionID!) : undefined
    if (!Note.isTargetName(key)) return yield* Note.fail("invalid-input", "target-id")
    const target: Note.Target = key === "global" ? { key: "global", displayName: "Global" } : yield* deps.project(key)
    if (actor.invoker === "agent" && target.projectKey !== sessionProject) return yield* Note.fail("not-found")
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
    const grants = yield* Effect.all({
      read: permitted("journal_read"),
      provenance: permitted("journal_provenance"),
      append: permitted("journal_append"),
      update: permitted("journal_update"),
      archive: permitted("journal_archive"),
    })
    const principal: Note.Principal = {
      id: actor.invoker === "operator" ? "operator" : `session:${actor.sessionID}`,
      invoker: actor.invoker,
      sessionID: actor.sessionID,
      ...grants,
      append: actor.invoker === "agent" && grants.append,
      update: actor.invoker === "agent" && grants.update,
      archive: actor.invoker === "operator" && grants.archive,
      authorizationRevision: Journal.fingerprint(
        JSON.stringify([actor.invoker, actor.sessionID, target.key, grants, actor.inheritedRules]),
      ),
      revalidate: () =>
        Effect.runPromise(
          Effect.gen(function* () {
            if (actor.invoker === "agent" && (yield* deps.sessionProject(actor.sessionID!)) !== target.projectKey)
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
            })
            return JSON.stringify(latest) === JSON.stringify(grants)
          }),
        ),
    }
    if (!principal.read || !principal.provenance)
      return yield* Note.fail(operation === "read" ? "not-found" : "forbidden")
    if (operation !== "read" && operation !== "request" && !principal[operation]) return yield* Note.fail("forbidden")
    return { target, principal }
  })
  const sync = (target: Note.Target, noteId: string, principal: Note.Principal, actor: Actor) =>
    deps.syncSource?.(target, noteId, principal, actor).pipe(
      Effect.catchCause((cause) => Effect.logError("journal projection sync failed", { cause })),
    ) ?? Effect.void
  const memoryStatus = (target: Note.Target, noteId: string, principal: Note.Principal) =>
    deps.sourceStatus?.(target, noteId, principal).pipe(Effect.catch(() => Effect.succeed("unavailable" as const))) ??
    Effect.succeed("pending" as const)
  const mutationStatus = (target: Note.Target, noteId: string, principal: Note.Principal, result: Note.Mutation) =>
    memoryStatus(target, noteId, principal).pipe(
      Effect.map((memory) => ({ ...result, syncStatus: memory, projectionStatus: { ...result.projectionStatus, memory } })),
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
              memoryStatus(ctx.target, noteId, ctx.principal).pipe(
                Effect.map((memory) => ({ ...detail, syncStatus: memory, projectionStatus: { ...detail.projectionStatus, memory } })),
              ),
            ),
          ),
        ),
      ),
    noteList: (key: string, filter: Note.Filter, actor: Actor) =>
      context(key, actor, "read").pipe(
        Effect.flatMap((ctx) => deps.journal.noteList(ctx.target, filter, ctx.principal)),
      ),
    noteSearch: (key: string, filter: Note.Filter, actor: Actor) =>
      context(key, actor, "read").pipe(
        Effect.flatMap((ctx) => deps.journal.noteSearch(ctx.target, filter, ctx.principal)),
      ),
    noteIndex: (key: string, filter: Note.Filter, actor: Actor) =>
      context(key, actor, "read").pipe(
        Effect.flatMap((ctx) => deps.journal.noteIndex(ctx.target, filter, ctx.principal)),
      ),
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
          deps.retractSource
            ? deps.journal.noteSource(ctx.target, noteId, ctx.principal).pipe(
                Effect.map((source) => ({ source, eligible: true as const })),
                Effect.catch((cause) =>
                  cause instanceof Note.Error && cause.code === "journal-source-ineligible"
                    ? Effect.succeed({ eligible: false as const })
                    : Effect.fail(cause),
                ),
                Effect.flatMap((result) => {
                  const deleting = deps.journal.noteDelete(ctx.target, noteId, input, ctx.principal)
                  return result.eligible
                    ? deleting.pipe(
                        Effect.tap(() =>
                          deps.retractSource!(result.source, actor, input.reason).pipe(Effect.catch(() => Effect.void)),
                        ),
                      )
                    : deleting
                }),
              )
            : deps.journal.noteDelete(ctx.target, noteId, input, ctx.principal),
        ),
      ),
    operation: (key: string, query: { operationId?: string; requestId?: string }, actor: Actor) =>
      context(key, actor, "read").pipe(
        Effect.flatMap((ctx) => deps.journal.operation(ctx.target, query, ctx.principal)),
      ),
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
    const v2 = yield* SessionStore.Service
    const policy = yield* Policy.Service
    const fs = yield* FSUtil.Service
    const memory = yield* MemoryAccess.Service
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
        const source = yield* journal.noteSource(target, noteId, principal)
        yield* Effect.tryPromise({
          try: async () => {
            await outbox.enqueue({ source, authorizationRevision: principal.authorizationRevision })
            await JournalSync.drain({
              outbox,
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
    const sourceStatus: NonNullable<Dependencies["sourceStatus"]> = (target, noteId, principal) =>
      journal.noteSource(target, noteId, principal).pipe(
        Effect.flatMap((source) =>
          Effect.try({ try: () => outbox.sourceStatus(source.sourceId, source.sourceRevision), catch: () => Note.fail("io", "journal-outbox-unavailable") }),
        ),
        Effect.catch(() => Effect.succeed("unavailable" as const)),
      )
    const retractSource: NonNullable<Dependencies["retractSource"]> = (source, actor, reason) =>
      Effect.tryPromise({
        try: async () => {
          outbox.suppressSource(source.sourceId, reason)
          await Effect.runPromise(memory.journalRetract(source, memoryActor(actor), reason))
        },
        catch: () => Note.fail("io", "journal-bridge-retract-unavailable"),
      }).pipe(Effect.asVoid)
    const access = make({ journal, project, sessionProject, authorize: policy.authorize, syncSource, sourceStatus, retractSource })
    const drainPending = () =>
      Effect.tryPromise({
        try: async () =>
          JournalSync.drain({
            outbox,
            adapter: {
              current: async (entry) => {
                if (!entry.source.sessionID) return undefined
                const actor: Actor = { invoker: "agent", sessionID: entry.source.sessionID }
                const target = entry.source.projectKey
                  ? await Effect.runPromise(project(entry.source.projectKey))
                  : { key: "global", displayName: "Global" }
                const ctx = await Effect.runPromise(access.resolveContext(target.key, actor, "read"))
                if (ctx.principal.authorizationRevision !== entry.authorizationRevision) return undefined
                if (ctx.principal.revalidate && !(await ctx.principal.revalidate())) return undefined
                const current = await Effect.runPromise(journal.noteSource(target, entry.source.noteId, ctx.principal))
                return { source: current, authorizationRevision: ctx.principal.authorizationRevision }
              },
              commit: async (source, authorizationRevision) => {
                if (!source.sessionID) throw Note.fail("forbidden", "journal-session-provenance-missing")
                const actor: Actor = { invoker: "agent", sessionID: source.sessionID }
                const target = source.projectKey
                  ? await Effect.runPromise(project(source.projectKey))
                  : { key: "global", displayName: "Global" }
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
          }),
        catch: (cause) => (cause instanceof Note.Error ? cause : Note.fail("io", "journal-recovery-unavailable")),
      }).pipe(Effect.catchCause((cause) => Effect.logError("journal outbox recovery failed", { cause })))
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
        void Effect.runPromise(drainPending()).finally(scheduleRecovery)
      }, 60_000)
      recoveryTimer.unref()
    }
    yield* drainPending()
    scheduleRecovery()
    yield* Scope.addFinalizer(scope, Effect.sync(() => {
      closing = true
      if (recoveryTimer) clearTimeout(recoveryTimer)
    }))
    return access
  }),
)
export const node = makeGlobalNode({
  service: Service,
  layer,
  deps: [Journal.node, Projects.node, Policy.node, Session.node, SessionStore.node, FSUtil.node, MemoryAccess.node],
})
export * as JournalAccess from "./access"
