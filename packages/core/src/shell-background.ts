export * as ShellBackground from "./shell-background"

import { Context, Effect, Layer, SynchronizedRef } from "effect"
import { makeGlobalNode } from "./effect/app-node"

export interface Interface {
  readonly enabled: Effect.Effect<boolean>
  readonly set: (enabled: boolean) => Effect.Effect<void>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/v2/ShellBackground") {}

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const flag = yield* SynchronizedRef.make(true)
    return Service.of({
      enabled: SynchronizedRef.get(flag),
      set: (enabled) => SynchronizedRef.set(flag, enabled),
    })
  }),
)

/** Opt-in background wait. Starts enabled. `set(false)` sends new bash calls back to the killing timeout. */
export const node = makeGlobalNode({ service: Service, layer, deps: [] })
