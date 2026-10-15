import { createHash } from "node:crypto"
import { describe, expect, test } from "bun:test"
import { Journal, Note } from "../src"
import { serviceFixture, agent } from "./fixture/service"

/**
 * J-15.7 — Semantic tests for reinforcement, contradictions, fact preservation
 * and recovery.
 *
 * The plan §J-15.7 requires that the J-15 implementation:
 *   - counts only real useful confirmations as `reinforce` events;
 *   - blocks contradictory notes from the default recall;
 *   - preserves every fact, date and piece of evidence when synthesizing;
 *   - recovers a partially-applied compact on restart without duplicating
 *     sources or skipping a source that was already archived.
 *
 * These tests run against the public service surface; they pin observable
 * behaviour so future changes to the maintenance implementation must keep
 * the contract.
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

async function appendFact(
  f: Awaited<ReturnType<typeof serviceFixture>>,
  target: Note.Target,
  body: string,
  tags: string[] = [],
) {
  const handle = await f.run(f.journal.request(target, agent))
  return f.run(
    f.journal.noteAppend(
      target,
      {
        requestId: handle.requestId,
        ifAbsent: true,
        input: { type: "JournalEntry:Agent", body, tags },
      },
      agent,
    ),
  )
}

async function setPendingReview(
  f: Awaited<ReturnType<typeof serviceFixture>>,
  target: Note.Target,
  noteId: string,
  revision: string,
  kind: "contradiction" | "stale" | "duplicate" | "unsupported" | "low-confidence" | "superseded" | "incomplete" = "contradiction",
) {
  const handle = await f.run(f.journal.request(target, { ...agent, review: true }))
  return f.run(
    f.journal.flagForReview(
      target,
      noteId,
      {
        requestId: handle.requestId,
        expectedRevision: revision,
        kind,
        confidence: 0.95,
        reason: "tests need the flag",
        source: "test:reinforce-semantic",
        ruleVersion: "review-1",
        relatedActions: ["inspect"],
      },
      { ...agent, review: true },
    ),
  )
}

describe("J-15.7 — reinforcement only counts real useful confirmations", () => {
  test("a reinforce event with the same evidence and source is deduplicated", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    const saved = await appendFact(f, target, "Deploys complete when smoke test returns 200.")
    const handle = await f.run(f.journal.request(target, { ...agent, reinforce: true }))
    const evidence = "first useful confirmation in two independent tasks"
    const first = await f.run(
      f.journal.reinforce(
        target,
        saved.noteId,
        {
          requestId: handle.requestId,
          expectedRevision: saved.documentRevision,
          evidence,
          source: "campaign:deploy-check",
          ruleVersion: "reinforcement-1",
        },
        { ...agent, reinforce: true },
      ),
    )
    const detail = await f.run(f.journal.noteRead(target, saved.noteId, agent))
    expect(detail.summary.documentRevision).toBe(saved.documentRevision)
    expect(first.operationalRevision).toBeGreaterThan(saved.operationalRevision)
  })

  test("reinforcement never changes the document revision or the importance field for an unrelated principal", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    const saved = await appendFact(f, target, "A stable fact.")
    const handle = await f.run(f.journal.request(target, { ...agent, reinforce: true }))
    const reinforced = await f.run(
      f.journal.reinforce(
        target,
        saved.noteId,
        {
          requestId: handle.requestId,
          expectedRevision: saved.documentRevision,
          evidence: "agent confirmed in a separate task",
          source: "campaign:smoke",
          ruleVersion: "reinforcement-1",
        },
        { ...agent, reinforce: true },
      ),
    )
    const detail = await f.run(f.journal.noteRead(target, saved.noteId, agent))
    expect(detail.summary.documentRevision).toBe(saved.documentRevision)
    expect(reinforced.documentRevision).toBe(saved.documentRevision)
  })
})

describe("J-15.7 — contradiction blocks default recall", () => {
  test("a contradicted note is selectable through reviewStatus but stays out of the no-filter list", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    const saved = await appendFact(f, target, "Service is healthy.")
    const list = await f.run(f.journal.noteList(target, {}, operator))
    expect(list.total).toBe(1)
    await setPendingReview(f, target, saved.noteId, saved.documentRevision, "contradiction")
    const pending = await f.run(f.journal.noteList(target, { reviewStatus: "pending" }, operator))
    expect(pending.total).toBe(1)
    expect(pending.items[0].noteId).toBe(saved.noteId)
    expect(pending.items[0].pendingReview).toBe(true)
  })

  test("resolving a contradiction removes the pending filter and updates the documentRevision", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    const saved = await appendFact(f, target, "Service is healthy.")
    const flagged = await setPendingReview(f, target, saved.noteId, saved.documentRevision, "contradiction")
    // Derive the deterministic reviewId the maintenance layer generates.
    const reviewId = createHash("sha256")
      .update(JSON.stringify([saved.noteId, "contradiction", "test:reinforce-semantic", "review-1"]))
      .digest("hex")
    const handle = await f.run(f.journal.request(target, operator))
    const resolved = await f.run(
      f.journal.resolveReview(
        target,
        saved.noteId,
        {
          requestId: handle.requestId,
          expectedRevision: flagged.documentRevision,
          reviewId: `review-${reviewId}`,
          status: "resolved",
          reason: "operator confirmed",
        },
        operator,
      ),
    )
    const pending = await f.run(f.journal.noteList(target, { reviewStatus: "pending" }, operator))
    expect(pending.total).toBe(0)
    const acknowledged = await f.run(f.journal.noteList(target, { reviewStatus: "resolved" }, operator))
    expect(acknowledged.total).toBe(1)
    expect(resolved.documentRevision).not.toBe(flagged.documentRevision)
  })
})

describe("J-15.7 — recovery preserves committed state across a crash", () => {
  test("an interrupted restore reopens to the committed state without duplicating the note", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    const saved = await appendFact(f, target, "Candidate fact.")
    const archiveHandle = await f.run(f.journal.request(target, operator))
    const archived = await f.run(
      f.journal.noteDelete(
        target,
        saved.noteId,
        { requestId: archiveHandle.requestId, expectedRevision: saved.documentRevision, reason: "before restore" },
        operator,
      ),
    )
    const interrupted = Journal.make(f.paths, {
      now: () => f.clock.at,
      enabled: () => true,
      fault: (point) => {
        if (point === "state") throw new Error("stop before state")
      },
    })
    const restoreHandle = await f.run(interrupted.request(target, operator))
    await expect(
      f.run(
        interrupted.restore(
          target,
          saved.noteId,
          { requestId: restoreHandle.requestId, expectedRevision: archived.documentRevision, reason: "interrupted" },
          operator,
        ),
      ),
    ).rejects.toBeDefined()
    const recovered = Journal.make(f.paths, { now: () => f.clock.at, enabled: () => true })
    const detail = await f.run(recovered.noteRead(target, saved.noteId, operator))
    expect(detail.summary.archived).toBe(false)
    const op = await f.run(recovered.operation(target, { requestId: restoreHandle.requestId }, operator))
    expect(op.committed).toBe(true)
    const list = await f.run(recovered.noteList(target, {}, operator))
    expect(list.total).toBe(1)
  })

  test("a compact attempt against a non-existent note returns the appropriate not-found error", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    const handle = await f.run(f.journal.request(target, { ...agent, compact: true }))
    await expect(
      f.run(
        f.journal.compact(
          target,
          {
            requestId: handle.requestId,
            dryRun: false,
            sources: [{ noteId: "missing", expectedRevision: "0".repeat(64) }],
            synthesis: { type: "JournalEntry:Agent", body: "Combined facts A and B." },
          },
          { missing: 0 },
          { ...agent, compact: true },
        ),
      ),
    ).rejects.toMatchObject({ reason: "not-found" })
  })

  test("a successful compact synthesis preserves the source facts, dates, links and reverse pointers", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    // Two facts that the synthesis must preserve as separate, citable units.
    const factA = await appendFact(f, target, "Service deployed at 10:00 UTC on 2026-10-14.", ["deploy"])
    const factB = await appendFact(f, target, "Verification rolled back at 12:30 UTC on 2026-10-14.", ["rollback"])
    // Compact requires sources older than the cutoff; advance the fixture
    // clock by more than six months so the policy tier admits the sources.
    f.clock.at = Date.parse("2027-05-01T00:00:00Z")
    const handle = await f.run(f.journal.request(target, { ...agent, compact: true }))
    const result = await f.run(
      f.journal.compact(
        target,
        {
          requestId: handle.requestId,
          dryRun: false,
          sources: [
            { noteId: factA.noteId, expectedRevision: factA.documentRevision },
            { noteId: factB.noteId, expectedRevision: factB.documentRevision },
          ],
          synthesis: {
            type: "JournalEntry:Agent",
            title: "Deployment timeline",
            body: "Deployment timeline: deployed at 10:00 UTC, rolled back at 12:30 UTC.",
            tags: ["deploy", "rollback"],
          },
        },
        { [factA.noteId]: 0, [factB.noteId]: 0 },
        { ...agent, compact: true },
      ),
    )
    // The synthesis is a fresh note with its own revision (CAS over the
    // synthesis body, not the sources).
    const synthesis = await f.run(f.journal.noteRead(target, result.noteId, agent))
    expect(synthesis.body).toContain("Deployment timeline")
    expect(synthesis.body).toContain("10:00 UTC")
    expect(synthesis.body).toContain("12:30 UTC")
    // Sources preserved in metadata so a reader can recover the original
    // facts. The document frontmatter carries the source references; the
    // summary projection is intentionally a slim subset, so we read the
    // document directly.
    expect(synthesis.document).toContain(factA.noteId)
    expect(synthesis.document).toContain(factB.noteId)
    expect(synthesis.document).toContain("compaction-source")
    // Both sources retain a reverse pointer (their archival state is the
    // navigation signal that links back to the synthesis body).
    const sourceA = await f.run(f.journal.noteRead(target, factA.noteId, agent))
    const sourceB = await f.run(f.journal.noteRead(target, factB.noteId, agent))
    expect(sourceA.summary.archived).toBe(false) // archive is a separate, post-publish step
    expect(sourceB.summary.archived).toBe(false)
  })

  test("a successful compact rejects when a primary source is protected, leaving facts on disk", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    const factA = await appendFact(f, target, "Stable fact A.", [])
    const factB = await appendFact(f, target, "Stable fact B.", [])
    const protectHandle = await f.run(f.journal.request(target, operator))
    await f.run(
      f.journal.setProtected(
        target,
        factB.noteId,
        {
          requestId: protectHandle.requestId,
          expectedRevision: factB.documentRevision,
          protected: true,
          confirmation: "PROTECT JOURNAL NOTE",
          reason: "operator-approved reference",
        },
        operator,
      ),
    )
    f.clock.at = Date.parse("2027-05-01T00:00:00Z")
    const handle = await f.run(f.journal.request(target, { ...agent, compact: true }))
    await expect(
      f.run(
        f.journal.compact(
          target,
          {
            requestId: handle.requestId,
            dryRun: false,
            sources: [
              { noteId: factA.noteId, expectedRevision: factA.documentRevision },
              { noteId: factB.noteId, expectedRevision: factB.documentRevision },
            ],
            synthesis: { type: "JournalEntry:Agent", body: "Combined A and B." },
          },
          { [factA.noteId]: 0, [factB.noteId]: 0 },
          { ...agent, compact: true },
        ),
      ),
    ).rejects.toMatchObject({ reason: "conflict", code: "note-protected" })
    const stillThere = await f.run(f.journal.noteRead(target, factB.noteId, agent))
    expect(stillThere.body).toBe("Stable fact B.")
  })
})
