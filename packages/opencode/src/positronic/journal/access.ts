import { Context, Effect, Layer } from "effect"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { makeGlobalNode } from "@opencode-ai/core/effect/app-node"
import { SessionStore } from "@opencode-ai/core/session/store"
import { SessionSchema } from "@opencode-ai/core/session/schema"
import { Journal, Note } from "@positronic/journal"
import { Projects } from "@positronic/projects"
import { Policy } from "@positronic/policy-hierarchy"
import { Session } from "@/session/session"
import { SessionID } from "@/session/schema"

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
  return {
    request: (key: string, actor: Actor) =>
      context(key, actor, "request").pipe(Effect.flatMap((ctx) => deps.journal.request(ctx.target, ctx.principal))),
    noteRead: (key: string, noteId: string, actor: Actor) =>
      context(key, actor, "read").pipe(
        Effect.flatMap((ctx) => deps.journal.noteRead(ctx.target, noteId, ctx.principal)),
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
        Effect.flatMap((ctx) => deps.journal.noteAppend(ctx.target, input, ctx.principal)),
      ),
    noteUpdate: (key: string, noteId: string, input: Note.Update, actor: Actor) =>
      context(key, actor, "update").pipe(
        Effect.flatMap((ctx) => deps.journal.noteUpdate(ctx.target, noteId, input, ctx.principal)),
      ),
    noteDelete: (key: string, noteId: string, input: Note.Archive, actor: Actor) =>
      context(key, actor, "archive").pipe(
        Effect.flatMap((ctx) => deps.journal.noteDelete(ctx.target, noteId, input, ctx.principal)),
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
    return make({ journal, project, sessionProject, authorize: policy.authorize })
  }),
)
export const node = makeGlobalNode({
  service: Service,
  layer,
  deps: [Journal.node, Projects.node, Policy.node, Session.node, SessionStore.node, FSUtil.node],
})
export * as JournalAccess from "./access"
