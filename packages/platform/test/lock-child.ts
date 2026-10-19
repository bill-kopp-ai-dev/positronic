import { Effect } from "effect"
import { FileLock } from "@opencode-ai/core/file-lock"

await Effect.runPromise(
  FileLock.withLock(
    process.argv[2]!,
    "storage.lock",
    Effect.gen(function* () {
      process.stdout.write("locked\n")
      yield* Effect.never
    }),
  ),
)
