import { expect } from "bun:test"
import { NodeServices } from "@effect/platform-node"
import { Effect } from "effect"
import { Note } from "@positronic/journal"
import { TaskStore } from "../src/heartbeat/task-store"
import { MaintenanceDispatcher, type Authority, type Candidate, type Report } from "../src/positronic/journal/maintenance-dispatcher"
import { testEffect } from "./lib/effect"
import { tmpdirScoped } from "./fixture/fixture"

const it = testEffect(NodeServices.layer)
const config = { ...MaintenanceDispatcher.defaults, sessionIDs: ["ses_a"], delegation: ["cool" as const], maxBytes: 256 * 1024 }
const revision = "a".repeat(64)
function note(id: string, options: Partial<Note.Summary> = {}): Note.Summary {
  return { noteId: id, conceptId: `notes/${id}`, type: "JournalEntry:Agent", title: "private title", description: "private description",
    tags: [], generatedAt: "2025-01-01T00:00:00Z", status: "stable", lifecycle: "active", protected: false,
    archived: false, pendingReview: false, documentRevision: revision, ...options }
}
const fixture = Effect.gen(function* () {
  const home = yield* tmpdirScoped()
  const clock = { at: Date.parse("2026-10-15T12:00:00Z") }
  const tasks = new TaskStore(home, () => clock.at)
  const notes = [note("old-a"), note("old-b")]
  const applied = new Map<string, Note.Mutation>()
  const calls = { authorize: 0, apply: 0, read: 0, failReconcile: false, failedSource: "", unknown: new Set<string>(), connected: new Set<string>() }
  const authority: Authority = {
    list: () => Effect.succeed({ bundle: { id: "bundle", createdAt: 0, lastEntryAt: 0 }, items: notes, total: notes.length,
      generation: "g1", projectionStatus: { index: "current", memory: "synced" } }),
    read: (id) => Effect.sync(() => {
      calls.read++
      return { summary: notes.find((n) => n.noteId === id)!, document: "authorized document", body: "data",
        effectiveRights: { read: true, update: false, archive: false }, syncStatus: "synced" as const,
        projectionStatus: { index: "current" as const, memory: "synced" as const } }
    }),
    connections: (id) => Effect.succeed(calls.unknown.has(id) ? undefined : calls.connected.has(id) ? 1 : 0),
    apply: (candidate: Candidate) => Effect.sync(() => {
      calls.apply++
      const prior = applied.get(candidate.noteId)
      if (prior) return prior
      const result: Note.Mutation = { operationId: `op-${candidate.noteId}`, noteId: candidate.noteId, committed: true, state: "committed",
        documentRevision: "b".repeat(64), operationalRevision: 1, syncStatus: "synced", projectionStatus: { index: "current", memory: "synced" } }
      applied.set(candidate.noteId, result)
      const index = notes.findIndex((n) => n.noteId === candidate.noteId)
      notes[index] = { ...notes[index]!, lifecycle: "cold", documentRevision: result.documentRevision }
      return result
    }),
    reconcile: () => calls.failReconcile ? Effect.fail(Note.fail("io", "test-interruption")) : Effect.void,
  }
  const worker = (store = tasks) => MaintenanceDispatcher.make({ tasks: store, now: () => clock.at,
    authorize: (work) => {
      calls.authorize++
      return work.sourceSessionID === calls.failedSource ? Effect.fail(Note.fail("forbidden")) : Effect.succeed(authority)
    } })
  return { home, clock, tasks, notes, calls, worker, applied }
})

it.live("task cadence, independent weekly schedule, restart, and concurrent claims use the existing dispatch opportunity", () => Effect.gen(function* () {
  const f = yield* fixture
  expect(yield* f.worker().dispatch("ses_hb")).toEqual([
    { task: "memory-maintenance", state: "skipped" }, { task: "memory-compaction", state: "skipped" },
  ])
  expect(f.calls.authorize).toBe(0)
  yield* f.tasks.configure("memory-maintenance", { expectedRevision: 0, enabled: true, config: JSON.stringify(config) })
  yield* f.tasks.configure("memory-compaction", { expectedRevision: 0, enabled: true, config: JSON.stringify({ ...config, everyMs: 7 * 86400_000, delegation: ["compact"] }) })
  const claimed = yield* f.tasks.claimTask("memory-maintenance")
  expect(claimed).toBeDefined()
  expect((yield* f.worker().dispatch("ses_hb"))[0]!.state).toBe("skipped")
  yield* f.tasks.releaseTask("memory-maintenance", claimed!.token, f.clock.at, claimed!.revision)
  yield* f.worker().dispatch("ses_hb")
  expect((yield* f.tasks.get("memory-maintenance"))?.next_due_at).toBe(f.clock.at + config.everyMs)
  const count = f.calls.authorize
  expect((yield* f.worker(new TaskStore(f.home, () => f.clock.at)).dispatch("ses_hb")).every((r) => r.state === "skipped")).toBe(true)
  expect(f.calls.authorize).toBe(count)
  f.clock.at += 6 * 3600_000
  expect((yield* f.worker().dispatch("ses_hb"))[0]!.state).toBe("skipped")
  f.clock.at += 86400_000
  const result = yield* f.worker().dispatch("ses_hb")
  expect(result[0]!.state).toBe("succeeded")
  expect(result[1]!.state).toBe("skipped")
}))

