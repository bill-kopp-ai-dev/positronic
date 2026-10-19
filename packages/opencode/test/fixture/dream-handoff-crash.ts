import { Effect } from "effect"
import { MemoryGraph } from "@positronic/memory-graphify"
import { TaskStore } from "../../src/heartbeat/task-store"
import { GlobalStorage } from "../../src/positronic/memory/global-storage"
import { GlobalGraphOperations } from "../../src/positronic/memory/global-graph-operations"
const [home, point] = process.argv.slice(2)
const storage = new GlobalStorage({ home: home! }, { backend: "sqlite" })
const tasks = new TaskStore(home!)
const operations = new GlobalGraphOperations(storage, tasks, {
  fault: (seen) => {
    if (seen === point) process.exit(74)
  },
})
await Effect.runPromise(
  Effect.gen(function* () {
    const settings = yield* storage.settings()
    const op = yield* operations.submit({
      version: 3,
      target: "global",
      action: "create",
      idempotencyKey: crypto.randomUUID(),
      expectedRevision: (yield* storage.manifest()).revision,
      sourceFingerprint: MemoryGraph.fingerprint(settings.sources),
      budget: settings.budget,
    })
    yield* operations.execute(op.id, {
      sources: () => Effect.succeed([]),
      load: () => Effect.succeed(undefined),
      current: () => Effect.succeed(true),
      process: () => Effect.void,
      authorize: () => Effect.void,
    })
  }),
)
