import { expect } from "bun:test"
import { NodeServices } from "@effect/platform-node"
import { mkdir, stat, unlink, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { Effect, Schema } from "effect"
import { DreamSnapshot, Note } from "@positronic/journal"
import { Database } from "bun:sqlite"
import { MemoryGraph } from "@positronic/memory-graphify"
import { TaskStore, LIMITS } from "../src/heartbeat/task-store"
import { JOURNAL_TASK } from "../src/positronic/memory/global-graph-operations"
import { DreamJournalDispatcher } from "../src/positronic/journal/dream-dispatcher"
import { testEffect } from "./lib/effect"
import { tmpdirScoped } from "./fixture/fixture"
import { runtime, operation, publish, operator } from "./fixture/dream-journal"

const it = testEffect(NodeServices.layer)
const config = { ...DreamJournalDispatcher.defaults, everyMs: 60_000, sessionIDs: ["ses_a", "ses_b"] }
const fixture = Effect.gen(function* () {
  const home = yield* tmpdirScoped()
  const clock = { at: Date.now() }
  const value = runtime(home, () => clock.at)
  yield* value.tasks.configure(JOURNAL_TASK, { expectedRevision: 0, enabled: true, config: JSON.stringify(config) })
  return { ...value, home, clock }
})
it.live(
  "journalize-dream preserves destination ACLs, omits private aggregates, and advances only committed checkpoints",
  () =>
    Effect.gen(function* () {
      const f = yield* fixture
      const op = operation(f.clock.at, {
        sources: [
          { id: "ses_a", projectKey: "A", title: "A", revision: "1" },
          { id: "ses_b", projectKey: "B", title: "SECRET_OTHER_SOURCE", revision: "2" },
        ],
        processed: 2,
        batches: 987,
        analysisCalls: 988,
        state: "partial",
        resumable: true,
        result: undefined,
        error: "SECRET_ERROR",
        errorCode: "interrupted",
      })
      yield* publish(f.tasks, op)
      const result = yield* f.worker.dispatch("ses_hb")
      expect(result).toMatchObject({ state: "succeeded", committed: 2 })
      for (const key of ["A", "B"]) {
        const target = { key, projectKey: key, projectRoot: join(f.home, "projects", key), displayName: key }
        const page = yield* f.journal.noteList(target, {}, operator)
        expect(page.items).toHaveLength(1)
        const detail = yield* f.journal.noteRead(target, page.items[0]!.noteId, operator)
        expect(detail.document).toContain("process:positronic-dream-journal")
        expect(detail.body).toContain("does not establish graph publication")
        expect(detail.body).toContain("unavailable for this access class")
        expect(detail.body).not.toMatch(/SECRET|Batches: 987|analysis calls: 988/)
        expect(detail.summary.type).toBe("JournalEntry:DreamSystem")
        const other = {
          ...operator,
          invoker: "agent" as const,
          id: "other",
          sessionID: key === "A" ? "ses_b" : "ses_a",
        }
        expect((yield* f.journal.noteList(target, {}, other)).total).toBe(0)
      }
      expect((yield* f.journal.noteList({ key: "global", displayName: "Global" }, {}, operator)).total).toBe(0)
      expect(yield* f.operations.completions()).toEqual([])
      const checkpoint = new Database(f.tasks.path, { readonly: true })
      using close = { [Symbol.dispose]: () => checkpoint.close() }
      expect(checkpoint.query("SELECT source_key FROM heartbeat_task_checkpoints ORDER BY source_key").all()).toEqual([
        { source_key: "ses_a" },
        { source_key: "ses_b" },
      ])
      expect((yield* Effect.promise(() => stat(f.tasks.path))).mode & 0o777).toBe(0o600)
    }),
)
it.live(
  "all 105 completions between ticks survive bounded batches and restart; publication order ignores createdAt",
  () =>
    Effect.gen(function* () {
      const f = yield* fixture
      for (let i = 0; i < 105; i++)
        yield* publish(f.tasks, operation(f.clock.at - i * 2000, { sources: [], processed: 0, result: "no-sources" }))
      const first = yield* f.operations.completions({ limit: 100 })
      expect(first).toHaveLength(100)
      expect(first.map((item) => item.sequence)).toEqual(Array.from({ length: 100 }, (_, i) => i + 1))
      expect(Date.parse(first[0]!.operation.createdAt)).toBeGreaterThan(Date.parse(first[99]!.operation.createdAt))
      for (let tick = 0; tick < 6; tick++) {
        const current = runtime(f.home, () => f.clock.at)
        const result = yield* current.worker.dispatch("ses_hb")
        expect(result.skipped).toBeLessThanOrEqual(20)
        f.clock.at += 60_000
      }
      expect(yield* f.operations.completions()).toEqual([])
      const status = yield* f.tasks.status(JOURNAL_TASK)
      expect(status.backlog).toEqual([{ state: "acknowledged", count: 105, bytes: 0 }])
      expect(status.jobs).toEqual([{ state: "skipped", count: 105 }])
    }),
)
it.live(
  "crash after real append recovers canonical commit with the same request and no duplicate, including after handle lifetime",
  () =>
    Effect.gen(function* () {
      const f = yield* fixture
      const op = operation(f.clock.at)
      yield* publish(f.tasks, op)
      const child = Bun.spawn(
        [
          process.execPath,
          join(import.meta.dir, "fixture/dream-journal-crash.ts"),
          f.home,
          String(f.clock.at),
          "appended",
        ],
        { stdout: "pipe", stderr: "pipe" },
      )
      expect(yield* Effect.promise(() => child.exited)).toBe(73)
      const before = yield* f.tasks.jobs(JOURNAL_TASK, op.completionID!)
      expect(before[0]?.state).toBe("claimed")
      const target = { key: "global", displayName: "Global" }
      expect((yield* f.journal.noteList(target, {}, operator)).total).toBe(1)
      f.clock.at += Note.LIMITS.requestLifetimeMs + 60_000
      const restarted = runtime(f.home, () => f.clock.at)
      yield* restarted.tasks.configure(JOURNAL_TASK, {
        expectedRevision: 1,
        enabled: true,
        config: JSON.stringify({ ...config, workerVersion: 2 }),
      })
      expect(yield* restarted.worker.dispatch("ses_hb2")).toMatchObject({ state: "succeeded", committed: 1 })
      expect((yield* restarted.journal.noteList(target, {}, operator)).total).toBe(1)
      const after = yield* restarted.tasks.jobs(JOURNAL_TASK, op.completionID!)
      expect(after[0]).toMatchObject({
        state: "committed",
        request_id: before[0]!.request_id,
        reason: "recovered-commit",
      })
      expect(yield* restarted.operations.completions()).toEqual([])
    }),
)
it.live(
  "revocation between preparation and publication suspends without fallback and does not starve other destinations",
  () =>
    Effect.gen(function* () {
      const f = yield* fixture
      const op = operation(f.clock.at, {
        sources: [
          { id: "ses_a", title: "A", revision: "1" },
          { id: "ses_b", title: "B", revision: "1" },
        ],
        processed: 2,
      })
      yield* publish(f.tasks, op)
      let once = false
      const revoked = runtime(
        f.home,
        () => f.clock.at,
        (point) => {
          if (point !== "prepared" || once) return
          once = true
          const db = new Database(f.tasks.path)
          using close = { [Symbol.dispose]: () => db.close() }
          // Revoke the task's authority after preparation, before the store publication barrier.
          db.prepare("UPDATE heartbeat_tasks SET revision=revision+1 WHERE id=?").run(JOURNAL_TASK)
        },
      )
      expect((yield* revoked.worker.dispatch("ses_hb").pipe(Effect.result))._tag).toBe("Failure")
      expect((yield* f.journal.noteList({ key: "global", displayName: "Global" }, {}, operator)).total).toBe(0)
      const jobs = yield* f.tasks.jobs(JOURNAL_TASK, op.completionID!)
      expect(jobs[0]?.state).toBe("suspended")
      f.clock.at += 60_000
      yield* Effect.promise(() => writeFile(join(f.home, "deny-ses_a"), "revoked"))
      expect(yield* f.worker.dispatch("ses_hb")).toMatchObject({ committed: 1, suspended: 1 })
      const page = yield* f.journal.noteList({ key: "global", displayName: "Global" }, {}, operator)
      expect(page.total).toBe(1)
      expect(
        (yield* f.journal.noteRead({ key: "global", displayName: "Global" }, page.items[0]!.noteId, operator)).body,
      ).toContain("session:ses_b")
      expect(
        (yield* f.tasks.jobs(JOURNAL_TASK, op.completionID!)).find((job) => job.source_key === "ses_a")?.principal_id,
      ).toBe("process:positronic-dream-journal:ses_a")
    }),
)
it.live(
  "queue reserves capacity before admission, fences live claims, and rejects acknowledgement with missing destinations",
  () =>
    Effect.gen(function* () {
      const f = yield* fixture
      const reserved = []
      for (let i = 0; i < LIMITS.bytes / LIMITS.payload; i++) {
        const op = operation(f.clock.at)
        reserved.push(op.completionID!)
        yield* f.tasks.reserve(JOURNAL_TASK, op.completionID!, op.id, 1)
      }
      expect((yield* f.tasks.reserve(JOURNAL_TASK, "overflow", "overflow", 1).pipe(Effect.result))._tag).toBe("Failure")
      yield* f.tasks.releaseReservations(JOURNAL_TASK, [])
      const op = operation(f.clock.at)
      yield* publish(f.tasks, op)
      const task = (yield* f.tasks.claimTask(JOURNAL_TASK))!
      expect(yield* f.tasks.claimTask(JOURNAL_TASK)).toBeUndefined()
      const input = { sourceID: op.completionID!, sourceKey: "ses_a", destination: "a", principalID: "one" }
      const claim = (yield* f.tasks.claimJob(task, input))!
      expect(yield* f.tasks.claimJob(task, input)).toBeUndefined()
      expect((yield* f.tasks.claimJob(task, { ...input, principalID: "other" }).pipe(Effect.result))._tag).toBe(
        "Failure",
      )
      yield* f.tasks.complete(task, claim, "skipped", "fixture")
      expect((yield* f.tasks.acknowledge(JOURNAL_TASK, op.completionID!, 2).pipe(Effect.result))._tag).toBe("Failure")
      yield* f.tasks.acknowledge(JOURNAL_TASK, op.completionID!, 1)
      yield* f.tasks.releaseTask(JOURNAL_TASK, task.token, 0)
    }),
)

for (const point of ["reserved", "terminal", "handoff"] as const)
  it.live(`process death at ${point} recovers reservation/handoff without allocating a new completion`, () =>
    Effect.gen(function* () {
      const f = yield* fixture
      const child = Bun.spawn(
        [process.execPath, join(import.meta.dir, "fixture/dream-handoff-crash.ts"), f.home, point],
        { stdout: "pipe", stderr: "pipe" },
      )
      expect(yield* Effect.promise(() => child.exited)).toBe(74)
      yield* f.operations.recover()
      const first = yield* f.operations.completions()
      expect(first).toHaveLength(point === "reserved" ? 0 : 1)
      yield* f.operations.recover()
      expect(yield* f.operations.completions()).toEqual(first)
      const status = yield* f.tasks.status(JOURNAL_TASK)
      expect(status.backlog.some((item) => item.state === "reserved")).toBeFalse()
    }),
  )
it.live("partial/resume keeps both attempts and interrupted executions publish a partial completion", () =>
  Effect.gen(function* () {
    const f = yield* fixture
    const settings = yield* f.storage.settings()
    const sources = ["ses_a", "ses_b"].map((id) => ({
      id,
      title: id,
      transcript: "bounded source",
      revision: "1",
      origin: { resolution: "verified" as const },
    }))
    const deps = {
      sources: () => Effect.succeed(sources),
      load: (source: { id: string }) => Effect.succeed(sources.find((item) => item.id === source.id)),
      current: () => Effect.succeed(true),
      process: () => Effect.void,
      authorize: () => Effect.void,
    }
    const request = {
      version: 3 as const,
      target: "global" as const,
      action: "create" as const,
      idempotencyKey: "first",
      expectedRevision: (yield* f.storage.manifest()).revision,
      sourceFingerprint: MemoryGraph.fingerprint(settings.sources),
      budget: { ...settings.budget, maxAnalysisCalls: 1 },
    }
    const first = yield* f.operations.submit(request)
    expect((yield* f.operations.execute(first.id, deps)).state).toBe("partial")
    const partial = yield* f.operations.completions()
    const resumed = yield* f.operations.submit({
      ...request,
      idempotencyKey: "resume",
      resumeOperationID: first.id,
      budget: settings.budget,
    })
    expect(resumed.attempt).toBe(2)
    expect((yield* f.operations.execute(resumed.id, deps)).state).toBe("success")
    const all = yield* f.operations.completions()
    expect(all).toHaveLength(2)
    expect(all[0]).toEqual(partial[0])
    expect(all[0]!.id).not.toBe(all[1]!.id)
    expect(all.map((item) => item.attempt)).toEqual([1, 2])
    const update = yield* f.operations.submit({
      ...request,
      action: "update",
      idempotencyKey: "interrupted",
      expectedRevision: (yield* f.storage.manifest()).revision,
      budget: settings.budget,
    })
    expect(
      (yield* f.operations
        .execute(update.id, {
          ...deps,
          process: () => Effect.fail(new MemoryGraph.MemoryGraphError({ reason: "io", message: "private diagnostic" })),
        })
        .pipe(Effect.result))._tag,
    ).toBe("Failure")
    const interrupted = (yield* f.operations.completions()).at(-1)!
    expect(interrupted.operation).toMatchObject({ state: "partial", errorCode: "interrupted" })
    expect((yield* f.worker.dispatch("ses_hb")).committed).toBeGreaterThan(0)
  }),
)

it.live("a suspended first source cannot starve new destinations or later completions with a one-item budget",() => Effect.gen(function* () {
  const f = yield* fixture
  yield* f.tasks.configure(JOURNAL_TASK,{expectedRevision:1,enabled:true,config:JSON.stringify({...config,sessionIDs:["ses_a","ses_b","ses_c"],batchSize:1})})
  yield* Effect.promise(() => writeFile(join(f.home,"deny-ses_a"),"revoked"))
  const multi = operation(f.clock.at,{sources:["ses_a","ses_b","ses_c"].map((id) => ({id,title:id,revision:"1"})),processed:3})
  yield* publish(f.tasks,multi)
  expect((yield* f.worker.dispatch("ses_hb")).suspended).toBe(1)
  const newer = operation(f.clock.at,{sources:[{id:"ses_b",title:"new",revision:"2"}]})
  yield* publish(f.tasks,newer)
  for (let tick=0;tick<3;tick++) {
    f.clock.at += 60_000
    expect((yield* f.worker.dispatch("ses_hb")).committed).toBe(1)
  }
  expect((yield* f.journal.noteList({key:"global",displayName:"Global"},{},operator)).total).toBe(3)
  expect((yield* f.tasks.jobs(JOURNAL_TASK,multi.completionID!)).map((job) => job.state).toSorted()).toEqual(["committed","committed","suspended"])
  expect((yield* f.operations.completions()).map((item) => item.id)).toEqual([multi.completionID!])
  const denied = (yield* f.tasks.jobs(JOURNAL_TASK,multi.completionID!)).find((job) => job.source_key === "ses_a")!
  expect((yield* f.tasks.status(JOURNAL_TASK)).diagnostics[0]?.suspensionReason).toBeTruthy()
  yield* Effect.promise(() => unlink(join(f.home,"deny-ses_a")))
  f.clock.at += 60_000
  expect((yield* f.worker.dispatch("ses_hb")).committed).toBe(1)
  const recovered = (yield* f.tasks.jobs(JOURNAL_TASK,multi.completionID!)).find((job) => job.source_key === "ses_a")!
  expect(recovered.principal_id).toBe(denied.principal_id)
  expect(recovered.suspension_reason).toBe(denied.suspension_reason)
  expect((yield* f.worker.dispatch("ses_hb")).state).toBe("skipped")
}))
it.live("failed attempts produce sanitized snapshots while delete remains an operational skip",() => Effect.gen(function* () {
  const f = yield* fixture
  yield* publish(f.tasks,operation(f.clock.at,{state:"failed",result:undefined,error:"TOP_SECRET",errorCode:"private-error-code",resumable:false}))
  yield* publish(f.tasks,operation(f.clock.at,{action:"delete",result:"deleted"}))
  expect(yield* f.worker.dispatch("ses_hb")).toMatchObject({committed:1,skipped:1})
  const target = {key:"global",displayName:"Global"}
  const page = yield* f.journal.noteList(target,{},operator)
  expect(page.total).toBe(1)
  const detail = yield* f.journal.noteRead(target,page.items[0]!.noteId,operator)
  expect(detail.summary.tags).toContain("dream:failed")
  expect(detail.body).toContain("Diagnostic: unavailable")
  expect(detail.body).not.toMatch(/TOP_SECRET|private-error-code/)
}))

it.live("death after Journal intent retries the same non-commit only under fresh authorization",() => Effect.gen(function* () {
  const f = yield* fixture
  const op = operation(f.clock.at)
  yield* publish(f.tasks,op)
  const child = Bun.spawn([process.execPath,join(import.meta.dir,"fixture/dream-journal-crash.ts"),f.home,String(f.clock.at),"journal-intent"],{stdout:"pipe",stderr:"pipe"})
  expect(yield* Effect.promise(() => child.exited)).toBe(73)
  const target = {key:"global",displayName:"Global"}
  expect((yield* f.journal.noteList(target,{},operator)).total).toBe(0)
  const job = (yield* f.tasks.jobs(JOURNAL_TASK,op.completionID!))[0]!
  const state = JSON.parse(yield* Effect.promise(() => Bun.file(join(f.home,"journal-state/global/state.json")).text()))
  const original = state.operations[0]
  expect(original.result.state).toBe("interrupted")
  yield* Effect.promise(() => writeFile(join(f.home,"deny-ses_a"),"revoked"))
  f.clock.at += 60_000
  expect((yield* f.worker.dispatch("ses_hb2")).suspended).toBe(1)
  expect((yield* f.journal.noteList(target,{},operator)).total).toBe(0)
  yield* Effect.promise(() => unlink(join(f.home,"deny-ses_a")))
  f.clock.at += 60_000
  expect((yield* f.worker.dispatch("ses_hb2")).committed).toBe(1)
  const recovered = (yield* f.tasks.jobs(JOURNAL_TASK,op.completionID!))[0]!
  expect(recovered.request_id).toBe(job.request_id)
  expect(recovered.note_id).toBe(original.result.noteId)
  expect((yield* f.journal.noteList(target,{},operator)).total).toBe(1)
}))
