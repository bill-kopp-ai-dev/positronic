import { expect, test } from "bun:test"
import { Schema } from "effect"
import { Note } from "../src/note"
import { agent, serviceFixture } from "./fixture/service"

const target = { key: "global", displayName: "Global" }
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
  maintenance: true,
  stats: true,
}

test("navigator metadata projects effective maintenance rights, useful usage and filtered suggestions; protected notes remain reviewable", async () => {
  await using f = await serviceFixture()
  const saved = await f.run(
    f.journal.noteAppend(
      target,
      {
        requestId: (await f.run(f.journal.request(target, agent))).requestId,
        ifAbsent: true,
        input: { type: "JournalEntry:Agent", title: "Private", body: "factual body" },
      },
      agent,
    ),
  )
  const handle = () => f.run(f.journal.request(target, operator))
  const flagged = await f.run(
    f.journal.flagForReview(
      target,
      saved.noteId,
      {
        requestId: (await handle()).requestId,
        expectedRevision: saved.documentRevision,
        kind: "low-confidence",
        confidence: 0.2,
        reason: "Human review",
        source: "operator:navigator",
        ruleVersion: "tui-v1",
        relatedActions: ["archive", "inspect", "unprotect", "purge", "unknown.action"],
      },
      operator,
    ),
  )
  const protectedNote = await f.run(
    f.journal.setProtected(
      target,
      saved.noteId,
      {
        requestId: (await handle()).requestId,
        expectedRevision: flagged.documentRevision,
        protected: true,
        confirmation: "PROTECT JOURNAL NOTE",
        reason: "Preserve",
      },
      operator,
    ),
  )
  const detail = await f.run(f.journal.noteRead(target, saved.noteId, operator))
  expect(Schema.decodeUnknownSync(Note.Detail)(detail).management?.rights).toEqual({
    setProtected: true,
    setLifecycle: false,
    flagForReview: true,
    resolveReview: true,
    restore: false,
  })
  expect(detail.management.reviews[0].relatedActions).toEqual(["inspect", "unprotect"])
  expect(detail.management.agingReasons).toContain("protected-spared")
  expect(detail.management.importance).toBe(0)
  expect(detail.management.lastUsedAt).toBeUndefined()
  expect(detail.management.lastReinforcedAt).toBeUndefined()
  expect(detail.management.lastConfirmedAt).toBeUndefined()
  expect(detail.body).toBe("factual body")
  const readOnly = await f.run(
    f.journal.noteRead(target, saved.noteId, { ...operator, review: false, setProtected: false }),
  )
  expect(readOnly.management.rights.flagForReview).toBe(false)
  expect(readOnly.management.rights.setProtected).toBe(false)
  expect(readOnly.management.reviews[0].relatedActions).toEqual(["inspect"])
  const history = await f.run(f.journal.noteHistory(target, saved.noteId, {}, operator))
  expect(history.items.map((item) => item.kind).toSorted()).toEqual(["protection", "review"])
  expect(history.items.find((item) => item.kind === "protection")).toMatchObject({
    revisionBefore: flagged.documentRevision,
    revisionAfter: protectedNote.documentRevision,
  })
  expect(JSON.stringify(history)).not.toContain("factual body")
  const stats = await f.run(f.journal.storageStats(target, operator))
  expect(stats).toMatchObject({
    active: 1,
    cold: 0,
    archived: 0,
    protected: 1,
    pendingReview: 1,
    countsCoverage: "exact",
  })
  // Pending review includes nonblocking flags; recall eligibility keeps its separate semantics.
  expect(detail.summary.pendingReview).toBe(false)
})

test("journal audit pages bind current policy and generation; only the authorized note's history is exposed", async () => {
  await using f = await serviceFixture()
  const saved = await f.run(
    f.journal.noteAppend(
      target,
      {
        requestId: (await f.run(f.journal.request(target, agent))).requestId,
        ifAbsent: true,
        input: { type: "JournalEntry:Agent", body: "retained body" },
      },
      agent,
    ),
  )
  let revision = saved.documentRevision
  for (let index = 0; index < 23; index++) {
    f.clock.at++
    const result = await f.run(
      f.journal.setLifecycle(
        target,
        saved.noteId,
        {
          requestId: (await f.run(f.journal.request(target, operator))).requestId,
          expectedRevision: revision,
          lifecycle: index % 2 === 0 ? "cold" : "active",
          reason: `decision ${index}`,
        },
        operator,
      ),
    )
    revision = result.documentRevision
  }
  const first = await f.run(f.journal.noteHistory(target, saved.noteId, {}, operator))
  expect(first.items).toHaveLength(20)
  expect(first.total).toBe(23)
  const next = await f.run(f.journal.noteHistory(target, saved.noteId, { cursor: first.nextCursor }, operator))
  expect(next.items).toHaveLength(3)
  expect(new Set([...first.items, ...next.items].map((item) => item.id)).size).toBe(23)
  await expect(
    f.run(
      f.journal.noteHistory(
        target,
        saved.noteId,
        { cursor: first.nextCursor },
        { ...operator, authorizationRevision: "changed" },
      ),
    ),
  ).rejects.toMatchObject({ code: "cursor-stale" })
  await expect(
    f.run(f.journal.noteHistory(target, saved.noteId, {}, { ...agent, id: "other", sessionID: "other" })),
  ).rejects.toMatchObject({ reason: "not-found" })
  await expect(
    f.run(f.journal.noteHistory(target, saved.noteId, {}, { ...operator, provenance: false })),
  ).rejects.toMatchObject({ reason: "not-found" })
  const archive = await f.run(
    f.journal.noteDelete(
      target,
      saved.noteId,
      {
        requestId: (await f.run(f.journal.request(target, operator))).requestId,
        expectedRevision: revision,
        reason: "Historical note",
      },
      operator,
    ),
  )
  await expect(
    f.run(f.journal.noteHistory(target, saved.noteId, { cursor: first.nextCursor }, operator)),
  ).rejects.toMatchObject({ code: "cursor-stale" })
  const archived = await f.run(f.journal.noteRead(target, saved.noteId, operator))
  expect(archived.management.rights).toEqual({
    setProtected: false,
    setLifecycle: false,
    flagForReview: false,
    resolveReview: false,
    restore: true,
  })
  expect(archived.effectiveRights.archive).toBe(false)
  expect(await f.run(f.journal.storageStats(target, operator))).toMatchObject({ active: 0, cold: 0, archived: 1 })
  const restored = await f.run(
    f.journal.restore(
      target,
      saved.noteId,
      {
        requestId: (await f.run(f.journal.request(target, operator))).requestId,
        expectedRevision: archive.documentRevision,
        reason: "Needed again",
      },
      operator,
    ),
  )
  expect(restored.committed).toBe(true)
  const history = await f.run(f.journal.noteHistory(target, saved.noteId, {}, operator))
  expect(
    history.items
      .slice(0, 2)
      .map((item) => item.kind)
      .toSorted(),
  ).toEqual(["archive", "restore"])
})
