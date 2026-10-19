import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Inventory, Reconciliation, JournalMigration } from "../src"

let root: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "journal-reconciliation-"))
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe("journal reconciliation", () => {
  test("verifyBundle is read-only and reports an empty diagnostics set for a fresh root", async () => {
    const result = await Reconciliation.verifyBundle({ bundlePath: root })
    expect(result.conformant).toBe(true)
    expect(result.diagnostics).toEqual([])
    expect(result.documentCount).toBe(0)
    expect(result.checkedAt).toMatch(/^1970-/)
  })

  test("replay is pure, deterministic, and rejects any non-dry-run mode", () => {
    const entries = JournalMigration.convertLegacyEntries({
      sourceHash: "a".repeat(64),
      convertedAt: "2026-10-14T12:00:00Z",
      entries: [
        { position: 0, timestamp: 1791990000000, author: "operator", body: "one" },
        { position: 1, timestamp: 1791990000000, author: "agent/session-a", body: "two" },
      ],
    })

    const first = Reconciliation.replay({
      sourceHash: "a".repeat(64),
      entries,
      bundlePath: "bundle-a",
      reviewedAt: "2026-10-14T12:00:00Z",
      inventoryReportPath: "report.json",
      mode: "dry-run",
    })
    const second = Reconciliation.replay({
      sourceHash: "a".repeat(64),
      entries,
      bundlePath: "bundle-a",
      reviewedAt: "2026-10-14T12:00:00Z",
      inventoryReportPath: "report.json",
      mode: "dry-run",
    })

    expect(first.mode).toBe("dry-run")
    expect(first.projections).toHaveLength(2)
    expect(first.projections[0].requestKey).toBe(second.projections[0].requestKey)
    expect(first.wouldPublish).toBe(2)
    expect(() =>
      Reconciliation.replay({
        sourceHash: "a".repeat(64),
        entries,
        bundlePath: "bundle-a",
        reviewedAt: "2026-10-14T12:00:00Z",
        inventoryReportPath: "report.json",
        mode: "apply" as never,
      }),
    ).toThrow()
  })

  test("replay rejects bad sourceHash and duplicate positions deterministically", () => {
    const entries = JournalMigration.convertLegacyEntries({
      sourceHash: "b".repeat(64),
      convertedAt: "2026-10-14T12:00:00Z",
      entries: [{ position: 0, timestamp: 1791990000000, author: "operator", body: "only" }],
    })
    expect(() =>
      Reconciliation.replay({
        sourceHash: "not-hex",
        entries,
        bundlePath: "bundle-a",
        reviewedAt: "2026-10-14T12:00:00Z",
        inventoryReportPath: "report.json",
      }),
    ).toThrow()
    const tampered = [...entries, entries[0]]
    expect(() =>
      Reconciliation.replay({
        sourceHash: "b".repeat(64),
        entries: tampered,
        bundlePath: "bundle-a",
        reviewedAt: "2026-10-14T12:00:00Z",
        inventoryReportPath: "report.json",
      }),
    ).toThrow()
  })

  test("manifest verification and replay detect drift and skip notes already converted", async () => {
    const legacyHome = join(root, "legacy")
    await mkdir(legacyHome, { recursive: true })
    await writeFile(join(legacyHome, "JOURNAL.md"), ["## 2026-10-14T09:00:00Z · operator", "", "Original entry"].join("\n"))
    const scan = await Inventory.scan({ home: legacyHome }, { convertedAt: "2026-10-14T12:00:00Z" })
    const reportPath = join(root, "inventory.json")
    await Inventory.exportScan({ ...scan, destination: reportPath })
    const bundle = join(root, "bundle")
    await mkdir(join(bundle, "notes"), { recursive: true })
    await writeFile(join(bundle, "notes", `${scan.entries[0].noteId}.md`), scan.entries[0].document)

    const verified = await Reconciliation.verifyManifest({
      bundlePath: bundle,
      sourceHash: scan.sourceHash,
      expectedCount: scan.entries.length,
      entries: scan.entries,
    })
    expect(verified.diagnostics).toEqual([])
    const replay = await Reconciliation.replayFromInventory({
      inventoryScan: scan,
      bundlePath: bundle,
      reviewedAt: "2026-10-14T13:00:00Z",
      inventoryReportPath: reportPath,
    })
    expect(replay).toMatchObject({ wouldPublish: 0, wouldSkip: 1, projections: [{ action: "skip" }] })

    await writeFile(join(bundle, "notes", `${scan.entries[0].noteId}.md`), "changed")
    const diverged = await Reconciliation.verifyManifest({
      bundlePath: bundle,
      sourceHash: scan.sourceHash,
      expectedCount: scan.entries.length,
      entries: scan.entries,
    })
    expect(diverged.conformant).toBe(false)
    expect(diverged.diagnostics.map((item) => item.code)).toContain("manifest-note-diverged")
    await expect(Reconciliation.replayFromInventory({
      inventoryScan: scan,
      bundlePath: bundle,
      reviewedAt: "2026-10-14T13:00:00Z",
      inventoryReportPath: reportPath,
    })).rejects.toThrow()
  })
})
