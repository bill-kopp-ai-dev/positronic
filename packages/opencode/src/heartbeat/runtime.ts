import { Effect, Layer } from "effect"
import { Heartbeat } from "@positronic/heartbeat"
import { dispatch } from "./session-adapter"

export const layer = Layer.effectDiscard(Effect.gen(function* () {
  const heartbeat = yield* Heartbeat.Service
  yield* heartbeat.recover().pipe(Effect.orDie)
  yield* Effect.gen(function* () {
    while (true) {
      yield* heartbeat.due().pipe(
        Effect.flatMap((due) => Effect.forEach(due, dispatch, { concurrency: 2, discard: true })),
        Effect.catchCause((cause) => Effect.logError("heartbeat tick failed", { cause })),
      )
      yield* Effect.sleep("5 seconds")
    }
  }).pipe(Effect.forkScoped)
}))
