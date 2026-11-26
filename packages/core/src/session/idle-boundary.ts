export * as SessionIdleBoundary from "./idle-boundary"

import { Context, Effect, Layer } from "effect"
import { makeLocationNode } from "../effect/app-node"
import type { SessionExecutionOrigin } from "./execution-origin"
import type { SessionSchema } from "./schema"

/**
 * Called once a drain has no pending steer or queue and before idle is published.
 * Returning true means this drain should select the input the hook just admitted.
 * The default admits nothing. Grants stay out of this input.
 */
export interface Observation {
  readonly sessionID: SessionSchema.ID
  readonly origin?: SessionExecutionOrigin.ContextValue
}

export interface Interface {
  readonly observe: (input: Observation) => Effect.Effect<boolean>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/v2/SessionIdleBoundary") {}

export const empty = Layer.succeed(
  Service,
  Service.of({
    observe: () => Effect.succeed(false),
  }),
)

export const node = makeLocationNode({
  service: Service,
  layer: empty,
  deps: [],
})
