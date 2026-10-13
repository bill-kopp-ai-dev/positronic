import { Context, Effect, Layer } from "effect"
import { makeGlobalNode } from "@opencode-ai/core/effect/app-node"
import { MemoryGraph } from "@positronic/memory-graphify"
import { Dream } from "@/dream"
import { type Suggestion } from "./dream-store"
import { type Actor } from "./access"
import { operationStatus, type OperationStatus } from "./navigator"
export interface Interface {
  /**
   * Reads global durable progress after revalidating the operation's source permissions.
   * @capability experimental.positronic.dream.run.get
   * @invoker operator
   * @input operationID, Actor
   * @output global OperationStatus (without inventory or worker identity)
   * @example yield* review.get(operationID, actor)
   * @adr 0022
   */
  readonly get: (id: string, actor: Actor) => Effect.Effect<OperationStatus, MemoryGraph.MemoryGraphError>
  readonly status: (actor: Actor) => Effect.Effect<Dream.DreamStatus, MemoryGraph.MemoryGraphError>
  /**
   * Lists bounded global history; private source inventories remain internal.
   * @capability experimental.positronic.dream.runs
   * @invoker operator
   * @input Actor
   * @output readonly global OperationStatus[]
   * @example yield* review.runs(actor)
   * @adr 0022
   */
  readonly runs: (actor: Actor) => Effect.Effect<readonly OperationStatus[], MemoryGraph.MemoryGraphError>
  readonly suggestions: (actor: Actor) => Effect.Effect<readonly Suggestion[], MemoryGraph.MemoryGraphError>
  readonly resolve: (
    id: string,
    input: { expectedRevision: string; action: "accept" | "reject"; content?: string; acknowledgeGlobal?: boolean },
    actor: Actor,
  ) => Effect.Effect<Suggestion, MemoryGraph.MemoryGraphError>
}
export class Service extends Context.Service<Service, Interface>()("@positronic/DreamReview") {}
const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const dream = yield* Dream.Service
    return Service.of({
      status: dream.status,
      runs: dream.runs,
      get: (id, actor) => dream.operation(id, actor).pipe(Effect.map(operationStatus)),
      suggestions: (actor) => dream.navigatorStatus(actor).pipe(Effect.as([])),
      resolve: () =>
        Effect.fail(
          new MemoryGraph.MemoryGraphError({
            reason: "invalid-input",
            message: "legacy promotion contract retired; review Dream proposals in Skill Workshop",
          }),
        ),
    })
  }),
)
export const node = makeGlobalNode({ service: Service, layer, deps: [Dream.node] })
export * as DreamReview from "./dream-review"
