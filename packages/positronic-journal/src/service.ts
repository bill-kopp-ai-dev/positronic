import { Context, Effect, Layer } from "effect"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { makeGlobalNode } from "@opencode-ai/core/effect/app-node"
import { Paths, Projects } from "@positronic/projects"
import * as JournalPaths from "./paths"
import { AppendInput, JournalEntry, JournalError, JournalFilter, JournalHeader, JournalSummary } from "./schema"
import { MarkdownJournalStore } from "./markdown-store"
import { BundleJournalStore, type Options } from "./bundle-store"
import { join } from "node:path"

export interface Interface {
  /**
   * Reads the exact authorized OKF document and CAS revision; content and provenance grants are both required.
   * Private OKF primitive; operational callers must resolve target and principal through JournalAccess.
   *
   * @capability experimental.positronic.project.journal.note.read
   * @invoker operator, agent
   * @input { target: Note.Target, noteId: string, principal: Note.Principal }
   * @output Note.Detail
   * @example const note = yield* journal.noteRead(target, noteId, principal)
   * @adr 0023
   */
  readonly noteRead: BundleJournalStore["noteRead"]
  /**
   * Lists authorized summaries with bounded pagination; counts and cursors exclude hidden notes.
   * Private OKF primitive; operational callers must resolve target and principal through JournalAccess.
   *
   * @capability experimental.positronic.project.journal.note.list
   * @invoker operator, agent
   * @input { target: Note.Target, filter: Note.Filter, principal: Note.Principal }
   * @output Note.Page
   * @example const page = yield* journal.noteList(target, { limit: 10 }, principal)
   * @adr 0023
   */
  readonly noteList: BundleJournalStore["noteList"]
  /**
   * Searches authorized note content with bounded pagination and current grants.
   * Private OKF primitive; operational callers must resolve target and principal through JournalAccess.
   *
   * @capability experimental.positronic.project.journal.note.search
   * @invoker operator, agent
   * @input { target: Note.Target, filter: Note.Filter, principal: Note.Principal }
   * @output Note.Page
   * @example const page = yield* journal.noteSearch(target, { text: "deploy" }, principal)
   * @adr 0023
   */
  readonly noteSearch: BundleJournalStore["noteSearch"]
  /**
   * Commits one agent-authored OKF note with a signed request handle. Origin and generated metadata are server-owned; Memory remains pending.
   * Private OKF primitive; operational callers must resolve target and principal through JournalAccess.
   *
   * @capability experimental.positronic.project.journal.note.append
   * @invoker agent
   * @input { target: Note.Target, input: Note.Append, principal: Note.Principal }
   * @output Note.Mutation
   * @example const result = yield* journal.noteAppend(target, { requestId, ifAbsent: true, input }, principal)
   * @adr 0023
   */
  readonly noteAppend: BundleJournalStore["noteAppend"]
  /**
   * Replaces factual content with exact document CAS. Protection, lifecycle, origin and verification are not input fields.
   * Private OKF primitive; operational callers must resolve target and principal through JournalAccess.
   *
   * @capability experimental.positronic.project.journal.note.update
   * @invoker agent
   * @input { target: Note.Target, noteId: string, input: Note.Update, principal: Note.Principal }
   * @output Note.Mutation
   * @example const result = yield* journal.noteUpdate(target, noteId, { requestId, expectedRevision, input }, principal)
   * @adr 0023
   */
  readonly noteUpdate: BundleJournalStore["noteUpdate"]
  /**
   * Archives an unprotected note using exact CAS; preserves the logical identity and historical document. HTTP and CLI call this operation archive; no purge occurs.
   * Private OKF primitive; operational callers must resolve target and principal through JournalAccess.
   *
   * @capability experimental.positronic.project.journal.note.delete
   * @invoker operator
   * @input { target: Note.Target, noteId: string, input: Note.Archive, principal: Note.Principal }
   * @output Note.Mutation
   * @example const result = yield* journal.noteDelete(target, noteId, { requestId, expectedRevision, reason: "retire" }, principal)
   * @adr 0023
   */
  readonly noteDelete: BundleJournalStore["noteDelete"]
  /**
   * Renders a bounded Markdown index from authorized summaries, with continuation when required.
   * Private OKF primitive; operational callers must resolve target and principal through JournalAccess.
   *
   * @capability experimental.positronic.project.journal.note.index
   * @invoker operator, agent
   * @input { target: Note.Target, filter: Note.Filter, principal: Note.Principal }
   * @output Note.Index
   * @example const index = yield* journal.noteIndex(target, { limit: 10 }, principal)
   * @adr 0023
   */
  readonly noteIndex: BundleJournalStore["noteIndex"]
  /**
   * Issues a signed handle bound to target and principal with a 30-day lifetime. Reuse the same handle after uncertain commits.
   * Private OKF primitive; operational callers must resolve target and principal through JournalAccess.
   *
   * @capability experimental.positronic.project.journal.note.request
   * @invoker operator, agent
   * @input { target: Note.Target, principal: Note.Principal }
   * @output Note.Handle
   * @example const handle = yield* journal.request(target, principal)
   * @adr 0023
   */
  readonly request: BundleJournalStore["request"]
  /**
   * Inspects an operation owned by the currently authorized principal. Callers use exactly one operation reference.
   * Private OKF primitive; operational callers must resolve target and principal through JournalAccess.
   *
   * @capability experimental.positronic.project.journal.note.operation
   * @invoker operator, agent
   * @input { target: Note.Target, query: { operationId?: string, requestId?: string }, principal: Note.Principal }
   * @output Note.Mutation
   * @example const result = yield* journal.operation(target, { requestId }, principal)
   * @adr 0023
   */
  readonly operation: BundleJournalStore["operation"]
  /**
   * Legacy internal read until G2, optionally filtering by time, author, or topic. Refuses active OKF bundles.
   *
   * @capability experimental.positronic.project.journal.read
   * @invoker operator, agent
   * @input { projectKeyOrName: string, filter?: JournalFilter }
   * @output readonly JournalEntry[]
   * @example const entries = yield* journal.read("demo", { topic: "deploy" })
   * @adr 0008
   */
  readonly read: (
    projectKeyOrName: string,
    filter?: JournalFilter,
  ) => Effect.Effect<readonly JournalEntry[], JournalError, FSUtil.Service | Projects.Service>
  /**
   * Legacy internal append until G2. Accepts v1 author input only on legacy targets; refuses active OKF bundles.
   * Operational OKF writes must use JournalAccess and agent-only noteAppend.
   *
   * @capability experimental.positronic.project.journal.append
   * @invoker operator
   * @input { projectKeyOrName: string, input: AppendInput }
   * @output JournalHeader
   * @example const header = yield* journal.append("demo", { author: "operator", body: "Deployment verified." })
   * @adr 0008
   */
  readonly append: (
    projectKeyOrName: string,
    input: AppendInput,
  ) => Effect.Effect<JournalHeader, JournalError, FSUtil.Service | Projects.Service>
  /**
   * Legacy internal header read until G2. Refuses active OKF bundles.
   *
   * @capability experimental.positronic.project.journal.header
   * @invoker operator, agent
   * @input { projectKeyOrName: string }
   * @output JournalHeader
   * @example const header = yield* journal.header("demo")
   * @adr 0008
   */
  readonly header: (
    projectKeyOrName: string,
  ) => Effect.Effect<JournalHeader, JournalError, FSUtil.Service | Projects.Service>
  /**
   * Legacy internal Markdown read until G2. Refuses active OKF bundles.
   *
   * @capability experimental.positronic.project.journal.markdown
   * @invoker operator, agent
   * @input { projectKeyOrName: string }
   * @output string
   * @example const markdown = yield* journal.markdown("demo")
   * @adr 0008
   */
  readonly markdown: (
    projectKeyOrName: string,
  ) => Effect.Effect<string, JournalError, FSUtil.Service | Projects.Service>
  /**
   * Legacy internal summary list until G2. Refuses active OKF bundles.
   *
   * @capability experimental.positronic.project.journal.list
   * @invoker operator, agent
   * @input { projectKeyOrName: string }
   * @output readonly JournalSummary[]
   * @example const entries = yield* journal.list("demo")
   * @adr 0008
   */
  readonly list: (
    projectKeyOrName: string,
  ) => Effect.Effect<readonly JournalSummary[], JournalError, FSUtil.Service | Projects.Service>
}

