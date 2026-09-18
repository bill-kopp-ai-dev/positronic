import { Context, Effect, Layer } from "effect"
import { makeGlobalNode } from "@opencode-ai/core/effect/app-node"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { Paths, Projects } from "@positronic/projects"
import { Goal, GoalError, GoalEvidence, GoalLimits, GoalUsage } from "./schema"
import { GoalStore } from "./store"
import type { CreateInput } from "./store"

export interface CreateGoalInput {
  readonly sessionID: string
  readonly projectKeyOrName: string
  readonly objective: string
  readonly limits?: Partial<GoalLimits>
}

export interface Interface {
  readonly create: (input: CreateGoalInput) => Effect.Effect<Goal, GoalError, FSUtil.Service | Projects.Service>
  readonly read: (sessionID: string) => Effect.Effect<Goal | undefined, GoalError>
  readonly edit: (sessionID: string, objective: string) => Effect.Effect<Goal, GoalError>
  readonly pause: (sessionID: string, reason?: string) => Effect.Effect<Goal, GoalError>
  readonly resume: (sessionID: string) => Effect.Effect<Goal, GoalError>
  readonly clear: (sessionID: string) => Effect.Effect<boolean, GoalError>
  readonly complete: (sessionID: string, evidence: GoalEvidence) => Effect.Effect<Goal, GoalError>
  readonly block: (sessionID: string, reason: string) => Effect.Effect<Goal, GoalError>
  readonly recordUsage: (sessionID: string, usage: GoalUsage) => Effect.Effect<Goal, GoalError>
  readonly context: (sessionID: string) => Effect.Effect<string | undefined, GoalError>
}

export class Service extends Context.Service<Service, Interface>()("@positronic/Goal") {}

export const make = (paths: Paths.PositronicPaths): Interface => {
  const store = new GoalStore({ home: paths.home })
  return {
    create: Effect.fn("Goal.create")(function* (input: CreateGoalInput) {
      const projects = yield* Projects.Service
      const project = yield* projects.info(input.projectKeyOrName).pipe(
        Effect.mapError((cause) => new GoalError({ reason: "invalid-input", message: message(cause) })),
      )
      const create: CreateInput = {
        sessionID: input.sessionID,
        projectKey: project.projectKey,
        projectPath: project.projectRoot,
        displayName: project.displayName,
        objective: input.objective,
        ...(input.limits ? { limits: input.limits } : {}),
      }
      return yield* store.create(create)
    }),
    read: store.read.bind(store),
    edit: store.edit.bind(store),
    pause: store.pause.bind(store),
    resume: store.resume.bind(store),
    clear: store.clear.bind(store),
    complete: store.complete.bind(store),
    block: store.block.bind(store),
    recordUsage: store.recordUsage.bind(store),
    context: store.context.bind(store),
  }
}

export const makeLayer = (paths: Paths.PositronicPaths): Layer.Layer<Service> => Layer.succeed(Service, make(paths))

export const layer = makeLayer(Paths.resolvePositronicPaths())

export const node = makeGlobalNode({
  service: Service,
  layer: layer as Layer.Layer<Service, never, never>,
  deps: [Projects.node],
})

function message(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

export * from "./paths"
export * from "./schema"
export * from "./store"
