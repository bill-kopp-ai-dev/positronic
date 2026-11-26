import { Context, Effect, Layer } from "effect"
import { makeGlobalNode } from "@positronic/runtime/app-node"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { Paths, Projects } from "@positronic/projects"
import {
  Goal,
  GoalContinuation,
  GoalError,
  GoalEvidence,
  GoalLimits,
  GoalLimitsUpdate,
  GoalReviewReceipt,
  GoalUsage,
} from "./schema"
import { GoalStore } from "./store"
import type { CreateInput } from "./store"

export interface CreateGoalInput {
  readonly sessionID: string
  /**
   * Optional. When omitted, the create falls back to the unique open
   * project (singleton semantics). When multiple projects are open or
   * none is open, the call fails with `GoalError{reason:'invalid-input'}`
   * so the operator can disambiguate explicitly.
   */
  readonly projectKeyOrName?: string
  readonly objective: string
  readonly limits?: Partial<GoalLimits>
  readonly continuation?: GoalContinuation
}

export interface Interface {
  /**
   * Creates the sole non-terminal goal allowed for a session.
   *
   * @capability experimental.positronic.goal.create
   * @invoker operator
   * @input CreateGoalInput { sessionID, projectKeyOrName, objective, limits? }
   * @output Goal
   * @example const goal = yield* goals.create({ sessionID: "ses_123", projectKeyOrName: "demo", objective: "Ship the release." })
   * @adr 0009
   */
  readonly create: (input: CreateGoalInput) => Effect.Effect<Goal, GoalError, FSUtil.Service | Projects.Service>
  /**
   * Reads a session goal without changing its lifecycle or budget.
   *
   * @capability experimental.positronic.goal.read
   * @invoker agent, system
   * @input { sessionID: string }
   * @output Goal | undefined
   * @example const goal = yield* goals.read("ses_123")
   * @adr 0009
   */
  readonly read: (sessionID: string) => Effect.Effect<Goal | undefined, GoalError>
  /** Session ids with a goal shard. Does not decode the shards. */
  readonly sessions: () => Effect.Effect<readonly string[], GoalError>
  /**
   * Replaces the objective and optionally the budget of a non-terminal session goal.
   *
   * @capability experimental.positronic.goal.edit
   * @invoker operator
   * @input { sessionID: string, objective: string, budget?: GoalLimitsUpdate }
   * @output Goal
   * @example const goal = yield* goals.edit("ses_123", "Ship the verified release.")
   * @adr 0009
   */
  readonly edit: (
    sessionID: string,
    objective: string,
    budget?: GoalLimitsUpdate,
    continuation?: GoalContinuation,
  ) => Effect.Effect<Goal, GoalError>
  /** Updates the configurable turn and token ceilings for a non-terminal goal. */
  readonly updateLimits: (sessionID: string, limits: GoalLimitsUpdate) => Effect.Effect<Goal, GoalError>
  /**
   * Pauses an active goal with an optional operator reason.
   *
   * @capability experimental.positronic.goal.pause
   * @invoker operator
   * @input { sessionID: string, reason?: string }
   * @output Goal
   * @example const goal = yield* goals.pause("ses_123", "Waiting for approval.")
   * @adr 0009
   */
  readonly pause: (sessionID: string, reason?: string) => Effect.Effect<Goal, GoalError>
  /**
   * Resumes a paused, blocked, or budget-limited goal.
   *
   * @capability experimental.positronic.goal.resume
   * @invoker operator
   * @input { sessionID: string }
   * @output Goal
   * @example const goal = yield* goals.resume("ses_123")
   * @adr 0009
   */
  readonly resume: (sessionID: string) => Effect.Effect<Goal, GoalError>
  /**
   * Deletes a session goal shard.
   *
   * @capability experimental.positronic.goal.clear
   * @invoker operator
   * @input { sessionID: string }
   * @output boolean
   * @example const removed = yield* goals.clear("ses_123")
   * @adr 0009
   */
  readonly clear: (sessionID: string) => Effect.Effect<boolean, GoalError>
  /**
   * Completes an active goal only when structured evidence satisfies every criterion.
   *
   * @capability experimental.positronic.goal.complete
   * @invoker agent
   * @input { sessionID: string, evidence: GoalEvidence }
   * @output Goal
   * @example const goal = yield* goals.complete("ses_123", evidence)
   * @adr 0009
   */
  readonly complete: (sessionID: string, evidence: GoalEvidence) => Effect.Effect<Goal, GoalError>
  /**
   * Marks an active goal blocked with a concrete external reason.
   *
   * @capability experimental.positronic.goal.block
   * @invoker agent
   * @input { sessionID: string, reason: string }
   * @output Goal
   * @example const goal = yield* goals.block("ses_123", "The deployment window is closed.")
   * @adr 0009
   */
  readonly block: (sessionID: string, reason: string) => Effect.Effect<Goal, GoalError>
  readonly recordUsage: (sessionID: string, usage: GoalUsage) => Effect.Effect<Goal, GoalError>
  /** Applies the stored turn, token, and duration ceilings without adding usage. */
  readonly enforceBudget: (sessionID: string) => Effect.Effect<Goal, GoalError>
  /** Updates the stagnation stamp. The same stamp does not change the revision. */
  readonly noteStall: (sessionID: string, stamp: string, advance: boolean) => Effect.Effect<Goal, GoalError>
  /** Sets continuation opt-in. The same value does not change the revision. Resume never calls this. */
  readonly setContinuation: (sessionID: string, continuation: GoalContinuation) => Effect.Effect<Goal, GoalError>
  /** Records a structured decision for the current revision. Invalid input is not a continuation. */
  readonly recordDecision: (sessionID: string, input: unknown) => Effect.Effect<GoalReviewReceipt, GoalError>
  /** Advances the review receipt for the current revision. The same receipt reconciles. */
  readonly saveReview: (sessionID: string, input: unknown) => Effect.Effect<GoalReviewReceipt, GoalError>
  readonly context: (sessionID: string) => Effect.Effect<string | undefined, GoalError>
}

