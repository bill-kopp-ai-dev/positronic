import { Context, Effect, Layer } from "effect"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { makeGlobalNode } from "@opencode-ai/core/effect/app-node"
import { Paths, Projects } from "@positronic/projects"
import * as JournalPaths from "./paths"
import {
  AppendInput,
  JournalEntry,
  JournalError,
  JournalFilter,
  JournalHeader,
  JournalSummary,
} from "./schema"
import { MarkdownJournalStore } from "./markdown-store"

export interface Interface {
  readonly read: (
    projectKeyOrName: string,
    filter?: JournalFilter,
  ) => Effect.Effect<readonly JournalEntry[], JournalError, FSUtil.Service | Projects.Service>
  readonly append: (
    projectKeyOrName: string,
    input: AppendInput,
  ) => Effect.Effect<JournalHeader, JournalError, FSUtil.Service | Projects.Service>
  readonly header: (
    projectKeyOrName: string,
  ) => Effect.Effect<JournalHeader, JournalError, FSUtil.Service | Projects.Service>
  readonly markdown: (
    projectKeyOrName: string,
  ) => Effect.Effect<string, JournalError, FSUtil.Service | Projects.Service>
  readonly list: (
    projectKeyOrName: string,
  ) => Effect.Effect<readonly JournalSummary[], JournalError, FSUtil.Service | Projects.Service>
}

export class Service extends Context.Service<Service, Interface>()("@positronic/Journal") {}

export const make = (paths: Paths.PositronicPaths): MarkdownJournalStore =>
  new MarkdownJournalStore({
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
        return {
          projectRoot: summary.projectRoot,
          displayName: summary.displayName,
          projectKey: summary.projectKey,
        }
      }),
  })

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