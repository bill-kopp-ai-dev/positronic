import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { JournalOutbox } from "../src"
import type { SourceDescription } from "../src/source"

let root: string
let path: string
const source: SourceDescription = {
  bundleId: "bundle-a",
  noteId: "note-a",
  sourceId: "source-a",
  sourceRevision: "a".repeat(64),
  projectKey: "project-a",
  access: "project",
  observedAt: "2026-10-14T00:00:00Z",
  title: "Title",
  summary: "Summary",
  content: "Content",
  metadata: { "journal.entry": "true" },
  links: [],
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "journal-outbox-"))
  path = join(root, "journal-state", "outbox.sqlite")
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe("durable Journal outbox", () => {
  test("an absent outbox is empty and restore requires a newly queued revision", async () => {
    const box = new JournalOutbox.Outbox(path)
    expect(box.claimDue()).toEqual([])
    expect(box.status()).toMatchObject({ pending: 0, sent: 0, dead: 0 })
    expect(box.publishedSources().size).toBe(0)

    const old = await box.enqueue({ source, authorizationRevision: "auth-1", createdAt: 10 })
    box.claimDue({ now: 10 })
    box.markSent(old.id, "old-evidence", 11)
    box.markPublished(old.id)
    box.suppressSource(source.sourceId, "archived", 12)
    expect(() => box.restoreSource(source.sourceId, source.sourceRevision, 13)).toThrow()

    const restored = { ...source, sourceRevision: "b".repeat(64) }
    const next = await box.enqueue({ source: restored, authorizationRevision: "auth-1", createdAt: 14 })
    box.restoreSource(source.sourceId, restored.sourceRevision, 15)
    expect(box.publishedSources().size).toBe(0)
    box.claimDue({ now: 15 })
    box.markSent(next.id, "new-evidence", 16)
    box.markPublished(next.id)
    expect(box.publishedSources()).toEqual(new Set([`${source.sourceId}:${restored.sourceRevision}`]))
  })

  test("enqueue is idempotent and pending intent survives reopening", async () => {
    const first = await new JournalOutbox.Outbox(path).enqueue({ source, authorizationRevision: "auth-1", createdAt: 10 })
    const reopened = new JournalOutbox.Outbox(path)
    const duplicate = await reopened.enqueue({ source, authorizationRevision: "auth-1", createdAt: 11 })

    expect(duplicate.id).toBe(first.id)
    expect(reopened.claimDue({ now: 10, leaseMs: 20, limit: 5 })).toMatchObject([
      { id: first.id, status: "pending", attempts: 1, source },
    ])
    expect(reopened.claimDue({ now: 29 })).toEqual([])
    expect(reopened.claimDue({ now: 30 })[0]).toMatchObject({ id: first.id, attempts: 2 })
    reopened.markSent(first.id, "evidence-a", 31)
    expect(reopened.publishedSources().has(`${source.sourceId}:${source.sourceRevision}`)).toBe(false)
    reopened.markPublished(first.id)
    expect(reopened.publishedSources().has(`${source.sourceId}:${source.sourceRevision}`)).toBe(true)

    const newer = await reopened.enqueue({
      source: { ...source, sourceRevision: "b".repeat(64) },
      authorizationRevision: "auth-1",
      createdAt: 32,
    })
    expect(reopened.publishedSources().size).toBe(0)
    reopened.suppressSource(source.sourceId, "archived", 33)
    expect(reopened.claimDue({ now: 100 }).some((entry) => entry.id === newer.id)).toBe(false)
  })

  test("sent, retry, permanent failure, and source cancellation have bounded states", async () => {
    const box = new JournalOutbox.Outbox(path)
    const one = await box.enqueue({ source, authorizationRevision: "auth-1", createdAt: 10 })
    box.claimDue({ now: 10 })
    expect(box.retry(one.id, "temporary backend failure", 50).nextRetryAt).toBe(50)
    expect(box.claimDue({ now: 49 })).toEqual([])
    box.claimDue({ now: 50 })
    expect(box.markSent(one.id, "evidence-1", 60)).toMatchObject({ status: "sent", memoryEvidenceID: "evidence-1" })

    const second = await box.enqueue({
      source: { ...source, noteId: "note-b", sourceId: "source-b" },
      authorizationRevision: "auth-1",
      createdAt: 20,
    })
    expect(box.markDead(second.id, "source authorization revoked").status).toBe("dead")

    const third = await box.enqueue({
      source: { ...source, noteId: "note-c", sourceId: "source-c" },
      authorizationRevision: "auth-1",
      createdAt: 30,
    })
    expect(box.cancelSource("source-c", "archived")).toBe(1)
    expect(box.status()).toMatchObject({ pending: 0, sent: 1, dead: 2, lastError: "archived" })
    expect(() => box.markSent(one.id, "different-evidence", 70)).toThrow()
    expect(third.status).toBe("pending")
  })

  test("capacity is enforced before accepting another durable intent", async () => {
    const box = new JournalOutbox.Outbox(path, { rows: 1, payloadBytes: 1024 })
    await box.enqueue({ source, authorizationRevision: "auth-1" })
    await expect(
      box.enqueue({
        source: { ...source, noteId: "note-b", sourceId: "source-b" },
        authorizationRevision: "auth-1",
      }),
    ).rejects.toThrow()
  })
})

test("projection diagnostics distinguish missing, queued, retrying, failed, superseded and suppressed revisions", async () => {
  const box = new JournalOutbox.Outbox(path)
  expect(box.sourceProjection(source.sourceId, source.sourceRevision)).toMatchObject({
    memory: "unavailable", memoryDiagnostic: { state: "not-enqueued", retryable: false },
  })
  const queued = await box.enqueue({ source, authorizationRevision: "auth-1", createdAt: 10 })
  expect(box.sourceProjection(source.sourceId, source.sourceRevision)).toMatchObject({
    memory: "pending", memoryDiagnostic: { state: "queued", retryable: true, attempts: 0 },
  })
  box.claimDue({ now: 10 })
  box.retry(queued.id, "private backend error must not escape", 100)
  const retrying = box.sourceProjection(source.sourceId, source.sourceRevision)
  expect(retrying).toMatchObject({
    memory: "pending", memoryDiagnostic: { state: "retrying", retryable: true, nextRetryAt: 100, attempts: 1 },
  })
  expect(JSON.stringify(retrying)).not.toContain("private backend")
  box.markDead(queued.id, "permanent failure")
  expect(box.sourceProjection(source.sourceId, source.sourceRevision)).toMatchObject({
    memory: "unavailable", memoryDiagnostic: { state: "failed", retryable: false },
  })
  expect(box.hasRecoverable()).toBeFalse()
  const newer = { ...source, sourceRevision: "c".repeat(64) }
  const next = await box.enqueue({ source: newer, authorizationRevision: "auth-1" })
  box.markSent(next.id, "evidence-new")
  expect(box.sourceStatus(newer.sourceId, newer.sourceRevision)).toBe("pending")
  box.markPublished(next.id)
  expect(box.sourceStatus(newer.sourceId, newer.sourceRevision)).toBe("synced")
  expect(box.sourceProjection(source.sourceId, source.sourceRevision).memoryDiagnostic?.state).toBe("stale")
  box.suppressSource(source.sourceId, "cooled")
  expect(box.sourceProjection(newer.sourceId, newer.sourceRevision).memoryDiagnostic?.state).toBe("ineligible")
})
