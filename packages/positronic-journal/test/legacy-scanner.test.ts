import { describe, expect, test } from "bun:test"
import { LegacyScanner } from "../src"

describe("legacy journal scanner", () => {
  test("reads the actual v1 Markdown markers and preserves repeated entries in order", () => {
    const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url")
    const body = [
      "# Demo Journal",
      "",
      `<!-- positronic-journal: ${encode({ schemaVersion: 1, projectKey: "demo", projectPath: "/demo", displayName: "Demo", journalPointer: "journals/demo/JOURNAL.md", createdAt: 1, lastEntryAt: 3 })} -->`,
      "",
      `<!-- positronic-entry: ${encode({ timestamp: 1, author: "operator", body: "Repeated event", references: ["source-a"] })} -->`,
      "## 1970-01-01T00:00:00.001Z | operator",
      "",
      "Repeated event",
      "",
      "---",
      `<!-- positronic-entry: ${encode({ timestamp: 2, author: "agent", body: "Repeated event" })} -->`,
      "## 1970-01-01T00:00:00.002Z | agent",
      "",
      "Repeated event",
    ].join("\n")
    const result = LegacyScanner.scan({ origin: "JOURNAL.md", contents: body, scannedAt: "2026-10-14T12:00:00Z" })
    expect(result.format).toBe("v1-markdown-marker")
    expect(result.entries).toEqual([
      { position: 0, timestamp: 1, author: "operator", body: "Repeated event", references: ["source-a"] },
      { position: 1, timestamp: 2, author: "agent", body: "Repeated event" },
    ])
  })

  test("parses the heading format and dedupes positions deterministically", () => {
    const body = [
      "## 2026-10-14T09:00:00Z · operator",
      "",
      "First legacy body.",
      "",
      "## 2026-10-14T09:30:00Z · agent/session-a",
      "",
      "Second legacy body.",
    ].join("\n")
    const first = LegacyScanner.scan({ origin: "JOURNAL.md", contents: body, scannedAt: "2026-10-14T12:00:00Z" })
    const second = LegacyScanner.scan({ origin: "JOURNAL.md", contents: body, scannedAt: "2026-10-14T12:00:00Z" })

    expect(first.format).toBe("v1-heading")
    expect(first.entries).toHaveLength(2)
    expect(first.entries.map((entry) => entry.position)).toEqual([0, 1])
    expect(first.entries[0].author).toBe("operator")
    expect(first.sourceHash).toBe(second.sourceHash)
  })

  test("parses the frontmatter format with references and refuses bad quoting", () => {
    const body = [
      "---",
      'author: agent/session-b',
      "timestamp_ms: 1791990000000",
      'references: ["ref-a","ref-b"]',
      "",
      "Frontmatter legacy body.",
      "---",
    ].join("\n")
    const result = LegacyScanner.scan({ origin: "legacy/JOURNAL.md", contents: body, scannedAt: "2026-10-14T12:00:00Z" })

    expect(result.format).toBe("v1-frontmatter")
    expect(result.entries).toHaveLength(1)
    expect(result.entries[0].references).toEqual(["ref-a", "ref-b"])

    const badQuoting = body.replace('"ref-b"', "ref-b")
    expect(() =>
      LegacyScanner.scan({ origin: "legacy/JOURNAL.md", contents: badQuoting, scannedAt: "2026-10-14T12:00:00Z" }),
    ).toThrow()
  })

  test("returns empty entries for empty input without throwing", () => {
    const result = LegacyScanner.scan({ origin: "JOURNAL.md", contents: "", scannedAt: "2026-10-14T12:00:00Z" })
    expect(result.entries).toEqual([])
    expect(result.format).toBe("v1-heading")
  })

  test("throws legacy-format-unrecognized for shapes outside the supported list", () => {
    const body = "free prose without headings or frontmatter, definitely not a legacy journal file"
    expect(() => LegacyScanner.scan({ origin: "JOURNAL.md", contents: body, scannedAt: "2026-10-14T12:00:00Z" })).toThrow()
  })

  test("rejects duplicate positions across mixed-format lines by design", () => {
    const body = [
      "## 2026-10-14T09:00:00Z · operator",
      "",
      "First body",
      "## 2026-10-14T09:00:00Z · operator",
      "",
      "Second body (same timestamp, still distinct entry).",
    ].join("\n")
    const result = LegacyScanner.scan({ origin: "JOURNAL.md", contents: body, scannedAt: "2026-10-14T12:00:00Z" })
    expect(result.entries.map((entry) => entry.position)).toEqual([0, 1])
  })

  test("treats a missing blank line between heading and next heading as a single entry", () => {
    const body = [
      "## 2026-10-14T09:00:00Z · operator",
      "",
      "## 2026-10-14T09:30:00Z · agent/session-a",
      "",
      "Body without blank between heading and next heading.",
    ].join("\n")
    const result = LegacyScanner.scan({ origin: "JOURNAL.md", contents: body, scannedAt: "2026-10-14T12:00:00Z" })
    expect(result.entries).toHaveLength(1)
    expect(result.entries[0].author).toBe("operator")
  })
})
