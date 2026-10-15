import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { gunzipSync } from "node:zlib"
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

  test("scan refuses absolute and escaping paths", async () => {
    await expect(Inventory.scan({ home: root, relativePath: "../outside.md" }, { convertedAt: "2026-10-14T12:00:00Z" })).rejects.toThrow()
    await expect(Inventory.scan({ home: root, relativePath: "/tmp/outside.md" }, { convertedAt: "2026-10-14T12:00:00Z" })).rejects.toThrow()
  })

  test("scan rejects symlinks and invalid UTF-8 instead of hashing repaired text", async () => {
    const outside = join(root, "outside.md")
    await writeFile(outside, "## 2026-10-14T09:00:00Z · operator\n\nLegacy body")
    await symlink(outside, join(root, "JOURNAL.md"))
    await expect(Inventory.scan({ home: root }, { convertedAt: "2026-10-14T12:00:00Z" })).rejects.toThrow()

    await rm(join(root, "JOURNAL.md"))
    await writeFile(join(root, "JOURNAL.md"), Buffer.from([0xff, 0xfe]))
    await expect(Inventory.scan({ home: root }, { convertedAt: "2026-10-14T12:00:00Z" })).rejects.toThrow()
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

  test("scan inventories the released marker-based legacy store", async () => {
    const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url")
    await writeFile(
      join(root, "JOURNAL.md"),
      [
        "# Demo Journal",
        "",
        `<!-- positronic-journal: ${encode({ schemaVersion: 1, projectKey: "demo", projectPath: root, displayName: "Demo", journalPointer: "journals/demo/JOURNAL.md", createdAt: 1, lastEntryAt: 1 })} -->`,
        "",
        `<!-- positronic-entry: ${encode({ timestamp: 1, author: "agent", body: "Legacy event", references: ["ref"] })} -->`,
        "## 1970-01-01T00:00:00.001Z | agent",
        "",
        "Legacy event",
      ].join("\n"),
    )
    const result = await Inventory.scan({ home: root }, { convertedAt: "2026-10-14T12:00:00Z" })
    expect(result.format).toBe("v1-markdown-marker")
    expect(result.entries).toHaveLength(1)
    expect(result.entries[0].document).toContain("legacy_author: agent")
    expect(result.entries[0].document).toContain("Legacy event")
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

  test("exportBackup preserves exact source bytes, checksum, and refuses drift or overwrite", async () => {
    const source = join(root, "legacy", "JOURNAL.md")
    const contents = ["## 2026-10-14T09:00:00Z · operator", "", "Legacy body with é.", ""].join("\n")
    await mkdir(join(root, "legacy"), { recursive: true })
    await writeFile(source, contents, "utf8")
    const scan = await Inventory.scan({ home: join(root, "legacy") }, { convertedAt: "2026-10-14T12:00:00Z" })
    const destination = join(root, "backups", "journal.gz")
    const backup = await Inventory.exportBackup({ scan, destination })
    const compressed = await readFile(destination)
    const checksum = await readFile(backup.checksumPath, "utf8")

    expect(gunzipSync(compressed).toString("utf8")).toBe(contents)
    expect(backup.sourceHash).toBe(scan.sourceHash)
    expect(checksum).toContain(backup.checksum)
    expect(await readFile(source, "utf8")).toBe(contents)
    await expect(Inventory.exportBackup({ scan, destination })).rejects.toThrow()

    await writeFile(source, `${contents}changed`, "utf8")
    await expect(Inventory.exportBackup({ scan, destination: join(root, "other.gz") })).rejects.toThrow()
  })
})
