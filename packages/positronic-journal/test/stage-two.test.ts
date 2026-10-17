import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Inventory, Journal, Note, Reconciliation } from "../src"
import { serviceFixture } from "./fixture/service"

let root: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "journal-stage-two-"))
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe("Stage II fixture acceptance", () => {
  const operator: Note.Principal = {
    id: "operator",
    invoker: "operator",
    read: true,
    provenance: true,
    append: true,
    update: false,
    archive: false,
    reconcile: true,
    authorizationRevision: "stage-two-fixture",
  }
  test("inventory, backup, conversion, dry-run and idempotent reconciliation compose without touching HOME", async () => {
    const home = join(root, "home")
    const bundle = join(root, "staging", "bundle")
    const source = join(home, "JOURNAL.md")
    await mkdir(home, { recursive: true })
    await writeFile(source, [
      "## 2026-10-14T09:00:00Z · operator",
      "",
      "A decision retained with its original timestamp.",
      "",
      "## 2026-10-14T10:00:00Z · agent",
      "",
      "A second event with identical body.",
      "",
      "## 2026-10-14T11:00:00Z · agent",
      "",
      "A second event with identical body.",
    ].join("\n"))

    const scan = await Inventory.scan({ home }, { convertedAt: "2026-10-14T12:00:00Z" })
    expect(scan.entries).toHaveLength(3)
    const backup = await Inventory.exportBackup({ scan, destination: join(root, "backups", "JOURNAL.md.gz") })
    expect(backup.sourceHash).toBe(scan.sourceHash)
    const reportPath = join(root, "review", "inventory.json")
    await Inventory.exportScan({ ...scan, destination: reportPath })

    await mkdir(join(bundle, "notes"), { recursive: true })
    await Promise.all(scan.entries.map((entry) => writeFile(join(bundle, "notes", `${entry.noteId}.md`), entry.document)))
    const manifest = await Reconciliation.verifyManifest({
      bundlePath: bundle,
      sourceHash: scan.sourceHash,
      expectedCount: scan.entries.length,
      entries: scan.entries,
    })
    expect(manifest.conformant).toBe(true)
    expect(manifest.documentCount).toBe(3)

    const first = await Reconciliation.replayFromInventory({
      inventoryScan: scan,
      bundlePath: bundle,
      inventoryReportPath: reportPath,
      reviewedAt: "2026-10-14T12:05:00Z",
    })
    expect(first).toMatchObject({ mode: "dry-run", wouldPublish: 0, wouldSkip: 3 })
    expect(first.projections.map((item) => item.action)).toEqual(["skip", "skip", "skip"])
    const second = await Reconciliation.replayFromInventory({
      inventoryScan: scan,
      bundlePath: bundle,
      inventoryReportPath: reportPath,
      reviewedAt: "2026-10-14T12:06:00Z",
    })
    expect(second.projections.map((item) => item.requestKey)).toEqual(first.projections.map((item) => item.requestKey))
    expect(await readFile(source, "utf8")).toContain("A decision retained")
  })

  test("five scanned entries apply and replay idempotently in 3→1→5→2→4 order", async () => {
    await using f = await serviceFixture()
    const sourceHome = join(root, "five-entry-source")
    const source = join(sourceHome, "JOURNAL.md")
    await mkdir(sourceHome, { recursive: true })
    await writeFile(source, [1, 2, 3, 4, 5].flatMap((index) => [
      `## 2026-10-14T${String(8 + index).padStart(2, "0")}:00:00Z · agent`,
      "",
      `Stage II entry ${index} with unique evidence.`,
      "",
    ]).join("\n"))

    const scan = await Inventory.scan({ home: sourceHome }, { convertedAt: "2026-10-14T14:00:00Z" })
    expect(scan.entries).toHaveLength(5)
    const backup = await Inventory.exportBackup({ scan, destination: join(root, "five-entry-backup.gz") })
    expect(backup.sourceHash).toBe(scan.sourceHash)
    const reportPath = join(root, "five-entry-inventory.json")
    await Inventory.exportScan({ ...scan, destination: reportPath })
    const stagedBundle = join(root, "staged-bundle")
    await mkdir(join(stagedBundle, "notes"), { recursive: true })
    await Promise.all(scan.entries.map((entry) => writeFile(join(stagedBundle, "notes", `${entry.noteId}.md`), entry.document)))
    const reviewed = await Reconciliation.verifyManifest({
      bundlePath: stagedBundle,
      sourceHash: scan.sourceHash,
      expectedCount: 5,
      entries: scan.entries,
    })
    expect(reviewed.conformant).toBe(true)

    const target: Note.Target = { key: "global", displayName: "Global" }
    const journal = Journal.make(f.paths, { now: () => f.clock.at, enabled: () => true })
    // Inventory positions are zero-based; this is the requested
    // one-based operator order 3→1→5→2→4.
    const order = [2, 0, 4, 1, 3]
    const orderedScan = { ...scan, entries: order.map((position) => scan.entries.find((entry) => entry.position === position)!) }
    const applyInput = {
      journal: journal as unknown as import("../src/bundle-store").BundleJournalStore,
      home: f.paths.home,
      target,
      principal: operator,
      sourceHash: scan.sourceHash,
      inventoryReportPath: reportPath,
      reviewedAt: "2026-10-14T14:05:00Z",
      inventoryScan: orderedScan,
      dryRun: false,
    }
    const applied = await Reconciliation.apply(applyInput)
    expect(applied).toMatchObject({ published: 5, skipped: 0, rejected: 0 })
    expect(applied.projections.map((item) => item.noteId)).toEqual(orderedScan.entries.map((entry) => entry.noteId))
    expect(new Set(applied.projections.map((item) => item.documentRevision)).size).toBe(5)

    const repeated = await Reconciliation.apply(applyInput)
    expect(repeated).toMatchObject({ published: 0, skipped: 5, rejected: 0 })
    expect(repeated.projections.map((item) => item.action)).toEqual(Array(5).fill("skipped"))

    const replay = await Reconciliation.replayFromInventory({
      inventoryScan: orderedScan,
      bundlePath: stagedBundle,
      inventoryReportPath: reportPath,
      reviewedAt: "2026-10-14T14:06:00Z",
    })
    expect(replay.projections.map((item) => item.action)).toEqual(Array(5).fill("skip"))
    const published = await f.run(journal.noteList(target, {}, operator))
    expect(published.items.map((item) => item.noteId).sort()).toEqual(scan.entries.map((entry) => entry.noteId).sort())
    expect(await readFile(source, "utf8")).toContain("Stage II entry 5")
  })
})