export class Service extends Context.Service<Service, Interface>()("@positronic/Goal") {}

export const make = (paths: Paths.PositronicPaths): Interface => {
  const store = new GoalStore({ home: paths.home })
  return {
    create: Effect.fn("Goal.create")(function* (input: CreateGoalInput) {
      const projects = yield* Projects.Service
      const projectKeyOrName = yield* resolveProjectKeyOrName(input.projectKeyOrName, projects).pipe(
        Effect.mapError((cause) => new GoalError({ reason: "invalid-input", message: message(cause) })),
      )
      const project = yield* projects.info(projectKeyOrName).pipe(
        Effect.mapError((cause) => new GoalError({ reason: "invalid-input", message: message(cause) })),
      )
      const create: CreateInput = {
        sessionID: input.sessionID,
        projectKey: project.projectKey,
        projectPath: project.projectRoot,
        displayName: project.displayName,
        objective: input.objective,
        ...(input.limits ? { limits: input.limits } : {}),
        ...(input.continuation !== undefined ? { continuation: input.continuation } : {}),
      }
      return yield* store.create(create)
    }),
    read: store.read.bind(store),
    sessions: () => store.listSessionIDs(),
    edit: (sessionID, objective, budget, continuation) => store.edit(sessionID, objective, budget, continuation),
    updateLimits: store.updateLimits.bind(store),
    pause: store.pause.bind(store),
    resume: store.resume.bind(store),
    clear: store.clear.bind(store),
    complete: store.complete.bind(store),
    block: store.block.bind(store),
    recordUsage: store.recordUsage.bind(store),
    enforceBudget: store.enforceBudget.bind(store),
    noteStall: store.noteStall.bind(store),
    setContinuation: store.setContinuation.bind(store),
    recordDecision: store.recordDecision.bind(store),
    saveReview: store.saveReview.bind(store),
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

/**
 * Resolve the `projectKeyOrName` argument for `create`. When the
 * caller already supplied a value, return it unchanged. When omitted,
 * fall back to the unique open project (singleton semantics). Fails
 * with `string` when 0 or >1 projects are open so the operator
 * disambiguates explicitly.
 *
 * The caller wraps this failure in `GoalError{reason:'invalid-input'}`
 * for HTTP/CLI consistency; the raw `string` lets the wrapping site
 * preserve a meaningful message.
 */
const resolveProjectKeyOrName = (
  explicit: string | undefined,
  projects: Projects.Interface,
): Effect.Effect<string, string> => {
  if (explicit !== undefined && explicit.trim() !== "") {
    return Effect.succeed(explicit.trim())
  }
  return Effect.gen(function* () {
    const opened = yield* projects.opened()
    if (opened.length === 1) {
      return opened[0].projectKey
    }
    if (opened.length === 0) {
      return yield* Effect.fail("no open project; open one with `/project-open <name>` before creating a goal")
    }
    return yield* Effect.fail(`${opened.length} projects are open; specify projectKeyOrName explicitly`)
  })
}

export * from "./paths"
export * from "./schema"
export * from "./store"
