import { describe, expect, test } from "bun:test"
import { Schema } from "effect"
import {
  AppendInput,
  JournalEntry,
  JournalFilter,
  JournalHeader,
  decodeMetadata,
  encodeMetadata,
  fingerprint,
  matchesFilter,
  previewOf,
} from "../src/schema"

const sampleHeader: JournalHeader = {
  schemaVersion: 1,
  projectKey: "abc",
  journalPointer: "/tmp/journals/abc/JOURNAL.md",
  projectPath: "/tmp/projects/abc",
  displayName: "abc",
  createdAt: 1700000000000,
  lastEntryAt: 1700000001000,
}

const sampleEntry: JournalEntry = {
  timestamp: 1700000001000,
  author: "operator",
  body: "first entry",
  references: ["spec:0010"],
}

describe("encode/decode metadata", () => {
  test("round-trips header", () => {
    const encoded = encodeMetadata(sampleHeader)
    const decoded = decodeMetadata<JournalHeader>(encoded)
    expect(decoded).toEqual(sampleHeader)
  })

  test("round-trips entry", () => {
    const encoded = encodeMetadata(sampleEntry)
    const decoded = decodeMetadata<JournalEntry>(encoded)
    expect(decoded).toEqual(sampleEntry)
  })

  test("encoded form is base64url (no +, /, =)", () => {
    const encoded = encodeMetadata(sampleEntry)
    expect(/^[A-Za-z0-9_-]+$/.test(encoded)).toBe(true)
  })
})

describe("fingerprint", () => {
  test("stable for same input", () => {
    expect(fingerprint("abc")).toBe(fingerprint("abc"))
  })

  test("hex digest of expected length", () => {
    expect(fingerprint("hello")).toBe("2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824")
  })
})

describe("previewOf", () => {
  test("truncates long body with ellipsis", () => {
    const long = "a".repeat(500)
    expect(previewOf(long, 120)).toBe("a".repeat(119) + "…")
  })

  test("keeps short body intact", () => {
    expect(previewOf("hello world", 120)).toBe("hello world")
  })

  test("collapses whitespace", () => {
    expect(previewOf("a\n\n  b\t\tc", 120)).toBe("a b c")
  })
})

describe("matchesFilter", () => {
  test("no filter matches everything", () => {
    expect(matchesFilter(sampleEntry, undefined)).toBe(true)
  })

  test("since/until filter by timestamp", () => {
    expect(matchesFilter(sampleEntry, { since: sampleEntry.timestamp + 1 })).toBe(false)
    expect(matchesFilter(sampleEntry, { until: sampleEntry.timestamp - 1 })).toBe(false)
  })

  test("author filter is exact", () => {
    expect(matchesFilter(sampleEntry, { author: "operator" })).toBe(true)
    expect(matchesFilter(sampleEntry, { author: "agent" })).toBe(false)
  })

  test("topic filter is case-insensitive substring", () => {
    expect(matchesFilter(sampleEntry, { topic: "FIRST" })).toBe(true)
    expect(matchesFilter(sampleEntry, { topic: "spec" })).toBe(true)
    expect(matchesFilter(sampleEntry, { topic: "absent" })).toBe(false)
  })

  test("topic searches references too", () => {
    expect(matchesFilter(sampleEntry, { topic: "0010" })).toBe(true)
  })
})

describe("schemas", () => {
  test("JournalHeader rejects invalid schemaVersion", () => {
    expect(() =>
      Schema.decodeUnknownSync(JournalHeader)({ ...sampleHeader, schemaVersion: 99 }),
    ).toThrow()
  })

  test("AppendInput rejects empty body", () => {
    expect(() => Schema.decodeUnknownSync(AppendInput)({ author: "op", body: "" })).toThrow()
  })
})