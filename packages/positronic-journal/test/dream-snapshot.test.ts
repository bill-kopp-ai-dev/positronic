import { expect, test } from "bun:test"
import { Effect } from "effect"
import { DreamSnapshot, BundleStore, Note } from "../src"
import { serviceFixture, agent } from "./fixture/service"

const projection: DreamSnapshot.Projection = {
  completionID: "a".repeat(64),
  operationID: "operation",
  attempt: 1,
  sourceSessionID: "fixture",
  action: "update",
  state: "partial",
  phase: "processing",
  createdAt: "2026-10-14T10:00:00Z",
  finishedAt: "2026-10-14T10:01:00Z",
  processed: 1,
  resumable: true,
  diagnostic: "interrupted",
}
test("snapshot accepts real terminal states, rejects invalid conclusion dates and declares unavailable partial counters", () => {
  const note = DreamSnapshot.toDreamSnapshotNote(projection)
  expect(note.occurred_at).toBe(projection.finishedAt)
  expect(note.tags).toEqual(["dream", "dream:partial", "auto:heartbeat"])
  expect(note.body).toContain("unavailable for this access class")
  expect(note.body).toContain("does not establish graph publication")
  expect(() => DreamSnapshot.toDreamSnapshotNote({ ...projection, finishedAt: "2026-02-30T10:01:00Z" })).toThrow()
  expect(() => DreamSnapshot.toDreamSnapshotNote({ ...projection, finishedAt: "2026-10-14T09:01:00Z" })).toThrow()
  expect(() =>
    DreamSnapshot.toDreamSnapshotNote({ ...projection, state: "cancelled" } as unknown as DreamSnapshot.Projection),
  ).toThrow()
  expect(() =>
    DreamSnapshot.toDreamSnapshotNote({ ...projection, error: "secret" } as unknown as DreamSnapshot.Projection),
  ).toThrow()
})
test("runtime delegation issues stable scoped handles, preserves producer and blocks agent replay or runtime edits", async () => {
  await using f = await serviceFixture()
  const store = new BundleStore.BundleJournalStore({ home: f.paths.home, enabled: () => true, now: () => f.clock.at })
  const target = { key: "global", displayName: "Global" }
  const principal: Note.Principal = {
    ...agent,
    id: "process:positronic-dream-journal:fixture",
    invoker: "runtime",
    update: false,
    delegation: {
      task: "journalize-dream",
      completionID: projection.completionID,
      key: DreamSnapshot.requestKey(projection.completionID, DreamSnapshot.destination(undefined, "fixture")),
      executionSessionID: "ses_hb",
    },
    revalidate: async () => true,
  }
  const run = <A, E>(effect: Effect.Effect<A, E>) => Effect.runPromise(effect)
  const request = await run(store.request(target, principal))
  expect(await run(store.request(target, principal))).toEqual(request)
  const input = {
    requestId: request.requestId,
    ifAbsent: true as const,
    input: DreamSnapshot.toDreamSnapshotNote(projection),
  }
  const first = await run(store.noteAppend(target, input, principal))
  f.clock.at += Note.LIMITS.requestLifetimeMs + 1
  expect(await run(store.noteAppend(target, input, principal))).toEqual(first)
  const detail = await run(store.noteRead(target, first.noteId, principal))
  expect(detail.document).toContain("process:positronic-dream-journal")
  expect(detail.document).toContain(`dream-completion:${projection.completionID}`)
  const forged = { ...agent, id: principal.id }
  expect((await run(store.noteAppend(target, input, forged).pipe(Effect.result)))._tag).toBe("Failure")
  expect((await run(store.request(target, { ...principal, delegation: undefined }).pipe(Effect.result)))._tag).toBe(
    "Failure",
  )
  expect(
    (
      await run(
        store
          .noteUpdate(
            target,
            first.noteId,
            { requestId: request.requestId, expectedRevision: first.documentRevision, input: input.input },
            principal,
          )
          .pipe(Effect.result),
      )
    )._tag,
  ).toBe("Failure")
  expect((await run(store.noteList(target, {}, principal))).total).toBe(1)
})
