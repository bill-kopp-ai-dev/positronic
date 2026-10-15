import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Inventory, Reconciliation } from "../src"

let root: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "journal-stage-two-"))
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe("Stage II fixture acceptance", () => {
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
})
