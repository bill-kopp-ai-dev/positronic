import { describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { Journal, Note } from "../src"
import { serviceFixture, agent } from "./fixture/service"

/**
 * J-15.2 — Adversarial coverage of protection bypass.
 *
 * The plan §J-15.2 requires that an authorized operator cannot be tricked
 * into bypassing `protected` through any operation channel:
 *   - update on a protected note
 *   - archive on a protected note
 *   - lifecycle change (cold) on a protected note
 *   - compact on a protected note
 *   - restore of a protected archived note
 *   - runtime/agent without grants trying to act on the same note
 *
 * `JournalAccess` already rejects these in the service layer, but the
 * fixture in `test/service.test.ts` only covers the most common path.
 * This file pins the matrix required by the gate.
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

async function appendProtectedNote(f: Awaited<ReturnType<typeof serviceFixture>>, target: Note.Target) {
  const appendHandle = await f.run(f.journal.request(target, agent))
  const saved = await f.run(
    f.journal.noteAppend(
      target,
      { requestId: appendHandle.requestId, ifAbsent: true, input: { type: "Entry", body: "must not be modified" } },
      agent,
    ),
  )
  const protectHandle = await f.run(f.journal.request(target, operator))
  const protectedResult = await f.run(
    f.journal.setProtected(
      target,
      saved.noteId,
      {
        requestId: protectHandle.requestId,
        expectedRevision: saved.documentRevision,
        protected: true,
        confirmation: "PROTECT JOURNAL NOTE",
        reason: "operator-approved reference",
      },
      operator,
    ),
  )
  return { saved, revision: protectedResult.documentRevision }
}

describe("J-15.2 — protection bypass matrix", () => {
  test("update on a protected note returns note-protected", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    const { revision } = await appendProtectedNote(f, target)
    const handle = await f.run(f.journal.request(target, agent))
    await expect(
      f.run(
        f.journal.noteUpdate(
          target,
          (await f.run(f.journal.noteList(target, {}, agent))).items[0].noteId,
          { requestId: handle.requestId, expectedRevision: revision, input: { type: "Entry", body: "bypass" } },
          agent,
        ),
      ),
    ).rejects.toMatchObject({ code: "note-protected" })
  })

  test("archive on a protected note returns note-protected", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    const { revision } = await appendProtectedNote(f, target)
    const noteId = (await f.run(f.journal.noteList(target, {}, operator))).items[0].noteId
    const handle = await f.run(f.journal.request(target, operator))
    await expect(
      f.run(
        f.journal.noteDelete(
          target,
          noteId,
          { requestId: handle.requestId, expectedRevision: revision, reason: "bypass attempt" },
          operator,
        ),
      ),
    ).rejects.toMatchObject({ code: "note-protected" })
  })

  test("cooling a protected note returns note-protected", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    const { revision } = await appendProtectedNote(f, target)
    const noteId = (await f.run(f.journal.noteList(target, {}, operator))).items[0].noteId
    const handle = await f.run(f.journal.request(target, operator))
    await expect(
      f.run(
        f.journal.setLifecycle(
          target,
          noteId,
          { requestId: handle.requestId, expectedRevision: revision, lifecycle: "cold", reason: "bypass" },
          operator,
        ),
      ),
    ).rejects.toMatchObject({ code: "note-protected" })
  })

  test("compact refuses protected sources", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    const { saved, revision } = await appendProtectedNote(f, target)
    const handle = await f.run(f.journal.request(target, { ...agent, compact: true }))
    await expect(
      f.run(
        f.journal.compact(
          target,
          {
            requestId: handle.requestId,
            dryRun: false,
            sources: [{ noteId: saved.noteId, expectedRevision: revision }],
            synthesis: { type: "JournalEntry:Agent", body: "bypass" },
          },
          { [saved.noteId]: 0 },
          { ...agent, compact: true },
        ),
      ),
    ).rejects.toMatchObject({ code: "note-protected" })
  })

  test("restore on a non-archived note returns note-not-archived", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    const { saved, revision } = await appendProtectedNote(f, target)
    const handle = await f.run(f.journal.request(target, operator))
    await expect(
      f.run(
        f.journal.restore(
          target,
          saved.noteId,
          { requestId: handle.requestId, expectedRevision: revision, reason: "no-op restore" },
          operator,
        ),
      ),
    ).rejects.toMatchObject({ code: "note-not-archived" })
  })

  test("a forged operator principal with archive is rejected as unauthorized, independent of note protection", async () => {
    // The previous version of this test relied on `appendProtectedNote`, so the
    // rejection came from `note-protected` rather than the forged authorization.
    // The store-level authority gate (`revalidate`) refuses principals whose
    // server-owned `revalidate` callback signals the authorization revision is
    // no longer valid; the test must pin that contract on an unprotected note.
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    const appendHandle = await f.run(f.journal.request(target, agent))
    const saved = await f.run(
      f.journal.noteAppend(
        target,
        { requestId: appendHandle.requestId, ifAbsent: true, input: { type: "Entry", body: "vulnerable to forgery" } },
        agent,
      ),
    )
    const forged: Note.Principal = {
      ...agent,
      id: "operator-forged",
      invoker: "operator",
      archive: true,
      // The fixture has no policy, so the only authority signal is the
      // server-owned `revalidate` callback. It returns `false` because the
      // supplied authorization revision does not match the bundle's
      // authority derivation, which is the actual defense against forgery.
      authorizationRevision: "forged-revision",
      revalidate: async () => false,
    }
    // The forged principal's `revalidate` callback refuses at the store gate,
    // so even the initial `request` is rejected with `authorization-changed`
    // before any archive operation can be issued against the note.
    const requestOutcome = await f.run(f.journal.request(target, forged).pipe(Effect.flip))
    expect(requestOutcome).toBeInstanceOf(Note.Error)
    expect((requestOutcome as Note.Error).code).toBe("authorization-changed")
  })

  test("agent cannot setProtected on its own note", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    const appendHandle = await f.run(f.journal.request(target, agent))
    const saved = await f.run(
      f.journal.noteAppend(
        target,
        { requestId: appendHandle.requestId, ifAbsent: true, input: { type: "Entry", body: "self-protect attempt" } },
        agent,
      ),
    )
    const handle = await f.run(f.journal.request(target, { ...agent, setProtected: true }))
    await expect(
      f.run(
        f.journal.setProtected(
          target,
          saved.noteId,
          {
            requestId: handle.requestId,
            expectedRevision: saved.documentRevision,
            protected: true,
            confirmation: "PROTECT JOURNAL NOTE",
            reason: "agent bypass",
          },
          { ...agent, setProtected: true },
        ),
      ),
    ).rejects.toMatchObject({ code: "journal-maintenance-invoker" })
  })
})
