import { describe, expect, test } from "bun:test"
import { Journal, JournalSource, Note } from "../src"
import { serviceFixture, agent } from "./fixture/service"

/**
 * J-7.3 — Symmetric archive/restore + retract recovery + ACL revocation.
 *
 * The plan §J-7.3 requires:
 *   - archive is reversible via a fresh request, with new evidence and
 *     a new operation id;
 *   - restore cannot happen on a note that was never archived;
 *   - restore is rejected when the principal is not the operator (or
 *     has been revoked);
 *   - a partially-applied retract (fault injected between intent and
 *     publish) leaves the state recoverable without duplicating the
 *     note or losing evidence.
 */

const operator: Note.Principal = {
  ...agent,
  id: "operator",
  invoker: "operator",
  append: false,
  update: false,
  archive: true,
  setProtected: true,
  setLifecycle: true,
  review: true,
  restore: true,
}

async function appendNote(
  f: Awaited<ReturnType<typeof serviceFixture>>,
  target: Note.Target,
  body: string,
) {
  const handle = await f.run(f.journal.request(target, agent))
  return f.run(
    f.journal.noteAppend(
      target,
      { requestId: handle.requestId, ifAbsent: true, input: { type: "Entry", body } },
      agent,
    ),
  )
}

async function archive(
  f: Awaited<ReturnType<typeof serviceFixture>>,
  target: Note.Target,
  noteId: string,
  expectedRevision: string,
  reason: string,
  principal: Note.Principal = operator,
) {
  const handle = await f.run(f.journal.request(target, principal))
  return f.run(
    f.journal.noteDelete(
      target,
      noteId,
      { requestId: handle.requestId, expectedRevision, reason },
      principal,
    ),
  )
}

async function restore(
  f: Awaited<ReturnType<typeof serviceFixture>>,
  target: Note.Target,
  noteId: string,
  expectedRevision: string,
  reason: string,
  principal: Note.Principal = operator,
) {
  const handle = await f.run(f.journal.request(target, principal))
  return f.run(
    f.journal.restore(
      target,
      noteId,
      { requestId: handle.requestId, expectedRevision, reason },
      principal,
    ),
  )
}

describe("J-7.3 — symmetric archive/restore", () => {
  test("archive followed by restore publishes a new operation with a new revision", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    const saved = await appendNote(f, target, "An archive candidate.")
    const archived = await archive(f, target, saved.noteId, saved.documentRevision, "test-archive")
    // Archive does not change the document revision; the operational
    // revision is what advances.
    expect(archived.operationalRevision).toBeGreaterThan(saved.operationalRevision)
    const restored = await restore(f, target, saved.noteId, archived.documentRevision, "test-restore")
    expect(restored.operationalRevision).toBeGreaterThan(archived.operationalRevision)
    const detail = await f.run(f.journal.noteRead(target, saved.noteId, operator))
    expect(detail.summary.archived).toBe(false)
  })

  test("archive and restore preserve source identity for the unchanged material revision", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    const saved = await appendNote(f, target, "Stable material source.")
    const sourceBefore = JournalSource.describeSource({
      bundleId: "fixture-global",
      detail: await f.run(f.journal.noteRead(target, saved.noteId, operator)),
      observedAt: "2026-10-17T12:00:00.000Z",
    })
    const archived = await archive(f, target, saved.noteId, saved.documentRevision, "test-archive")
    const restored = await restore(f, target, saved.noteId, archived.documentRevision, "test-restore")
    const sourceAfter = JournalSource.describeSource({
      bundleId: "fixture-global",
      detail: await f.run(f.journal.noteRead(target, saved.noteId, operator)),
      observedAt: "2026-10-17T12:05:00.000Z",
    })

    expect(restored.documentRevision).toBe(saved.documentRevision)
    expect(sourceAfter.sourceId).toBe(sourceBefore.sourceId)
    expect(sourceAfter.sourceRevision).toBe(sourceBefore.sourceRevision)
  })

  test("restore on a non-archived note returns note-not-archived", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    const saved = await appendNote(f, target, "Never archived.")
    await expect(restore(f, target, saved.noteId, saved.documentRevision, "no-op")).rejects.toMatchObject({
      code: "note-not-archived",
    })
  })

  test("restore by an agent (non-operator) is forbidden", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    const saved = await appendNote(f, target, "Operator-only restore.")
    const archived = await archive(f, target, saved.noteId, saved.documentRevision, "first")
    const forged: Note.Principal = { ...agent, id: "agent-restore", invoker: "agent", restore: true }
    const handle = await f.run(f.journal.request(target, forged))
    await expect(
      f.run(
        f.journal.restore(
          target,
          saved.noteId,
          { requestId: handle.requestId, expectedRevision: archived.documentRevision, reason: "agent-restore" },
          forged,
        ),
      ),
    ).rejects.toMatchObject({ code: "operator-restore-only" })
  })

  test("restore on a note whose ACL has been revoked is rejected by revalidate", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    const saved = await appendNote(f, target, "ACL revoked.")
    const archived = await archive(f, target, saved.noteId, saved.documentRevision, "first")
    // The request is created with the canonical operator. A revoked
    // operator carries a revalidate callback that returns false; the
    // store rejects the restore before it touches the note.
    const handle = await f.run(f.journal.request(target, operator))
    const revoked: Note.Principal = { ...operator, revalidate: async () => false }
    await expect(
      f.run(
        f.journal.restore(
          target,
          saved.noteId,
          { requestId: handle.requestId, expectedRevision: archived.documentRevision, reason: "revoked-restore" },
          revoked,
        ),
      ),
    ).rejects.toMatchObject({ reason: "forbidden", code: "authorization-changed" })
  })

  test("an interrupted retract is recoverable without duplicating the note", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    const saved = await appendNote(f, target, "Will be restored after a crash.")
    const archived = await archive(f, target, saved.noteId, saved.documentRevision, "archive")
    // Inject a fault that aborts the restore between intent and
    // publish. The file is renamed into the active bucket, the
    // state.notes map is not, and a thrown error interrupts the
    // operation as "prepared". When a new reader opens the bundle
    // directory, the store's recovery pass commits the prepared
    // operation: the note is back in the active bucket, its
    // operational revision advances, and there is exactly one record
    // for it. A second restore against the same archived state is
    // rejected because the recovery has effectively already happened.
    const interrupted = Journal.make(f.paths, {
      now: () => f.clock.at,
      enabled: () => true,
      fault: (point) => {
        if (point === "publish") throw new Error("stop after rename")
      },
    })
    const interruptedHandle = await f.run(interrupted.request(target, operator))
    await expect(
      f.run(
        interrupted.restore(
          target,
          saved.noteId,
          {
            requestId: interruptedHandle.requestId,
            expectedRevision: archived.documentRevision,
            reason: "interrupted",
          },
          operator,
        ),
      ),
    ).rejects.toBeDefined()
    const recovered = Journal.make(f.paths, { now: () => f.clock.at, enabled: () => true })
    expect((await f.run(recovered.noteRead(target, saved.noteId, operator))).summary.archived).toBe(false)
    const recoveredOperation = await f.run(
      recovered.operation(target, { requestId: interruptedHandle.requestId }, operator),
    )
    expect(recoveredOperation.committed).toBe(true)
    expect(recoveredOperation.operationalRevision).toBeGreaterThan(archived.operationalRevision)
    const list = await f.run(recovered.noteList(target, {}, operator))
    const matches = list.items.filter((entry) => entry.noteId === saved.noteId)
    expect(matches.length).toBe(1)
  })
})
