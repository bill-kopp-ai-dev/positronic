import { expect, test } from "bun:test"
import { join } from "node:path"
import { Effect } from "effect"
import { BundleStore, JournalOutbox, Note } from "@positronic/journal"
import { JournalAccess } from "../src/positronic/journal/access"
import { tmpdir } from "./fixture/fixture"

const agent = { invoker: "agent", sessionID: "ses_projection" } as const
const operator = { invoker: "operator" } as const

test("authorized responses share revision-scoped projections, terminal diagnostics and availability coverage", async () => {
  await using tmp = await tmpdir()
  const store = new BundleStore.BundleJournalStore({ home: tmp.path, enabled: () => true })
  const outbox = new JournalOutbox.Outbox(join(tmp.path, "journal-state", "outbox.sqlite"))
  let available = true
  const access = JournalAccess.make({
    journal: store,
    project: () => Effect.fail(Note.fail("not-found")),
    sessionProject: () => Effect.succeed(undefined),
    authorize: () => Effect.succeed({ action: "allow", scope: "global", trust: "full" }),
    memoryAvailable: () => Effect.succeed(available),
    sourceProjection: (target, noteId, principal) =>
      store
        .noteSource(target, noteId, principal)
        .pipe(Effect.map((source) => outbox.sourceProjection(source.sourceId, source.sourceRevision))),
  })
  const handle = await Effect.runPromise(access.request("global", agent))
  const saved = await Effect.runPromise(
    access.noteAppend(
      "global",
      {
        requestId: handle.requestId,
        ifAbsent: true,
        input: { type: "JournalEntry:Agent", title: "Projection test", body: "An authorized source." },
      },
      agent,
    ),
  )
  expect(saved.projectionStatus).toMatchObject({
    memory: "unavailable",
    memoryDiagnostic: { state: "not-enqueued", retryable: false },
  })
  const ctx = await Effect.runPromise(access.resolveContext("global", agent, "read"))
  const source = await Effect.runPromise(store.noteSource(ctx.target, saved.noteId, ctx.principal))
  const queued = await outbox.enqueue({ source, authorizationRevision: ctx.principal.authorizationRevision })
  outbox.retry(queued.id, "private payload must not escape", Date.now() + 1000)
  expect((await Effect.runPromise(access.storageStats("global", operator))).graphSync).toMatchObject({
    pending: 1,
    synced: 0,
    unavailable: 0,
    diagnostics: { retrying: 1, recoverable: 1 },
  })
  outbox.markDead(queued.id, "private terminal failure")
  const failed = await Effect.runPromise(access.storageStats("global", operator))
  expect(failed.graphSync).toMatchObject({ pending: 0, synced: 0, unavailable: 1, diagnostics: { failed: 1 } })
  expect(failed.graphSync.diagnostics?.recoverable).toBeUndefined()
  expect(JSON.stringify(failed.graphSync)).not.toContain("private terminal")
  // Explicit fixture retry, not a read-triggered recovery of a terminal failure.
  await outbox.enqueue({ source, authorizationRevision: ctx.principal.authorizationRevision })
  outbox.markSent(queued.id, "evidence")
  outbox.markPublished(queued.id)
  expect((await Effect.runPromise(access.noteRead("global", saved.noteId, operator))).syncStatus).toBe("synced")
  expect((await Effect.runPromise(access.noteList("global", {}, operator))).projectionStatus.memory).toBe("synced")
  expect(
    (await Effect.runPromise(access.noteSearch("global", { text: "authorized" }, operator))).projectionStatus.memory,
  ).toBe("synced")
  expect((await Effect.runPromise(access.noteIndex("global", {}, operator))).projectionStatus.memory).toBe("synced")
  expect((await Effect.runPromise(access.operation("global", { requestId: handle.requestId }, agent))).syncStatus).toBe(
    "synced",
  )
  available = false
  const unavailable = await Effect.runPromise(access.noteRead("global", saved.noteId, operator))
  expect(unavailable).toMatchObject({
    syncStatus: "unavailable",
    projectionStatus: { memoryDiagnostic: { state: "unavailable", available: false } },
  })
  expect((await Effect.runPromise(access.storageStats("global", operator))).graphSync).toMatchObject({
    pending: 0,
    synced: 0,
    unavailable: 1,
    coverage: "unavailable",
    diagnostics: { unavailable: 1 },
  })
  expect(Note.syncStatus({ index: "pending", memory: "synced" })).toBe("pending")
  expect(
    Note.aggregateProjection("current", [{ memory: "synced" }, { memory: "unavailable" }, { memory: "pending" }])
      .memory,
  ).toBe("pending")
})

