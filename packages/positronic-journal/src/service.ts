import { Context, Effect, Layer } from "effect"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { makeGlobalNode } from "@opencode-ai/core/effect/app-node"
import { Paths, Projects } from "@positronic/projects"
import * as JournalPaths from "./paths"
import { AppendInput, JournalEntry, JournalError, JournalFilter, JournalHeader, JournalSummary } from "./schema"
import { MarkdownJournalStore } from "./markdown-store"
import { BundleJournalStore } from "./bundle-store"
import { join } from "node:path"

export interface Interface
  extends Pick<
    BundleJournalStore,
    | "request"
    | "noteRead"
    | "noteList"
    | "noteSearch"
    | "noteIndex"
    | "noteAppend"
    | "noteUpdate"
    | "noteDelete"
    | "operation"
  > {
  /**
   * Reads journal entries for a project, optionally filtering by time, author, or topic.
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
   * Appends a validated entry to the project's durable Markdown journal.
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
   * Reads only the durable journal header for a project.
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
   * Returns the canonical Markdown representation of a project's journal.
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
   * Lists lightweight journal entry summaries without returning entry bodies.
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

export const make = (paths: Paths.PositronicPaths) => {
  const notes = new BundleJournalStore({ home: paths.home })
  const legacy = new MarkdownJournalStore({
    paths,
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
