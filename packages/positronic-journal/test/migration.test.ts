import { describe, expect, test } from "bun:test"
import { JournalMigration, Okf } from "../src"

const sourceHash = "a".repeat(64)
const convertedAt = "2026-10-14T15:00:00Z"

describe("manual legacy conversion", () => {
  test("preserves duplicate entries by position and keeps authorship as source data", () => {
    const entries = [
      { position: 0, timestamp: 1791990000000, author: "operator", body: "Repeated body", references: ["ref-a"] },
      { position: 1, timestamp: 1791990000000, author: "agent/session-a", body: "Repeated body", references: ["ref-a"] },
    ]
    const converted = JournalMigration.convertLegacyEntries({ sourceHash, entries, convertedAt })

    expect(converted.map((item) => item.noteId)).toHaveLength(2)
    expect(converted[0].noteId).not.toBe(converted[1].noteId)
    expect(JournalMigration.convertLegacyEntries({ sourceHash, entries, convertedAt })).toEqual(converted)
    expect(() => JournalMigration.validateManifest({ entries: converted, expectedCount: 2 })).not.toThrow()
    for (const item of converted) {
      const parsed = Okf.parse(item.document)
      expect(parsed.metadata.legacy_author).toBe(entries[item.position].author)
      expect(parsed.metadata.legacy_references).toEqual(["ref-a"])
      expect(parsed.metadata.verified).toBeUndefined()
    }
  })

  test("retains unrepresentable timestamps without inventing occurred_at and detects manifest tampering", () => {
    const [converted] = JournalMigration.convertLegacyEntries({
      sourceHash,
      entries: [{ position: 0, timestamp: Number.MAX_SAFE_INTEGER, author: "legacy", body: "東京" }],
      convertedAt,
    })

    expect(Okf.parse(converted.document).metadata.legacy_timestamp_ms).toBe(Number.MAX_SAFE_INTEGER)
    expect(Okf.parse(converted.document).metadata.occurred_at).toBeUndefined()
    expect(() => JournalMigration.validateManifest({ entries: [converted], expectedCount: 2 })).toThrow()
    expect(() =>
      JournalMigration.validateManifest({ entries: [{ ...converted, document: "tampered" }], expectedCount: 1 }),
    ).toThrow()
  })

  test("refuses duplicate manifest positions instead of deduplicating source entries", () => {
    expect(() =>
      JournalMigration.convertLegacyEntries({
        sourceHash,
        entries: [
          { position: 0, timestamp: 1791990000000, author: "legacy", body: "first" },
          { position: 0, timestamp: 1791990000000, author: "legacy", body: "second" },
        ],
        convertedAt,
      }),
    ).toThrow()
  })
})
