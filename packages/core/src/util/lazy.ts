import { Cause, Duration, Effect, Exit, Option } from "effect"

export function lazy<T>(fn: () => T) {
  let value: T | undefined
  let loaded = false

  return (): T => {
    if (loaded) return value as T
    loaded = true
    value = fn()
    return value as T
  }
}

/**
 * Acquire a resource once for the scope that owns it. Concurrent callers share
 * a single acquisition, and a failed acquisition is not retained: the next call
 * retries instead of replaying a rejected result forever.
 */
export function acquire<A, E, R>(effect: Effect.Effect<A, E, R>) {
  return Effect.gen(function* () {
    const [get, invalidate] = yield* Effect.cachedInvalidateWithTTL(effect, Duration.infinity)
    return (): Effect.Effect<A, E, R> =>
      Effect.suspend(() =>
        Effect.exit(get).pipe(
          Effect.flatMap((exit) => {
            if (Exit.isSuccess(exit)) return Effect.succeed(exit.value)
            const failure = Cause.findErrorOption(exit.cause)
            return Effect.andThen(
              invalidate,
              Option.isSome(failure) ? Effect.fail(failure.value) : Effect.failCause(exit.cause),
            )
          }),
        ),
      )
  })
}
