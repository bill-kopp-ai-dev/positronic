import { Context, Effect, Layer, Scope } from "effect"
import { LayerNode } from "./effect/layer-node"
import { Node } from "./effect/app-node"
import { Location } from "./location"
import type { LocationError, LocationServices } from "./location-services"

export interface Interface {
  readonly get: (ref: Location.Ref) => Layer.Layer<LocationServices, LocationError>
  readonly contextEffect: (
    ref: Location.Ref,
  ) => Effect.Effect<Context.Context<LocationServices>, LocationError, Scope.Scope>
  readonly invalidateDirectory: (directory: string) => Effect.Effect<void>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/example/LocationServiceMap") {
  static get(ref: Location.Ref) {
    return Layer.unwrap(Effect.map(Service, (locations) => locations.get(ref)))
  }
}

export const node = LayerNode.unbound(Service, Node.tags.values.global)

export * as LocationServiceMap from "./location-service-map"