it.live("dry-run precedes actions, action budget survives restart, and reconciliation failure preserves the frozen plan", () => Effect.gen(function* () {
  const f = yield* fixture
  yield* f.tasks.configure("memory-maintenance", { expectedRevision: 0, enabled: true, config: JSON.stringify({ ...config, maxActions: 1 }) })
  f.calls.failReconcile = true
  expect((yield* f.worker().dispatch("ses_hb"))[0]!.state).toBe("pending")
  expect(f.applied.size).toBe(1)
  const first = (yield* f.tasks.reports("memory-maintenance"))[0]!
  const plan = JSON.parse(first.report) as Report
  expect(plan.phase).toBe("dry-run")
  expect(plan.candidates.map((c) => c.action)).toEqual(["cool", "cool"])
  const read = f.calls.read
  f.calls.failReconcile = false
  expect((yield* f.worker(new TaskStore(f.home, () => f.clock.at)).dispatch("ses_hb"))[0]!.state).toBe("succeeded")
  expect(f.applied.size).toBe(2)
  expect(f.calls.apply).toBe(2)
  expect(f.calls.read).toBe(read)
  expect((yield* f.tasks.get("memory-maintenance"))?.next_due_at).toBeGreaterThan(f.clock.at)
}))

it.live("unknown, protected, connected and pending-review notes are spared; no delegation executes no action", () => Effect.gen(function* () {
  const f = yield* fixture
  f.notes.push(note("protected", { protected: true }), note("review", { pendingReview: true }), note("connected"))
  f.calls.unknown.add("old-a")
  f.calls.connected.add("connected")
  yield* f.tasks.configure("memory-maintenance", { expectedRevision: 0, enabled: true, config: JSON.stringify({ ...config, delegation: [] }) })
  yield* f.worker().dispatch("ses_hb")
  expect(f.calls.apply).toBe(0)
  const report = JSON.parse((yield* f.tasks.reports("memory-maintenance"))[0]!.report) as Report
  expect(report.unknown).toBe(1)
  expect(report.protected).toBe(1)
  expect(report.candidates).toMatchObject([{ noteId: "old-b", state: "denied" }])
  expect(report.retention).toBe("retain-all-until-policy")
}))

it.live("weekly compaction delegation persists pending-agent proposals without runtime factual writes", () => Effect.gen(function* () {
  const f = yield* fixture
  yield* f.tasks.configure("memory-compaction", { expectedRevision: 0, enabled: true,
    config: JSON.stringify({ ...config, everyMs: 7 * 86400_000, delegation: ["compact"] }) })
  expect((yield* f.worker().dispatch("ses_hb"))[1]!.state).toBe("succeeded")
  const report = JSON.parse((yield* f.tasks.reports("memory-compaction"))[0]!.report) as Report
  expect(report.candidates).toHaveLength(2)
  expect(report.candidates.every((candidate) => candidate.action === "compact" && candidate.state === "pending-agent")).toBe(true)
  expect(f.calls.apply).toBe(0)
}))

it.live("a denied source cannot starve other tasks or sources; changed config fences a live worker", () => Effect.gen(function* () {
  const f = yield* fixture
  f.calls.failedSource = "ses_a"
  yield* f.tasks.configure("memory-maintenance", { expectedRevision: 0, enabled: true,
    config: JSON.stringify({ ...config, sessionIDs: ["ses_a", "ses_b"], maxSources: 1 }) })
  yield* f.tasks.configure("memory-compaction", { expectedRevision: 0, enabled: true,
    config: JSON.stringify({ ...config, sessionIDs: ["ses_b"], everyMs: 7 * 86400_000, delegation: ["compact"] }) })
  const first = yield* f.worker().dispatch("ses_hb")
  expect(first[0]!.state).toBe("pending")
  expect(first[1]!.state).toBe("succeeded")
  f.clock.at += 6 * 3600_000
  yield* f.worker().dispatch("ses_hb")
  const reports = yield* f.tasks.reports("memory-maintenance")
  expect(reports.some((r) => r.destination === "ses_b")).toBe(true)
  const claim = yield* f.tasks.claimTask("memory-maintenance")
  yield* f.tasks.configure("memory-maintenance", { expectedRevision: 1, enabled: false, config: JSON.stringify(config) })
  expect(yield* f.tasks.validTask(claim!)).toBe(false)
  expect((yield* Effect.exit(f.tasks.report(claim!, "ses_b", "{}")))._tag).toBe("Failure")
}))

it.live("configuration validates numeric budgets, task ordering and CAS inside the transaction", () => Effect.gen(function* () {
  const f = yield* fixture
  expect(() => MaintenanceDispatcher.decode({ ...config, coldDays: NaN })).toThrow()
  expect(() => MaintenanceDispatcher.decode({ ...config, archiveDays: 90 })).toThrow()
  expect(() => MaintenanceDispatcher.decode({ ...config, maxActions: 1.2 })).toThrow()
  expect(() => MaintenanceDispatcher.decode({ ...config, sessionIDs: ["a", "a"] })).toThrow()
  yield* f.tasks.configure("memory-maintenance", { expectedRevision: 0, enabled: true, config: JSON.stringify(config) })
  expect((yield* Effect.exit(f.tasks.configure("journalize-dream", { expectedRevision: 0, enabled: true,
    config: JSON.stringify({ everyMs: 2 * 86400_000 }) })))._tag).toBe("Failure")
  expect((yield* Effect.exit(f.tasks.configure("memory-maintenance", { expectedRevision: 0, enabled: false, config: JSON.stringify(config) })))._tag).toBe("Failure")
}))