test("local reproject revalidates the canonical revision and never clears a source suppression", async () => {
  await using tmp = await tmpdir()
  const store = new BundleStore.BundleJournalStore({ home: tmp.path, enabled: () => true })
  const outbox = new JournalOutbox.Outbox(join(tmp.path, "journal-state", "outbox.sqlite"))
  let syncs = 0
  let allowSync = false
  const access = JournalAccess.make({
    journal: store,
    project: () => Effect.fail(Note.fail("not-found")),
    sessionProject: () => Effect.succeed(undefined),
    authorize: () => Effect.succeed({ action: "allow", scope: "global", trust: "full" }),
    sourceIsSuppressed: (sourceId) => Effect.sync(() => outbox.sourceIsSuppressed(sourceId)),
    sourceProjection: (target, noteId, principal) => store.noteSource(target, noteId, principal).pipe(
      Effect.map((source) => outbox.sourceProjection(source.sourceId, source.sourceRevision)),
    ),
    syncSource: (target, noteId, principal) => allowSync ? Effect.tryPromise({ try: async () => {
      const source = await Effect.runPromise(store.noteSource(target, noteId, principal))
      const entry = await outbox.enqueue({ source, authorizationRevision: principal.authorizationRevision })
      outbox.markSent(entry.id, "evidence")
      outbox.markPublished(entry.id)
      syncs++
    }, catch: () => Note.fail("io", "fixture-sync-failed") }) : Effect.void,
  })
  const operator = { invoker: "operator" as const }
  const handle = await Effect.runPromise(access.request("global", agent))
  const saved = await Effect.runPromise(access.noteAppend("global", {
    requestId: handle.requestId,
    ifAbsent: true,
    input: { type: "JournalEntry:Agent", title: "Repair test", body: "Stable source." },
  }, agent))
  allowSync = true
  const synced = await Effect.runPromise(access.reproject("global", saved.noteId, saved.documentRevision, operator))
  expect(synced.memory).toBe("synced")
  expect(syncs).toBe(1)
  await expect(Effect.runPromise(access.reproject("global", saved.noteId, "0".repeat(64), operator))).rejects.toMatchObject({ code: "journal-reproject-revision-changed" })
  const ctx = await Effect.runPromise(access.resolveContext("global", operator, "read"))
  const source = await Effect.runPromise(store.noteSource(ctx.target, saved.noteId, ctx.principal))
  outbox.suppressSource(source.sourceId, "fixture suppression")
  await expect(Effect.runPromise(access.reproject("global", saved.noteId, saved.documentRevision, operator))).rejects.toMatchObject({ code: "journal-reproject-suppressed" })
  expect(syncs).toBe(1)
  expect((await Effect.runPromise(store.noteRead(ctx.target, saved.noteId, ctx.principal))).summary.documentRevision).toBe(saved.documentRevision)
})

test("a committed compaction synthesis is projected even when source archive awaits a graph recheck", async () => {
  await using tmp = await tmpdir()
  const clock = { at: Date.parse("2025-01-01T00:00:00Z") }
  const store = new BundleStore.BundleJournalStore({ home: tmp.path, enabled: () => true, now: () => clock.at })
  const synced: string[] = []
  let connections = 0
  const access = JournalAccess.make({
    journal: store,
    project: () => Effect.fail(Note.fail("not-found")),
    sessionProject: () => Effect.succeed(undefined),
    authorize: () => Effect.succeed({ action: "allow", scope: "global", trust: "full" }),
    syncSource: (_, noteId) =>
      Effect.sync(() => {
        synced.push(noteId)
      }),
    sourceStatus: (_, noteId) => Effect.succeed(synced.includes(noteId) ? "synced" : "pending"),
    graphConnections: () => Effect.sync(() => (connections++ === 0 ? 0 : undefined)),
  })
  const firstHandle = await Effect.runPromise(access.request("global", agent))
  const source = await Effect.runPromise(
    access.noteAppend(
      "global",
      {
        requestId: firstHandle.requestId,
        ifAbsent: true,
        input: { type: "JournalEntry:Agent", body: "Old source." },
      },
      agent,
    ),
  )
  clock.at = Date.now()
  const handle = await Effect.runPromise(access.request("global", agent))
  const result = await Effect.runPromise(
    access.compact(
      "global",
      {
        requestId: handle.requestId,
        dryRun: false,
        sources: [{ noteId: source.noteId, expectedRevision: source.documentRevision }],
        synthesis: { type: "JournalEntry:Synthesis", body: "Durable synthesis." },
      },
      agent,
    ),
  )
  expect(result.state).toBe("archive-pending")
  expect(result.synthesis?.syncStatus).toBe("synced")
  expect(synced).toContain(result.synthesis!.noteId)
  expect((await Effect.runPromise(access.noteRead("global", source.noteId, operator))).summary.archived).toBeFalse()
})
