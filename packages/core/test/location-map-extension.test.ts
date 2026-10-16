import { expect } from "bun:test"
import { Context, Effect, Layer, Ref } from "effect"
import { makeGlobalNode } from "../src/effect/app-node"
import { LocationServiceMap, buildLocationServiceMap } from "../src/location-services"
import { Location } from "../src/location"
import { AbsolutePath } from "../src/schema"
import { SystemContextExtension } from "../src/system-context/extension"
import { SystemContextRegistry } from "../src/system-context/registry"
import { tmpdir } from "./fixture/tmpdir"
import { testEffect } from "./lib/effect"

const observed = Ref.makeUnsafe<Context.Service.Shape<typeof LocationServiceMap.Service> | undefined>(undefined)
const extension = makeGlobalNode({
  service: SystemContextExtension.Service,
  layer: Layer.effect(
    SystemContextExtension.Service,
    Effect.gen(function* () {
      const locations = yield* LocationServiceMap.Service
      yield* Ref.set(observed, locations)
      return SystemContextExtension.Service.of({ install: () => Effect.void })
    }),
  ),
  deps: [LocationServiceMap.node],
})
const it = testEffect(buildLocationServiceMap([[SystemContextExtension.node, extension]]))
it.live("global extensions resolve the owning LocationServiceMap without recursive/unbound maps", () =>
  Effect.gen(function* () {
    const directory = yield* Effect.acquireRelease(
      Effect.promise(() => tmpdir()),
      (dir) => Effect.promise(() => dir[Symbol.asyncDispose]()),
    )
    const locations = yield* LocationServiceMap.Service
    const location = Location.Ref.make({ directory: AbsolutePath.make(directory.path) })
    yield* locations.contextEffect(location)
    expect(yield* Ref.get(observed)).toBe(locations)
    const registry = yield* SystemContextRegistry.Service.pipe(Effect.provide(locations.get(location)))
    expect(registry).toBeDefined()
  }),
)
