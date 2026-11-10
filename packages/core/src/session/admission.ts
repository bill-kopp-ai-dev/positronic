export * as SessionAdmission from "./admission"

import { Context, Effect, Layer, Schema } from "effect"
import { makeGlobalNode } from "../effect/app-node"

/** A deployment barrier refuses new admissions while it is installed. */
export class Closed extends Schema.TaggedErrorClass<Closed>()("SessionAdmission.Closed", {
  reason: Schema.String,
}) {}

/** A distinct reservation, owned until the admitted operation has stopped. */
export interface Lease {
  /** Idempotently releases this reservation, not other work for the same session. */
  readonly release: Effect.Effect<void>
}

export interface Interface {
  /**
   * Reserves the right to admit work for a scope. Fails with Closed while a
   * deployment barrier is installed, so the caller must not persist anything.
   */
  readonly acquire: (scope: string) => Effect.Effect<Lease, Closed>
  /** Reports whether a barrier currently refuses new admissions. */
  readonly closed: Effect.Effect<boolean>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/v2/SessionAdmission") {}

/** Permissive default: admission is never refused and nothing is accounted. */
export const noopLayer = Layer.succeed(
  Service,
  Service.of({
    acquire: () => Effect.succeed({ release: Effect.void }),
    closed: Effect.succeed(false),
  }),
)

export const node = makeGlobalNode({ service: Service, layer: noopLayer, deps: [] })
