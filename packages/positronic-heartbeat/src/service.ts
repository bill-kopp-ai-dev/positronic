import { Context, Effect, Layer } from "effect"
import { makeGlobalNode } from "@opencode-ai/core/effect/app-node"
import { Paths } from "@positronic/projects"
import { HeartbeatStore } from "./store"
import type { Definition, HeartbeatError, Run, SetInput, WithNextRun } from "./schema"

export interface Interface {
  /**
   * Creates or replaces the heartbeat for a session.
   * @capability experimental.positronic.heartbeat.session.set
   * @invoker operator
   * @input SetInput { sessionID, directory, everyMs, prompt }
   * @output WithNextRun
   * @example yield* heartbeat.set({ sessionID, directory, everyMs: 900000, prompt: "Check CI" })
   * @adr 0019
   */
  readonly set: (input: SetInput) => Effect.Effect<WithNextRun, HeartbeatError>
  /**
   * Gets a session heartbeat, or undefined when absent.
   * @capability experimental.positronic.heartbeat.session.get
   * @invoker operator
   * @input sessionID
   * @output WithNextRun | undefined
   * @example yield* heartbeat.get(sessionID)
   * @adr 0019
   */
  readonly get: (sessionID: string) => Effect.Effect<WithNextRun | undefined, HeartbeatError>
  /**
   * Pauses a heartbeat while preserving its definition.
   * @capability experimental.positronic.heartbeat.session.pause
   * @invoker operator
   * @input sessionID
   * @output WithNextRun
   * @example yield* heartbeat.pause(sessionID)
   * @adr 0019
   */
  readonly pause: (sessionID: string) => Effect.Effect<WithNextRun, HeartbeatError>
  /**
   * Resumes a heartbeat with a new interval window.
   * @capability experimental.positronic.heartbeat.session.resume
   * @invoker operator
   * @input sessionID
   * @output WithNextRun
   * @example yield* heartbeat.resume(sessionID)
   * @adr 0019
   */
  readonly resume: (sessionID: string) => Effect.Effect<WithNextRun, HeartbeatError>
  /**
   * Removes a definition while preserving run history.
   * @capability experimental.positronic.heartbeat.session.clear
   * @invoker operator
   * @input sessionID
   * @output boolean
   * @example yield* heartbeat.clear(sessionID)
   * @adr 0019
   */
  readonly clear: (sessionID: string) => Effect.Effect<boolean, HeartbeatError>
  /**
   * Lists recent runs, including after a definition is cleared.
   * @capability experimental.positronic.heartbeat.session.history
   * @invoker operator
   * @input { sessionID, limit? }
   * @output readonly Run[]
   * @example yield* heartbeat.history({ sessionID, limit: 20 })
   * @adr 0019
   */
  readonly history: (input: { sessionID: string; limit?: number }) => Effect.Effect<readonly Run[], HeartbeatError>
  readonly due: (now?: number) => Effect.Effect<readonly Definition[], HeartbeatError>
  readonly claimDue: (sessionID: string, now?: number) => Effect.Effect<Run | undefined, HeartbeatError>
  readonly markEntered: (runID: string) => Effect.Effect<boolean, HeartbeatError>
  readonly refundClaim: (runID: string) => Effect.Effect<void, HeartbeatError>
  readonly skipAndPauseDue: (sessionID: string, now: number, detail: string, expectedRevision?: number) => Effect.Effect<void, HeartbeatError>
  readonly completeRun: (runID: string, status: "succeeded" | "failed" | "skipped", detail?: string) => Effect.Effect<Run, HeartbeatError>
  readonly recover: (now?: number) => Effect.Effect<void, HeartbeatError>
}

export class Service extends Context.Service<Service, Interface>()("@positronic/Heartbeat") {}

export const make = (paths: Paths.PositronicPaths, options?: { now?: () => number }): Interface => {
  const store = new HeartbeatStore({ home: paths.home, ...(options?.now ? { now: options.now } : {}) })
  return {
    set: store.set.bind(store), get: store.get.bind(store), pause: store.pause.bind(store),
    resume: store.resume.bind(store), clear: store.clear.bind(store), history: store.history.bind(store),
    due: store.due.bind(store), claimDue: store.claimDue.bind(store), markEntered: store.markEntered.bind(store),
    refundClaim: store.refundClaim.bind(store), skipAndPauseDue: store.skipAndPauseDue.bind(store),
    completeRun: store.completeRun.bind(store), recover: store.recover.bind(store),
  }
}

export const layer = Layer.succeed(Service, make(Paths.resolvePositronicPaths()))
export const node = makeGlobalNode({ service: Service, layer, deps: [] })
