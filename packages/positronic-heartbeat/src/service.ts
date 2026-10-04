import { Context, Effect, Layer } from "effect"
import { makeGlobalNode } from "@opencode-ai/core/effect/app-node"
import { Paths } from "@positronic/projects"
import { HeartbeatStore } from "./store"
import type { Definition, HeartbeatError, Run, SetInput, WithNextRun } from "./schema"

export interface Interface {
  /**
   * Creates or replaces the host-global heartbeat.
   * @capability experimental.positronic.heartbeat.set
   * @invoker operator
   * @input SetInput { everyMs, prompt }
   * @output WithNextRun
   * @example yield* heartbeat.set({ everyMs: 900000, prompt: "Check pending work" })
   * @adr 0019
   */
  readonly set: (input: SetInput) => Effect.Effect<WithNextRun, HeartbeatError>
  /**
   * Gets the global heartbeat, or undefined when absent.
   * @capability experimental.positronic.heartbeat.get
   * @invoker operator
   * @input none
   * @output WithNextRun | undefined
   * @example yield* heartbeat.get()
   * @adr 0019
   */
  readonly get: () => Effect.Effect<WithNextRun | undefined, HeartbeatError>
  /**
   * Pauses the heartbeat while preserving its definition.
   * @capability experimental.positronic.heartbeat.pause
   * @invoker operator
   * @input none
   * @output WithNextRun
   * @example yield* heartbeat.pause()
   * @adr 0019
   */
  readonly pause: () => Effect.Effect<WithNextRun, HeartbeatError>
  /**
   * Resumes the heartbeat with a new interval window.
   * @capability experimental.positronic.heartbeat.resume
   * @invoker operator
   * @input none
   * @output WithNextRun
   * @example yield* heartbeat.resume()
   * @adr 0019
   */
  readonly resume: () => Effect.Effect<WithNextRun, HeartbeatError>
  /**
   * Removes the global definition while preserving run history.
   * @capability experimental.positronic.heartbeat.clear
   * @invoker operator
   * @input none
   * @output boolean
   * @example yield* heartbeat.clear()
   * @adr 0019
   */
  readonly clear: () => Effect.Effect<boolean, HeartbeatError>
  /**
   * Lists recent global runs, including after the definition is cleared.
   * @capability experimental.positronic.heartbeat.history
   * @invoker operator
   * @input { limit?: number }
   * @output readonly Run[]
   * @example yield* heartbeat.history({ limit: 20 })
   * @adr 0019
   */
  readonly history: (input?: { limit?: number }) => Effect.Effect<readonly Run[], HeartbeatError>
  readonly executionSession: () => Effect.Effect<string | undefined, HeartbeatError>
  readonly setExecutionSession: (sessionID: string) => Effect.Effect<void, HeartbeatError>
  readonly due: (now?: number) => Effect.Effect<readonly Definition[], HeartbeatError>
  readonly claimDue: (now?: number) => Effect.Effect<Run | undefined, HeartbeatError>
  readonly markEntered: (runID: string) => Effect.Effect<boolean, HeartbeatError>
  readonly refundClaim: (runID: string) => Effect.Effect<void, HeartbeatError>
  readonly skipAndPauseDue: (now: number, detail: string, expectedRevision?: number) => Effect.Effect<void, HeartbeatError>
  readonly completeRun: (runID: string, status: "succeeded" | "failed" | "skipped", detail?: string) => Effect.Effect<Run, HeartbeatError>
  readonly recover: (now?: number) => Effect.Effect<void, HeartbeatError>
}

export class Service extends Context.Service<Service, Interface>()("@positronic/Heartbeat") {}

export const make = (paths: Paths.PositronicPaths, options?: { now?: () => number }): Interface => {
  const store = new HeartbeatStore({ home: paths.home, ...(options?.now ? { now: options.now } : {}) })
  return {
    set: store.set.bind(store), get: store.get.bind(store), pause: store.pause.bind(store),
    resume: store.resume.bind(store), clear: store.clear.bind(store), history: store.history.bind(store),
    executionSession: store.executionSession.bind(store), setExecutionSession: store.setExecutionSession.bind(store),
    due: store.due.bind(store), claimDue: store.claimDue.bind(store), markEntered: store.markEntered.bind(store),
    refundClaim: store.refundClaim.bind(store), skipAndPauseDue: store.skipAndPauseDue.bind(store),
    completeRun: store.completeRun.bind(store), recover: store.recover.bind(store),
  }
}

export const layer = Layer.succeed(Service, make(Paths.resolvePositronicPaths()))
export const node = makeGlobalNode({ service: Service, layer, deps: [] })
