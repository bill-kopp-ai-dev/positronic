import { describe, expect, test } from "bun:test"
import { rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Paths } from "@positronic/projects"
import { openIndex, readIndexEntries, readIndexFingerprint, rebuildIndex } from "../src/index-sqlite"
import type { JournalEntry } from "../src/schema"

const tmpRoot = join(tmpdir(), "positronic-journal-index-sqlite-")

async function setup(label: string): Promise<string> {
  const path = join(tmpRoot, `${label}-${Date.now()}-${Math.random().toString(36).slice(2)}`, "state.sqlite")
  return path
}

const sampleEntries: readonly JournalEntry[] = [
  { timestamp: 1, author: "operator", body: "first" },
  { timestamp: 2, author: "agent", body: "second", references: ["ref:1"] },
  { timestamp: 3, author: "operator", body: "third\nmultiline" },
]

describe("openIndex", () => {
  test("creates tables on first open", async () => {
    const path = await setup("create-tables")
    try {
      const db = openIndex(path)
      const tables = db
        .query<{ name: string }, []>("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
        .all()
      expect(tables.map((t) => t.name)).toContain("journal_entries")
      expect(tables.map((t) => t.name)).toContain("journal_metadata")
      db.close()
    } finally {
      await rm(join(path, ".."), { recursive: true, force: true })
    }
  })

  test("is idempotent across re-opens", async () => {
    const path = await setup("idempotent")
    try {
      openIndex(path).close()
      openIndex(path).close()
      const db = openIndex(path)
      expect(db.query<{ count: number }, []>("SELECT COUNT(*) as count FROM journal_entries").get()?.count).toBe(0)
      db.close()
    } finally {
      await rm(join(path, ".."), { recursive: true, force: true })
    }
  })
})

describe("rebuildIndex", () => {
  test("replaces previous entries", async () => {
    const path = await setup("rebuild")
    try {
      rebuildIndex(path, sampleEntries, "fp-v1")
      const first = readIndexEntries(path)
      expect(first).toHaveLength(3)
      expect(first[0]?.body).toBe("first")
      expect(first[2]?.body).toBe("third\nmultiline")
      expect(first[1]?.references).toEqual(["ref:1"])

      rebuildIndex(path, sampleEntries.slice(0, 1), "fp-v2")
      const second = readIndexEntries(path)
      expect(second).toHaveLength(1)
      expect(second[0]?.body).toBe("first")
    } finally {
      await rm(join(path, ".."), { recursive: true, force: true })
    }
  })

  test("stores fingerprint", async () => {
    const path = await setup("fingerprint")
    try {
      rebuildIndex(path, sampleEntries, "abc123")
      expect(readIndexFingerprint(path)).toBe("abc123")
    } finally {
      await rm(join(path, ".."), { recursive: true, force: true })
    }
  })

  test("readIndexFingerprint returns null on missing key", async () => {
    const path = await setup("no-fingerprint")
    try {
      openIndex(path).close()
      expect(readIndexFingerprint(path)).toBeNull()
    } finally {
      await rm(join(path, ".."), { recursive: true, force: true })
    }
  })
})

describe("index path layout", () => {
  test("is project-local under .positronic/state.sqlite", () => {
    const projectRoot = join(tmpdir(), "test-project-001")
    const layout = Paths.projectLayout(projectRoot, Paths.resolvePositronicPaths({ HOME: tmpdir() }))
    expect(layout.stateDbPath.endsWith(".positronic/state.sqlite")).toBe(true)
  })
})