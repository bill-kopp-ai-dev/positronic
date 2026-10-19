import { Effect } from "effect"
import { FileLock } from "@positronic/platform/file-lock"
import { MemoryGraphError } from "./schema"
export function withLock<A, E, R>(root: string, name: string, effect: Effect.Effect<A, E, R>, attempts = 100) {
  return FileLock.withLock(root, name, effect, attempts).pipe(
    Effect.mapError((error) =>
      error instanceof FileLock.Error ? new MemoryGraphError({ reason: error.reason, message: error.message }) : error,
    ),
  )
}

export * as MemoryLock from "./lock"
