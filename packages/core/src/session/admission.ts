export * as SessionAdmission from "./admission"

import { Context, Effect, Layer, Schema } from "effect"
import { LayerNode } from "../effect/layer-node"
import { Node } from "../effect/app-node"

/** A deployment barrier refuses new admissions while it is installed. */
export class Closed extends Schema.TaggedErrorClass<Closed>()("SessionAdmission.Closed", {
  reason: Schema.String,
}) {}

export interface Interface {
  /**
   * Reserves the right to admit work for a scope. Fails with Closed while a
   * deployment barrier is installed, so the caller must not persist anything.
   */
  readonly acquire: (scope: string) => Effect.Effect<void, Closed>
  /** Releases the reservation held for a scope. Releasing an unknown scope is a no-op. */
  readonly release: (scope: string) => Effect.Effect<void>
  /** Reports whether a barrier currently refuses new admissions. */
  readonly closed: Effect.Effect<boolean>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/v2/SessionAdmission") {}

/** Permissive default: admission is never refused and nothing is accounted. */
export const noopLayer = Layer.succeed(
  Service,
  Service.of({
    acquire: () => Effect.void,
    release: () => Effect.void,
    closed: Effect.succeed(false),
  }),
)

export const node = LayerNode.unbound(Service, Node.tags.values.global)
