export * as SystemContextExtension from "./extension"

import { Context, Effect, Layer, Scope } from "effect"
import { makeGlobalNode, makeLocationNode } from "../effect/app-node"
import { SystemContextRegistry } from "./registry"

export interface Interface {
  readonly install: (registry: SystemContextRegistry.Interface) => Effect.Effect<void, never, Scope.Scope>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/v2/SystemContextExtension") {}

const layer = Layer.succeed(Service, Service.of({ install: () => Effect.void }))

export const node = makeGlobalNode({ service: Service, layer, deps: [] })

const installLayer = Layer.effectDiscard(
  Effect.gen(function* () {
    const extension = yield* Service
    const registry = yield* SystemContextRegistry.Service
    yield* extension.install(registry)
  }),
)

export const installNode = makeLocationNode({
  name: "system-context-extension",
  layer: installLayer,
  deps: [node, SystemContextRegistry.node],
})
