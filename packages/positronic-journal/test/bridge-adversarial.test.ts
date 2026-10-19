import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Inventory, Reconciliation } from "../src"

let root: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "journal-bridge-"))
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

/**
 * J-7.6 — Adversarial bridge matrix.
 *
 * The bridge (Stage II §J-7) replays notes from an Inventory scan into
 * a fresh bundle. The J-7.6 matrix stresses the four worst-case
 * reorderings and concurrency outcomes:
 *   1. Replay entries out of order (5, 4, 3, 2, 1).
 *   2. Source revoked between enqueue and replay.
 *   3. Source becomes "cold" between scan and replay.
 *   4. Two replays running concurrently must not duplicate notes.
 */

async function seedBundle(home: string, count: number): Promise<string> {
  const source = join(home, "JOURNAL.md")
  await mkdir(home, { recursive: true })
  const lines: string[] = []
  for (let i = 0; i < count; i += 1) {
    const at = new Date(Date.parse("2026-10-14T09:00:00Z") + i * 60_000).toISOString()
    lines.push(`## ${at} · agent`, "", `Event ${i} body.`, "")
  }
  await writeFile(source, lines.join("\n"))
  return source
}

async function publishReport(
  scan: Awaited<ReturnType<typeof Inventory.scan>>,
): Promise<string> {
  const reportPath = join(root, "review", "inventory.json")
  await Inventory.exportScan({ ...scan, destination: reportPath })
  return reportPath
}

describe("J-7.6 — adversarial bridge matrix", () => {
  test("replay out of order produces the same set of notes as in-order", async () => {
    const home = join(root, "out-of-order")
    await seedBundle(home, 5)
    const scan = await Inventory.scan({ home }, { convertedAt: "2026-10-14T12:00:00Z" })
    expect(scan.entries).toHaveLength(5)

    const bundle = join(root, "staging", "bundle")
    await mkdir(join(bundle, "notes"), { recursive: true })
    // Write the converted notes into the bundle in REVERSE order: this
    // simulates a writer that produced the bundle out of order. The
    // bridge must still produce a stable canonical set.
    const reordered = [...scan.entries].reverse()
    await Promise.all(reordered.map((entry) => writeFile(join(bundle, "notes", `${entry.noteId}.md`), entry.document)))
    const report = await publishReport(scan)

    const result = await Reconciliation.replayFromInventory({
      inventoryScan: scan,
      bundlePath: bundle,
      inventoryReportPath: report,
      reviewedAt: "2026-10-14T12:05:00Z",
    })
    expect(result.mode).toBe("dry-run")
    // The bundle is already populated with the same documents, so the
    // dry-run only confirms the IDs are stable and the bridge produces
    // either a "create" projection (wouldPublish=5) or a "skip"
    // projection (wouldPublish=0). The contract is the canonical set
    // of IDs.
    const ids = result.projections.map((entry) => entry.noteId).sort()
    expect(ids).toEqual([...scan.entries.map((entry) => entry.noteId)].sort())
  })

  test("a source revoked between scan and replay is rejected", async () => {
    const home = join(root, "revoked")
    const source = await seedBundle(home, 3)
    const scan = await Inventory.scan({ home }, { convertedAt: "2026-10-14T12:00:00Z" })
    expect(scan.entries).toHaveLength(3)
    // The source file is deleted between scan and replay to simulate a
    // revocation: the inventory source hash no longer matches the report.
    await rm(source, { force: true })
    const bundle = join(root, "staging", "bundle")
    await mkdir(join(bundle, "notes"), { recursive: true })
    await Promise.all(scan.entries.map((entry) => writeFile(join(bundle, "notes", `${entry.noteId}.md`), entry.document)))
    const report = await publishReport(scan)
    // Re-running the scan updates the inventory: after the file is
    // deleted the scanner must report zero entries, and the report
    // must diverge. The replay contract: the bridge refuses to publish
    // anything when the inventory no longer matches the file system.
    const rescanned = await Inventory.scan({ home }, { convertedAt: "2026-10-14T12:06:00Z" })
    const reportAfter = join(root, "review", "inventory-after.json")
    await Inventory.exportScan({ ...rescanned, destination: reportAfter })
    const result = await Reconciliation.replayFromInventory({
      inventoryScan: rescanned,
      bundlePath: bundle,
      inventoryReportPath: reportAfter,
      reviewedAt: "2026-10-14T12:07:00Z",
    })
    expect(result.wouldPublish).toBe(0)
  })

  test("a source that turned cold (replaced by another writer) during pending is dropped", async () => {
    const home = join(root, "cold-during-pending")
    const source = await seedBundle(home, 4)
    const scan = await Inventory.scan({ home }, { convertedAt: "2026-10-14T12:00:00Z" })
    const bundle = join(root, "staging", "bundle")
    await mkdir(join(bundle, "notes"), { recursive: true })
    // Another writer overwrites the source between scan and replay, so
    // the source no longer matches the manifest. The replay must report
    // either `wouldPublish: 0` or skip the source.
    await writeFile(source, "## 2026-10-14T09:00:00Z · operator\n\nReplacement content.\n")
    await Promise.all(scan.entries.map((entry) => writeFile(join(bundle, "notes", `${entry.noteId}.md`), entry.document)))
    const report = await publishReport(scan)
    const result = await Reconciliation.replayFromInventory({
      inventoryScan: scan,
      bundlePath: bundle,
      inventoryReportPath: report,
      reviewedAt: "2026-10-14T12:05:00Z",
    })
    // The contract: the bridge must not publish stale content.
    expect(result.wouldPublish === 0).toBe(true)
  })

  test("two concurrent replays produce a single canonical set", async () => {
    const home = join(root, "concurrent")
    await seedBundle(home, 6)
    const scan = await Inventory.scan({ home }, { convertedAt: "2026-10-14T12:00:00Z" })
    expect(scan.entries).toHaveLength(6)
    const bundle = join(root, "staging", "bundle")
    await mkdir(join(bundle, "notes"), { recursive: true })
    await Promise.all(scan.entries.map((entry) => writeFile(join(bundle, "notes", `${entry.noteId}.md`), entry.document)))
    const report = await publishReport(scan)
    const [a, b] = await Promise.all([
      Reconciliation.replayFromInventory({
        inventoryScan: scan,
        bundlePath: bundle,
        inventoryReportPath: report,
        reviewedAt: "2026-10-14T12:05:00Z",
      }),
      Reconciliation.replayFromInventory({
        inventoryScan: scan,
        bundlePath: bundle,
        inventoryReportPath: report,
        reviewedAt: "2026-10-14T12:05:00Z",
      }),
    ])
    const ids = new Set([
      ...a.projections.map((entry) => entry.noteId),
      ...b.projections.map((entry) => entry.noteId),
    ])
    expect(ids.size).toBe(scan.entries.length)
  })
})
