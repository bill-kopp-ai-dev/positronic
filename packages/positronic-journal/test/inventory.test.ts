import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Inventory } from "../src"

let root: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "journal-inventory-"))
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe("journal inventory", () => {
  test("scan returns an empty result when the legacy file does not exist", async () => {
    const result = await Inventory.scan({ home: root }, { convertedAt: "2026-10-14T12:00:00Z" })

    expect(result.entries).toEqual([])
    expect(result.sourceHash).toHaveLength(64)
    expect(result.format).toBe("v1-heading")
  })

  test("scan converts the recognized heading format and refuses unrecognized input", async () => {
    await writeFile(
      join(root, "JOURNAL.md"),
      ["## 2026-10-14T09:00:00Z · operator", "", "Legacy body"].join("\n"),
      "utf8",
    )
    const ok = await Inventory.scan({ home: root }, { convertedAt: "2026-10-14T12:00:00Z" })
    expect(ok.entries).toHaveLength(1)
    expect(ok.entries[0].noteId.startsWith("legacy-0-")).toBe(true)
    expect(ok.format).toBe("v1-heading")

    await writeFile(join(root, "JOURNAL.md"), "definitely not a legacy journal", "utf8")
    await expect(Inventory.scan({ home: root }, { convertedAt: "2026-10-14T12:00:00Z" })).rejects.toThrow()
  })

  test("exportScan writes a deterministic, schema-stamped report", async () => {
    await writeFile(
      join(root, "JOURNAL.md"),
      ["## 2026-10-14T09:00:00Z · operator", "", "Legacy body"].join("\n"),
      "utf8",
    )
    const scan = await Inventory.scan({ home: root }, { convertedAt: "2026-10-14T12:00:00Z" })
    const dest = join(root, "reports", "report.json")

    const written = await Inventory.exportScan({ ...scan, destination: dest })

    expect(written.bytes).toBeGreaterThan(0)
    const document = await readFile(dest, "utf8")
    const parsed = JSON.parse(document) as { schema: string; entryCount: number; entries: { noteId: string }[] }
    expect(parsed.schema).toBe("positronic/inventory-report@v1")
    expect(parsed.entryCount).toBe(1)
    expect(parsed.entries[0].noteId).toBe(scan.entries[0].noteId)
  })
})