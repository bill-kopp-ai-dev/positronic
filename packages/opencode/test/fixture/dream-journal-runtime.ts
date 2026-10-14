import { Database } from "bun:sqlite"
import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { Effect } from "effect"
import { Paths, Projects } from "@positronic/projects"
import { Heartbeat } from "@positronic/heartbeat"
import { Journal } from "@positronic/journal"
import { AppRuntime } from "../../src/effect/app-runtime"
import { InstanceStore } from "../../src/project/instance-store"
import { Session } from "../../src/session/session"
import { DreamJournal } from "../../src/positronic/journal/dream-journal"
import { DreamJournalDispatcher } from "../../src/positronic/journal/dream-dispatcher"
import { dispatch } from "../../src/heartbeat/global-adapter"
import { MemoryRuntime } from "../../src/positronic/memory/runtime"
import { TaskStore } from "../../src/heartbeat/task-store"
import { JOURNAL_TASK } from "../../src/positronic/memory/global-graph-operations"
import { MemoryDurability } from "@positronic/memory-graphify/durability"
import { operation, publish, operator } from "./dream-journal"

const home = Paths.resolvePositronicPaths().home
await mkdir(home, { recursive: true, mode: 0o700 })
const result = await AppRuntime.runPromise(
  Effect.gen(function* () {
    const instances = yield* InstanceStore.Service
    return yield* instances.provide(
      { directory: home },
      Effect.gen(function* () {
        const sessions = yield* Session.Service
        const projects = yield* Projects.Service
        const heartbeat = yield* Heartbeat.Service
        const writer = yield* DreamJournal.Service
        const journal = yield* Journal.Service
        const memory = yield* MemoryRuntime.Storage
        const project = yield* projects.create({
          name: "dream-journal-fixture",
          trust: "full",
          git: { enabled: false },
        })
        const a = yield* instances.provide(
          { directory: project.projectRoot },
          sessions.create({ title: "Private project source" }),
        )
        const b = yield* sessions.create({ title: "Global source" })
        const definition = yield* heartbeat.set({ everyMs: 60_000, prompt: "Check only configured priorities." })
        const tasks = new TaskStore(home)
        const op = operation(Date.now(), {
          sources: [
            { id: a.id, projectKey: project.projectKey, title: "Private project source", revision: "1" },
            { id: b.id, title: "Global source", revision: "1" },
          ],
          processed: 2,
        })
        const storage = yield* memory.global()
        yield* MemoryDurability.writeJSON(storage.path("operations", `${op.id}.json`), {
          ...op,
          completionID: undefined,
        })
        const config = { ...DreamJournalDispatcher.defaults, everyMs: 60_000, sessionIDs: [a.id, b.id] }
        yield* writer.configure({
          expectedRevision: 0,
          enabled: true,
          backfill: "available",
          acknowledgement: "JOURNALIZE DREAM",
          config,
        })
        // Repeating available backfill with a worker upgrade preserves the original completion and note key.
        yield* writer.configure({
          expectedRevision: 1,
          enabled: true,
          backfill: "available",
          acknowledgement: "JOURNALIZE DREAM",
          config: { ...config, workerVersion: 2 },
        })
        const due = () =>
          Effect.sync(() => {
            const db = new Database(join(home, "heartbeats/heartbeats.sqlite"))
            using close = { [Symbol.dispose]: () => db.close() }
            db.exec("UPDATE heartbeat_global_state SET next_run_at=0")
            const taskdb = new Database(tasks.path)
            using taskclose = { [Symbol.dispose]: () => taskdb.close() }
            taskdb.exec("UPDATE heartbeat_tasks SET next_due_at=0")
          })
        yield* due()
        yield* dispatch(definition.heartbeat)
        const firstSession = yield* heartbeat.executionSession()
        const firstHistory = yield* heartbeat.history()
        const projectNotes = yield* journal.noteList(
          {
            key: project.projectKey,
            projectKey: project.projectKey,
            projectRoot: project.projectRoot,
            displayName: "Fixture",
          },
          {},
          operator,
        )
        const globalNotes = yield* journal.noteList({ key: "global", displayName: "Global" }, {}, operator)
        yield* sessions.setArchived({ sessionID: b.id, time: Date.now() })
        yield* publish(
          tasks,
          operation(Date.now(), { sources: [{ id: b.id, title: "Archived source", revision: "2" }] }),
        )
        yield* due()
        yield* dispatch(definition.heartbeat)
        return {
          projectCount: projectNotes.total,
          globalCount: globalNotes.total,
          afterRevocation: (yield* journal.noteList({ key: "global", displayName: "Global" }, {}, operator)).total,
          reusedSession: firstSession === (yield* heartbeat.executionSession()),
          firstStatus: firstHistory[0]?.status,
          history: (yield* heartbeat.history()).map((run) => run.status),
          preservedDefinition:
            JSON.stringify((yield* heartbeat.get())?.heartbeat) === JSON.stringify(definition.heartbeat),
          dreamEnabled: (yield* storage.settings()).dreamEnabled,
          task: (yield* writer.status()).jobs,
        }
      }),
    )
  }),
)
console.log(JSON.stringify(result))
await AppRuntime.dispose()
