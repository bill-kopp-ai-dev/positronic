import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { JournalOutbox, JournalSync } from "../src"
import type { SourceDescription } from "../src/source"

let root: string
const source: SourceDescription = {
  bundleId: "bundle-a", noteId: "note-a", sourceId: "source-a", sourceRevision: "a".repeat(64),
  projectKey: "project-a", access: "project", observedAt: "2026-10-14T00:00:00Z", title: "Title",
  summary: "Summary", content: "Content", metadata: { "journal.entry": "true" }, links: [],
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "journal-sync-"))
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe("Journal outbox replay", () => {
  test("recovers a commit that succeeded before the sent marker was persisted", async () => {
    const outbox = new JournalOutbox.Outbox(join(root, "state.sqlite"))
    const queued = await outbox.enqueue({ source, authorizationRevision: "auth-1", createdAt: 10 })
    const memory = new Map<string, string>()
    let calls = 0
    const adapter = {
      current: async () => ({ source, authorizationRevision: "auth-1" }),
      commit: async (item: SourceDescription) => {
        calls++
        const key = `${item.sourceId}:${item.sourceRevision}`
        const id = memory.get(key) ?? "evidence-stable"
        memory.set(key, id)
        if (calls === 1) throw new Error("simulated crash before outbox acknowledgement")
        return id
      },
    }

    expect(await JournalSync.drain({ outbox, adapter, now: () => 10 })).toMatchObject({ committed: 0, deferred: 1 })
    expect(outbox.status().pending).toBe(1)
    expect(await JournalSync.drain({ outbox, adapter, now: () => 1_010 })).toMatchObject({ committed: 1 })
    expect(outbox.status()).toMatchObject({ pending: 0, sent: 1 })
    expect(memory.size).toBe(1)
    expect(outbox.markSent(queued.id, "evidence-stable").status).toBe("sent")
  })

  test("does not replay an obsolete revision or authorization", async () => {
    const outbox = new JournalOutbox.Outbox(join(root, "state.sqlite"))
    await outbox.enqueue({ source, authorizationRevision: "auth-1", createdAt: 10 })
    let commits = 0
    const result = await JournalSync.drain({
      outbox,
      now: () => 10,
      adapter: {
        current: async () => ({ source: { ...source, sourceRevision: "b".repeat(64) }, authorizationRevision: "auth-2" }),
        commit: async () => { commits++; return "evidence" },
      },
    })

    expect(result).toMatchObject({ skipped: 1, committed: 0 })
    expect(commits).toBe(0)
    expect(outbox.status()).toMatchObject({ pending: 0, dead: 1, lastError: "source-or-authorization-changed" })
  })
})

test("an immediate drain claims only its own intent and leaves another project's backlog recoverable", async () => {
  const outbox = new JournalOutbox.Outbox(join(root, "state.sqlite"))
  const first = await outbox.enqueue({ source, authorizationRevision: "auth-1", createdAt: 10 })
  const other = { ...source, projectKey: "project-b", sourceId: "other-source", noteId: "other-note" }
  const second = await outbox.enqueue({ source: other, authorizationRevision: "auth-2", createdAt: 20 })
  expect(await JournalSync.drain({
    outbox, id: second.id, now: () => 100,
    adapter: {
      current: async () => ({ source: other, authorizationRevision: "auth-2" }),
      commit: async () => "evidence-b",
    },
  })).toMatchObject({ committed: 1, skipped: 0 })
  expect(outbox.status()).toMatchObject({ pending: 1, sent: 1, dead: 0 })
  expect(outbox.hasRecoverable()).toBeTrue()
  expect(outbox.claimDue({ id: first.id, now: 100 })[0]).toMatchObject({ id: first.id, attempts: 1 })
})
