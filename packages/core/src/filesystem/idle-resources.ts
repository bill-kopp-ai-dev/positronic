import { Context, Deferred, Duration, Effect, Exit, Fiber, Layer, Scope, Semaphore } from "effect"
import { makeGlobalNode } from "../effect/app-node"

type Entry = {
  readonly scope: Scope.Closeable
  refs: number
  wake?: Deferred.Deferred<void>
}

export function make(options: { capacity: number; ttl: Duration.Input }) {
  return Effect.gen(function* () {
    const owner = yield* Scope.Scope
    const mutex = yield* Semaphore.make(1)
    const idle = new Map<Entry, Effect.Effect<void>>()

    // Each handle belongs to one Location layer generation and captures its
    // effective dependencies. The shared cache holds only idle generations.
    const resource = <A, E>(load: Effect.Effect<A, E, Scope.Scope>) =>
      Effect.gen(function* () {
        let current: (Entry & { fiber: Fiber.Fiber<A, E>; state: { failed: boolean } }) | undefined
        let closed = false

        const remove = (entry: Entry) =>
          Effect.gen(function* () {
            idle.delete(entry)
            if (entry.wake) yield* Deferred.succeed(entry.wake, undefined)
            if (current === entry) current = undefined
            yield* Scope.close(entry.scope, Exit.void)
          })

        yield* Effect.addFinalizer(() =>
          mutex.withPermit(
            Effect.suspend(() => {
              closed = true
              return current ? remove(current) : Effect.void
            }),
          ),
        )

        return Effect.acquireRelease(
          mutex.withPermit(
            Effect.gen(function* () {
              if (closed) return yield* Effect.interrupt
              if (current) {
                const entry = current
                entry.refs++
                idle.delete(entry)
                if (entry.wake) yield* Deferred.succeed(entry.wake, undefined)
                entry.wake = undefined
                return entry
              }
              const scope = yield* Scope.make()
              const state = { failed: false }
              // A cancelled borrower does not cancel a load shared by other
              // borrowers. Closing the resource scope cancels it instead.
              const fiber = yield* Effect.forkIn(scope)(
                Scope.provide(load, scope).pipe(
                  Effect.onExit((exit) =>
                    Effect.sync(() => {
                      state.failed = Exit.isFailure(exit)
                    }),
                  ),
                  Effect.interruptible,
                ),
              )
              const entry = { scope, fiber, state, refs: 1, wake: undefined }
              current = entry
              return entry
            }),
          ),
          (entry) =>
            mutex.withPermit(
              Effect.gen(function* () {
                if (--entry.refs !== 0 || current !== entry) return
                if (entry.state.failed) return yield* remove(entry)
                const wake = yield* Deferred.make<void>()
                entry.wake = wake
                idle.set(entry, remove(entry))
                if (idle.size > options.capacity) {
                  yield* idle.values().next().value ?? Effect.void
                }
                if (current !== entry) return
                yield* Effect.raceFirst(Effect.sleep(options.ttl), Deferred.await(wake)).pipe(
                  Effect.andThen(
                    mutex.withPermit(
                      Effect.suspend(() => (entry.wake === wake && idle.has(entry) ? remove(entry) : Effect.void)).pipe(
                        Effect.uninterruptible,
                      ),
                    ),
                  ),
                  Effect.interruptible,
                  Effect.forkIn(owner),
                )
              }),
            ),
        ).pipe(Effect.flatMap((entry) => Fiber.join(entry.fiber)))
      })

    return { resource }
  })
}

export class Service extends Context.Service<Service, Effect.Success<ReturnType<typeof make>>>()(
  "@opencode/FileSystem/IdleResources",
) {}

export const defaults = { capacity: 16, ttl: "2 minutes" } as const
export const layer = Layer.effect(Service, make(defaults))
export const node = makeGlobalNode({ service: Service, layer, deps: [] })

export * as IdleResources from "./idle-resources"
