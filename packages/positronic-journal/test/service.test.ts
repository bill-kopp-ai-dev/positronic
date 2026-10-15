import { describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { Journal, Note } from "../src"
import { serviceFixture, agent } from "./fixture/service"

describe("OKF service delegation", () => {
  test("the complete document limit counts UTF-8 bytes, including server metadata", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    const append = async (body: string) => {
      const handle = await f.run(f.journal.request(target, agent))
      return f.run(
        f.journal.noteAppend(
          target,
          { requestId: handle.requestId, ifAbsent: true, input: { type: "Entry", body } },
          agent,
        ),
      )
    }
    const first = await append("x")
    const detail = await f.run(f.journal.noteRead(target, first.noteId, agent))
    const available = Note.LIMITS.documentBytes - (Buffer.byteLength(detail.document, "utf8") - 1)
    const body = "é".repeat(Math.floor(available / 2)) + "a".repeat(available % 2)
    const exact = await append(body)
    expect(Buffer.byteLength((await f.run(f.journal.noteRead(target, exact.noteId, agent))).document, "utf8")).toBe(
      Note.LIMITS.documentBytes,
    )
    await expect(append(body + "é")).rejects.toMatchObject({ reason: "payload-too-large" })
    expect((await f.run(f.journal.noteList(target, {}, agent))).total).toBe(2)
  })

  test("note operations use exact revisions and expose no legacy API", async () => {
    await using f = await serviceFixture()
    const project = await f.run(f.projects.create({ name: "demo" }))
    const target: Note.Target = {
      key: project.projectKey,
      projectKey: project.projectKey,
      projectRoot: project.projectRoot,
      displayName: project.displayName,
    }
    const handle = await f.run(f.journal.request(target, agent))
    const saved = await f.run(
      f.journal.noteAppend(
        target,
        {
          requestId: handle.requestId,
          ifAbsent: true,
          input: { type: "JournalEntry:Agent", body: "東京\n\nExact content", title: "Deployment" },
        },
        agent,
      ),
    )
    const detail = await f.run(f.journal.noteRead(target, saved.noteId, agent))
    expect(detail.body).toBe("東京\n\nExact content")
    expect(detail.summary.generatedAt).toBe(new Date(f.clock.at).toISOString())
    expect(detail.summary.documentRevision).toBe(Journal.fingerprint(detail.document))
    expect((await f.run(f.journal.noteSearch(target, { text: "東京" }, agent))).total).toBe(1)
    expect((await f.run(f.journal.noteIndex(target, {}, agent))).markdown).toContain(saved.noteId)
    expect(await f.run(f.journal.operation(target, { requestId: handle.requestId }, agent))).toEqual(saved)
    for (const method of ["read", "append", "header", "markdown", "list"]) expect(method in f.journal).toBe(false)
    expect(await Bun.file(Journal.journalPathForProject(f.paths.home, project.projectRoot)).exists()).toBe(false)
    const update = await f.run(f.journal.request(target, agent))
    const updated = await f.run(
      f.journal.noteUpdate(
        target,
        saved.noteId,
        {
          requestId: update.requestId,
          expectedRevision: saved.documentRevision,
          input: { type: "JournalEntry:Agent", body: "Revised" },
        },
        agent,
      ),
    )
    expect(updated.documentRevision).not.toBe(saved.documentRevision)
    const operator: Note.Principal = {
      ...agent,
      id: "operator",
      invoker: "operator",
      append: false,
      update: false,
      archive: true,
    }
    const archive = await f.run(f.journal.request(target, operator))
    expect(
      (
        await f.run(
          f.journal.noteDelete(
            target,
            saved.noteId,
            { requestId: archive.requestId, expectedRevision: updated.documentRevision, reason: "retire" },
            operator,
          ),
        )
      ).committed,
    ).toBe(true)
    expect((await f.run(f.journal.noteList(target, {}, operator))).total).toBe(0)
    expect((await f.run(f.journal.noteList(target, { archive: true }, operator))).total).toBe(1)
  })

  test("post-publication index failure declares a commit and recovers without duplicate append", async () => {
    await using f = await serviceFixture({
      fault: (point) => {
        if (point === "state") throw new Error("index offline")
      },
    })
    const target: Note.Target = { key: "global", displayName: "Global" }
    const handle = await f.run(f.journal.request(target, agent))
    const input: Note.Append = {
      requestId: handle.requestId,
      ifAbsent: true,
      input: { type: "Entry", body: "survives" },
    }
    const saved = await f.run(f.journal.noteAppend(target, input, agent))
    expect(saved).toMatchObject({ committed: true, projectionStatus: { index: "pending", memory: "pending" } })
    const reopened = Journal.make(f.paths, { now: () => f.clock.at, enabled: () => true })
    expect((await f.run(reopened.noteAppend(target, input, agent))).noteId).toBe(saved.noteId)
    expect((await f.run(reopened.noteList(target, {}, agent))).total).toBe(1)
    expect(
      (await f.run(reopened.operation(target, { operationId: saved.operationId }, agent))).projectionStatus.index,
    ).toBe("current")
  })

  test("maintenance uses exact revisions, records reviews and cannot bypass protection", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    const saved = await f.run(
      f.journal.noteAppend(
        target,
        { requestId: (await f.run(f.journal.request(target, agent))).requestId, ifAbsent: true, input: { type: "Entry", body: "fact" } },
        agent,
      ),
    )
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
          reason: "preserve operator approved reference",
        },
        operator,
      ),
    )
    const updateHandle = await f.run(f.journal.request(target, agent))
    await expect(
      f.run(
        f.journal.noteUpdate(
          target,
          saved.noteId,
          {
            requestId: updateHandle.requestId,
            expectedRevision: protectedResult.documentRevision,
            input: { type: "Entry", body: "bypass" },
          },
          agent,
        ),
      ),
    ).rejects.toMatchObject({ code: "note-protected" })
    const archiveHandle = await f.run(f.journal.request(target, operator))
    await expect(
      f.run(
        f.journal.noteDelete(
          target,
          saved.noteId,
          { requestId: archiveHandle.requestId, expectedRevision: protectedResult.documentRevision, reason: "should remain" },
          operator,
        ),
      ),
    ).rejects.toMatchObject({ code: "note-protected" })
    const unprotectHandle = await f.run(f.journal.request(target, operator))
    const unprotected = await f.run(
      f.journal.setProtected(
        target,
        saved.noteId,
        {
          requestId: unprotectHandle.requestId,
          expectedRevision: protectedResult.documentRevision,
          protected: false,
          confirmation: "UNPROTECT JOURNAL NOTE",
          reason: "authorized maintenance",
        },
        operator,
      ),
    )
    const reviewer: Note.Principal = { ...agent, review: true }
    const reviewHandle = await f.run(f.journal.request(target, reviewer))
    const flagged = await f.run(
      f.journal.flagForReview(
        target,
        saved.noteId,
        {
          requestId: reviewHandle.requestId,
          expectedRevision: unprotected.documentRevision,
          kind: "contradiction",
          confidence: 0.9,
          reason: "conflicts with confirmed result",
          source: "campaign:deploy-check",
          ruleVersion: "review-1",
          relatedActions: ["inspect"]
        },
        reviewer,
      ),
    )
    const detail = await f.run(f.journal.noteRead(target, saved.noteId, agent))
    expect(detail.summary.pendingReview).toBe(true)
    expect(flagged.documentRevision).not.toBe(unprotected.documentRevision)
    const archiveAgain = await f.run(f.journal.request(target, operator))
    const archived = await f.run(
      f.journal.noteDelete(
        target,
        saved.noteId,
        { requestId: archiveAgain.requestId, expectedRevision: flagged.documentRevision, reason: "archive test" },
        operator,
      ),
    )
    const restoreHandle = await f.run(f.journal.request(target, operator))
    const restored = await f.run(
      f.journal.restore(
        target,
        saved.noteId,
        { requestId: restoreHandle.requestId, expectedRevision: archived.documentRevision, reason: "restore test" },
        operator,
      ),
    )
    expect(restored.committed).toBe(true)
    expect((await f.run(f.journal.noteRead(target, saved.noteId, operator))).summary.archived).toBe(false)
    expect((await f.run(f.journal.storageStats(target, { ...operator, maintenance: true, stats: true }))).notes).toBe(1)
    expect((await f.run(f.journal.agingCandidates(target, operator))).protectedSpared).toEqual([])
  })

  test("reinforcement is operational only and restores recover by stable note identity", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    const saved = await f.run(
      f.journal.noteAppend(
        target,
        { requestId: (await f.run(f.journal.request(target, agent))).requestId, ifAbsent: true, input: { type: "Entry", body: "fact" } },
        agent,
      ),
    )
    const reinforced = await f.run(
      f.journal.reinforce(
        target,
        saved.noteId,
        {
          requestId: (await f.run(f.journal.request(target, { ...agent, reinforce: true }))).requestId,
          expectedRevision: saved.documentRevision,
          evidence: "confirmed useful in two independent tasks",
          source: "campaign:deploy-check",
          ruleVersion: "reinforcement-1",
        },
        { ...agent, reinforce: true },
      ),
    )
    expect(reinforced.documentRevision).toBe(saved.documentRevision)
    expect(reinforced.operationalRevision).toBeGreaterThan(saved.operationalRevision)
    const operator: Note.Principal = {
      ...agent,
      id: "operator",
      invoker: "operator",
      append: false,
      update: false,
      archive: true,
      restore: true,
    }
    const archived = await f.run(
      f.journal.noteDelete(
        target,
        saved.noteId,
        {
          requestId: (await f.run(f.journal.request(target, operator))).requestId,
          expectedRevision: saved.documentRevision,
          reason: "archive for recovery test",
        },
        operator,
      ),
    )
    const interrupted = Journal.make(f.paths, {
      now: () => f.clock.at,
      enabled: () => true,
      fault: (point) => {
        if (point === "publish") throw new Error("stop after rename")
      },
    })
    const handle = await f.run(interrupted.request(target, operator))
    await expect(
      f.run(
        interrupted.restore(
          target,
          saved.noteId,
          { requestId: handle.requestId, expectedRevision: archived.documentRevision, reason: "recover" },
          operator,
        ),
      ),
    ).rejects.toBeDefined()
    const recovered = Journal.make(f.paths, { now: () => f.clock.at, enabled: () => true })
    expect((await f.run(recovered.noteRead(target, saved.noteId, operator))).summary.archived).toBe(false)
    expect((await f.run(recovered.operation(target, { requestId: handle.requestId }, operator))).committed).toBe(true)
  })
})
