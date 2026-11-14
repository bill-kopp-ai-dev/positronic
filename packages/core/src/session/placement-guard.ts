export * as SessionPlacementGuard from "./placement-guard"

import { Context, Effect, Layer } from "effect"
import { makeGlobalNode } from "../effect/app-node"
import { KeyedMutex } from "../effect/keyed-mutex"
import { SessionSchema } from "./schema"

export interface Interface {
  readonly withLock: <A, E, R>(
    sessionID: SessionSchema.ID,
    effect: Effect.Effect<A, E, R>,
  ) => Effect.Effect<A, E, R>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/v2/SessionPlacementGuard") {}

const layer = Layer.sync(Service, () => {
  const mutex = KeyedMutex.makeUnsafe<SessionSchema.ID>()
  return Service.of({ withLock: (sessionID, effect) => mutex.withLock(sessionID)(effect) })
})

export const node = makeGlobalNode({ service: Service, layer, deps: [] })