export class Service extends Context.Service<Service, Interface>()("@positronic/Journal") {}

export const make = (paths: Paths.PositronicPaths, options: Pick<Options, "now" | "enabled" | "fault"> = {}) => {
  const notes = new BundleJournalStore({ home: paths.home, ...options })
  const legacy = new MarkdownJournalStore({
    paths,
    now: options.now,
    projectResolver: (projectKeyOrName) =>
      Effect.gen(function* () {
        const projects = yield* Projects.Service
        const summary = yield* projects.info(projectKeyOrName).pipe(
          Effect.mapError(
            (cause): JournalError =>
              new JournalError({
                reason: "io",
                message: cause instanceof Error ? cause.message : String(cause),
              }),
          ),
        )
        if (
          yield* Effect.promise(() =>
            Bun.file(join(JournalPaths.operationalPath(paths.home, summary.projectKey), "state.json")).exists(),
          )
        )
          return yield* new JournalError({
            reason: "invalid-input",
            message: "OKF bundle active; use journal note commands",
          })
        return {
          projectRoot: summary.projectRoot,
          displayName: summary.displayName,
          projectKey: summary.projectKey,
        }
      }),
  })
  return Object.assign(legacy, {
    request: notes.request.bind(notes),
    noteRead: notes.noteRead.bind(notes),
    noteList: notes.noteList.bind(notes),
    noteSearch: notes.noteSearch.bind(notes),
    noteIndex: notes.noteIndex.bind(notes),
    noteAppend: notes.noteAppend.bind(notes),
    noteUpdate: notes.noteUpdate.bind(notes),
    noteDelete: notes.noteDelete.bind(notes),
    operation: notes.operation.bind(notes),
  })
}

export const makeLayer = (
  paths: Paths.PositronicPaths,
): Layer.Layer<Service, never, FSUtil.Service | Projects.Service> =>
  Layer.succeed(Service, make(paths) as unknown as Interface)

export const layer: Layer.Layer<Service, never, FSUtil.Service | Projects.Service> = makeLayer(
  Paths.resolvePositronicPaths(),
)

export const node = makeGlobalNode({
  service: Service,
  layer: layer as Layer.Layer<Service, never, never>,
  deps: [FSUtil.node, Projects.node],
})

export * from "./paths"
export * from "./schema"
export * from "./markdown-store"
export * from "./index-sqlite"
