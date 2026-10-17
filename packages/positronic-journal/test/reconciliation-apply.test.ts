import { describe, expect, test } from "bun:test"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { Reconciliation, JournalMigration, Okf, Note, Inventory, Journal } from "../src"
import { serviceFixture, agent } from "./fixture/service"

function makeDocument(body: string, type = "Entry") {
  return Okf.serialize({ type, title: type, status: "stable", generated: { at: "2026-10-14T15:00:00Z" } }, body)
}
const operator: Note.Principal = {
  id: "operator",
  invoker: "operator",
  read: true,
  provenance: true,
  append: true,
  update: false,
  archive: false,
  reconcile: true,
  authorizationRevision: "fixture",
}

describe("J-8.3/.4 — reconciliation apply with idempotent manifest", () => {
  test("dry-run reports all entries without publishing", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    const entries = JournalMigration.convertLegacyEntries({
      sourceHash: "b".repeat(64),
      entries: [
        { position: 0, timestamp: 1791990000000, author: "operator", body: "first", references: [] },
        { position: 1, timestamp: 1791990000000, author: "agent/s", body: "second", references: [] },
      ],
      convertedAt: "2026-10-14T15:00:00Z",
    })
    const reportPath = join(f.root, "inventory-report.json")
    await writeFile(
      reportPath,
      JSON.stringify({
        schema: "positronic/inventory-report@v1",
        sourceHash: "b".repeat(64),
        entryCount: entries.length,
        entries: entries.map((entry) => ({
          noteId: entry.noteId,
          position: entry.position,
          documentHash: entry.documentHash,
        })),
      }),
    )

    const scan: Awaited<ReturnType<typeof Inventory.scan>> = {
      target: { home: f.paths.home },
      entries,
      sourceHash: "b".repeat(64),
      format: "v1-markdown-marker",
      scannedAt: "2026-10-14T15:00:00Z",
    }

    const result = await Reconciliation.apply({
      journal: Journal.make(f.paths, { now: () => f.clock.at, enabled: () => true }) as unknown as import("../src/bundle-store").BundleJournalStore,
      home: f.paths.home,
      target,
      principal: operator,
      sourceHash: scan.sourceHash,
      inventoryReportPath: reportPath,
      reviewedAt: "2026-10-14T16:00:00Z",
      inventoryScan: scan,
      dryRun: true,
    })

    expect(result.dryRun).toBe(true)
    expect(result.published).toBe(0)
    expect(result.skipped).toBe(entries.length)
    expect(result.rejected).toBe(0)
  })

  test("apply publishes entries through noteAppend and is idempotent on re-run", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    const entries = JournalMigration.convertLegacyEntries({
      sourceHash: "c".repeat(64),
      entries: [{ position: 0, timestamp: 1791990000000, author: "operator", body: "single fact", references: [] }],
      convertedAt: "2026-10-14T15:00:00Z",
    })
    const reportPath = join(f.root, "inventory-report.json")
    await writeFile(
      reportPath,
      JSON.stringify({
        schema: "positronic/inventory-report@v1",
        sourceHash: "c".repeat(64),
        entryCount: entries.length,
        entries: entries.map((entry) => ({
          noteId: entry.noteId,
          position: entry.position,
          documentHash: entry.documentHash,
        })),
      }),
    )
    const scan: Awaited<ReturnType<typeof Inventory.scan>> = {
      target: { home: f.paths.home },
      entries,
      sourceHash: "c".repeat(64),
      format: "v1-markdown-marker",
      scannedAt: "2026-10-14T15:00:00Z",
    }

    const journal = Journal.make(f.paths, { now: () => f.clock.at, enabled: () => true })

    const result1 = await Reconciliation.apply({
      journal: journal as unknown as import("../src/bundle-store").BundleJournalStore,
      home: f.paths.home,
      target,
      principal: operator,
      sourceHash: scan.sourceHash,
      inventoryReportPath: reportPath,
      reviewedAt: "2026-10-14T16:00:00Z",
      inventoryScan: scan,
      dryRun: false,
    })
    expect(result1.dryRun).toBe(false)
    expect(result1.published).toBe(entries.length)
    expect(result1.rejected).toBe(0)

    const result2 = await Reconciliation.apply({
      journal: journal as unknown as import("../src/bundle-store").BundleJournalStore,
      home: f.paths.home,
      target,
      principal: operator,
      sourceHash: scan.sourceHash,
      inventoryReportPath: reportPath,
      reviewedAt: "2026-10-14T16:00:00Z",
      inventoryScan: scan,
      dryRun: false,
    })
    // Re-run must not duplicate: ifAbsent returns the original
    // mutation result and the action marker classifies it as
    // skipped. Idempotency at the journal level means no second note
    // is created.
    expect(result2).toMatchObject({ published: 0, skipped: entries.length, rejected: 0 })
    expect(result2.projections.map((item) => item.action)).toEqual(Array(entries.length).fill("skipped"))
    const list = await Effect.runPromise(journal.noteList(target, {}, operator))
    const matches = list.items.filter((item) => entries.some((entry) => entry.noteId === item.noteId))
    expect(matches.map((item) => item.noteId).sort()).toEqual(entries.map((entry) => entry.noteId).sort())
    expect(list.items).toHaveLength(entries.length)
  })

  test("source-hash drift between scan and report rejects apply", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    const reportPath = join(f.root, "inventory-report.json")
    await writeFile(
      reportPath,
      JSON.stringify({
        schema: "positronic/inventory-report@v1",
        sourceHash: "d".repeat(64),
        entryCount: 0,
        entries: [],
      }),
    )
    const journal = Journal.make(f.paths, { now: () => f.clock.at, enabled: () => true })
    await expect(
      Reconciliation.apply({
        journal: journal as unknown as import("../src/bundle-store").BundleJournalStore,
        home: f.paths.home,
        target,
        principal: agent,
        sourceHash: "e".repeat(64),
        inventoryReportPath: reportPath,
        reviewedAt: "2026-10-14T16:00:00Z",
        inventoryScan: {
          target: { home: f.paths.home },
          entries: [],
          sourceHash: "e".repeat(64),
          format: "v1-markdown-marker",
          scannedAt: "2026-10-14T15:00:00Z",
        },
        dryRun: false,
      }),
    ).rejects.toMatchObject({ reason: "conflict", code: "apply-source-hash-drift" })
  })

  test("per-entry manifest hash drift against the scan is rejected before publishing", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    const entries = JournalMigration.convertLegacyEntries({
      sourceHash: "1".repeat(64),
      entries: [{ position: 0, timestamp: 1791990000000, author: "operator", body: "manifest hash", references: [] }],
      convertedAt: "2026-10-14T15:00:00Z",
    })
    const reportPath = join(f.root, "inventory-report.json")
    await writeFile(reportPath, JSON.stringify({
      schema: "positronic/inventory-report@v1",
      sourceHash: "1".repeat(64),
      entryCount: entries.length,
      entries: entries.map((entry) => ({
        noteId: entry.noteId,
        position: entry.position,
        documentHash: "2".repeat(64),
      })),
    }))
    const journal = Journal.make(f.paths, { now: () => f.clock.at, enabled: () => true })
    await expect(Reconciliation.apply({
      journal: journal as unknown as import("../src/bundle-store").BundleJournalStore,
      home: f.paths.home,
      target,
      principal: agent,
      sourceHash: "1".repeat(64),
      inventoryReportPath: reportPath,
      reviewedAt: "2026-10-14T16:00:00Z",
      inventoryScan: {
        target: { home: f.paths.home },
        entries,
        sourceHash: "1".repeat(64),
        format: "v1-markdown-marker",
        scannedAt: "2026-10-14T15:00:00Z",
      },
      dryRun: false,
    })).rejects.toMatchObject({ reason: "conflict", code: "apply-manifest-drift" })
    expect((await f.run(journal.noteList(target, {}, agent))).items).toHaveLength(0)
  })

  test("document hash divergence in the scan rejects the entry", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    const entries = JournalMigration.convertLegacyEntries({
      sourceHash: "f".repeat(64),
      entries: [{ position: 0, timestamp: 1791990000000, author: "operator", body: "tamper me", references: [] }],
      convertedAt: "2026-10-14T15:00:00Z",
    })
    // Simulate manifest tampering by mutating documentHash while
    // keeping the document body intact — validateManifest flags it.
    const tampered = entries.map((entry, index) =>
      index === 0 ? { ...entry, documentHash: "0".repeat(64) } : entry,
    )
    const reportPath = join(f.root, "inventory-report.json")
    await writeFile(
      reportPath,
      JSON.stringify({
        schema: "positronic/inventory-report@v1",
        sourceHash: "f".repeat(64),
        entryCount: tampered.length,
        entries: tampered.map((entry) => ({
          noteId: entry.noteId,
          position: entry.position,
          documentHash: entry.documentHash,
        })),
      }),
    )
    const scan: Awaited<ReturnType<typeof Inventory.scan>> = {
      target: { home: f.paths.home },
      entries: tampered,
      sourceHash: "f".repeat(64),
      format: "v1-markdown-marker",
      scannedAt: "2026-10-14T15:00:00Z",
    }
    const journal = Journal.make(f.paths, { now: () => f.clock.at, enabled: () => true })
    await expect(
      Reconciliation.apply({
        journal: journal as unknown as import("../src/bundle-store").BundleJournalStore,
        home: f.paths.home,
        target,
        principal: agent,
        sourceHash: scan.sourceHash,
        inventoryReportPath: reportPath,
        reviewedAt: "2026-10-14T16:00:00Z",
        inventoryScan: scan,
        dryRun: false,
      }),
    ).rejects.toMatchObject({ reason: "conflict", code: "legacy-manifest-mismatch" })
  })
})

import { Effect } from "effect"
