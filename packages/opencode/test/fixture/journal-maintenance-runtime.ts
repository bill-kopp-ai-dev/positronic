import { mkdir, writeFile } from "node:fs/promises"
import { Database } from "bun:sqlite"
import { join } from "node:path"
import { Effect } from "effect"
import { Paths } from "@positronic/projects"
import { Heartbeat } from "@positronic/heartbeat"
import { Journal, JournalOutbox, type Note } from "@positronic/journal"
import { AppRuntime } from "../../src/effect/app-runtime"
import { InstanceStore } from "../../src/project/instance-store"
import { Session } from "../../src/session/session"
import { MemoryRuntime } from "../../src/positronic/memory/runtime"
import { MemoryAccess } from "../../src/positronic/memory/access"
import { JournalMaintenanceRuntime } from "../../src/positronic/journal/maintenance-runtime"
import { MaintenanceDispatcher } from "../../src/positronic/journal/maintenance-dispatcher"
import { TaskStore } from "../../src/heartbeat/task-store"
import { dispatch } from "../../src/heartbeat/global-adapter"

const paths = Paths.resolvePositronicPaths()
await mkdir(paths.home, { recursive: true, mode: 0o700 })
await writeFile(join(paths.home, "policy.json"), JSON.stringify({ trust: "full" }), { mode: 0o600 })
const result = await AppRuntime.runPromise(Effect.gen(function* () {
  const instances = yield* InstanceStore.Service
  return yield* instances.provide({ directory: paths.home }, Effect.gen(function* () {
    const sessions = yield* Session.Service
    const heartbeat = yield* Heartbeat.Service
    const service = yield* JournalMaintenanceRuntime.Service
    const memory = yield* MemoryAccess.Service
    const storage = yield* (yield* MemoryRuntime.Storage).global()
    yield* storage.createEmpty((yield* storage.manifest()).revision)
    const journal = yield* Journal.Service
    const source = yield* sessions.create({ title: "private maintenance source" })
    const principal: Note.Principal = { id: `session:${source.id}`, invoker: "agent", sessionID: source.id,
      read: true, provenance: true, append: true, update: false, archive: false, authorizationRevision: "fixture" }
    const old = Journal.make(paths, { now: () => Date.parse("2025-01-01T00:00:00Z"), enabled: () => true })
    const target = { key: "global", displayName: "Global" }
    const request = yield* old.request(target, principal)
    const note = yield* old.noteAppend(target, { requestId: request.requestId, ifAbsent: true,
      input: { type: "JournalEntry:Agent", body: "SECRET_MAINTENANCE_NOTE", title: "SECRET_MAINTENANCE_TITLE" } }, principal)
    const description = yield* old.noteSource(target, note.noteId, principal)
    const outbox = new JournalOutbox.Outbox(join(paths.home, "journal-state/outbox.sqlite"))
    const queued = yield* Effect.promise(() => outbox.enqueue({ source: description, authorizationRevision: "fixture" }))
    const committed = yield* memory.journalCommit(description, { invoker: "runtime", sessionID: source.id })
    outbox.markSent(queued.id, committed.evidenceID)
    outbox.markPublished(queued.id)
    const definition = yield* heartbeat.set({ everyMs: 6 * 3600_000, prompt: "Only configured global priorities." })
    const config = { ...MaintenanceDispatcher.defaults, sessionIDs: [source.id], delegation: ["cool" as const] }
    const noConsent = yield* service.configure({ task: "memory-maintenance", expectedRevision: 0, enabled: true, config }).pipe(Effect.exit)
    yield* service.configure({ task: "memory-maintenance", expectedRevision: 0, enabled: true, config, acknowledgement: "MEMORY MAINTENANCE" })
    const before = yield* service.status()
    // Advance only the fixture's deadline; retain the real six-hour definition.
    const due = new Database(join(paths.home, "heartbeats/heartbeats.sqlite"))
    due.exec("UPDATE heartbeat_global_state SET next_run_at=0")
    due.close()
    yield* dispatch(definition.heartbeat)
    const internal = yield* heartbeat.executionSession()
    const detail = yield* journal.noteRead(target, note.noteId, principal)
    const reports = yield* new TaskStore(paths.home).reports("memory-maintenance")
    const report = JSON.parse(reports[0]!.report)
    const status = yield* service.status()
    const unchanged = JSON.stringify((yield* heartbeat.get())!.heartbeat) === JSON.stringify(definition.heartbeat)
    const notDue = yield* service.dispatch(internal!)
    return {
      consentRequired: noConsent._tag === "Failure", lifecycle: detail.summary.lifecycle,
      heartbeatEveryMs: before.tasks[0]!.heartbeatEveryMs,
      effectiveMinimumMs: before.tasks[0]!.effectiveMinimumMs,
      report: { phase: report.phase, state: report.candidates[0]?.state },
      preservedDefinition: unchanged, notDue: notDue[0]!.state,
      nextDuePersisted: status.tasks[0]!.nextDueAt! > Date.now(),
      retracted: !outbox.publishedSources().has(`${description.sourceId}:${description.sourceRevision}`),
      heartbeatStatus: (yield* heartbeat.history())[0]?.status,
    }
  }))
}))
console.log(JSON.stringify(result))
await AppRuntime.dispose()
