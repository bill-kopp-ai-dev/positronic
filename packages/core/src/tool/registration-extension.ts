export * as ToolRegistrationExtension from "./registration-extension"

import { Context, Effect, Layer, Scope } from "effect"
import { makeLocationNode } from "../effect/app-node"
import { Tools } from "./tools"

export interface Interface {
  readonly install: (registrar: Tools.Interface) => Effect.Effect<Effect.Effect<void>, never, Scope.Scope>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/v2/ToolRegistrationExtension") {}

export const node = makeLocationNode({
  service: Service,
  layer: Layer.succeed(Service, Service.of({ install: () => Effect.succeed(Effect.void) })),
  deps: [],
})
