import { describe, expect, test } from "bun:test"
import { JournalSource } from "../src"

const detail = {
  summary: {
    noteId: "20261014-decision",
    conceptId: "concept-current",
    type: "Decision",
    title: "Release decision",
    description: "A bounded summary.",
    tags: ["release", "production"],
    generatedAt: "2026-10-14T12:00:00Z",
    status: "stable" as const,
    lifecycle: "active" as const,
    protected: false,
    archived: false,
    pendingReview: false,
    documentRevision: "a".repeat(64),
  },
  document: "---\ntype: Decision\ntitle: Release decision\n---\nBody [related](notes/other-note.md). #production",
  body: "Body [related](notes/other-note.md). #production",
  effectiveRights: { read: true, update: true, archive: false },
  syncStatus: "pending" as const,
  projectionStatus: { index: "current" as const, memory: "pending" as const },
}

describe("journal source description", () => {
  test("uses a stable bundle/note identity and material document revision", () => {
    const first = JournalSource.describeSource({
      bundleId: "bundle-a",
      projectKey: "project-a",
      sessionID: "session-a",
      detail,
    })
    const moved = JournalSource.describeSource({
      bundleId: "bundle-a",
      projectKey: "project-a",
      sessionID: "session-b",
      detail,
    })
    const otherProject = JournalSource.describeSource({ bundleId: "bundle-b", projectKey: "project-b", detail })

    expect(first.sourceId).toBe(moved.sourceId)
    expect(first.sourceRevision).toBe(moved.sourceRevision)
    expect(first.sourceId).not.toBe(otherProject.sourceId)
    expect(first.access).toBe("project")
    expect(first.sessionID).toBe("session-a")
  })

  test("retains a session constraint for notes without a project and extracts only explicit note links", () => {
    const source = JournalSource.describeSource({ bundleId: "bundle-a", sessionID: "session-a", detail })

    expect(source.access).toBe("session")
    expect(source.links).toEqual(["other-note"])
    expect(source.metadata["journal.entry"]).toBe("true")
    expect(source.metadata["journal.labels"]).toContain("production")
    expect(JournalSource.markdownNoteLinks("#production [label](https://example.com/notes/not-a-note.md)")).toEqual(
      [],
    )
  })

  test("does not describe archived, cold, deprecated, or review-blocked sources", () => {
    for (const summary of [
      { ...detail.summary, archived: true },
      { ...detail.summary, lifecycle: "cold" as const },
      { ...detail.summary, status: "deprecated" as const },
      { ...detail.summary, pendingReview: true },
    ])
      expect(() => JournalSource.describeSource({ bundleId: "bundle-a", detail: { ...detail, summary } })).toThrow()
  })

  test("bounds projected content by UTF-8 bytes", () => {
    const source = JournalSource.describeSource({
      bundleId: "bundle-a",
      detail: { ...detail, body: "🌍".repeat(3000) },
    })

    expect(Buffer.byteLength(source.content, "utf8")).toBeLessThanOrEqual(8000)
  })
})

describe("journal source markdown link extraction", () => {
  test("preserves fragment anchors and deduplicates repeated note links", () => {
    const links = JournalSource.markdownNoteLinks(
      "see [a](notes/foo.md) and again [b](notes/foo.md#section-2); also [c](notes/bar.md).",
    )
    expect(links).toEqual(["foo", "bar"])
  })

  test("ignores urls, relative paths, and parent path traversals", () => {
    const body = [
      "[external](https://example.com/notes/x.md)",
      "[rooted](/notes/x.md)",
      "[sibling](../notes/x.md)",
      "[crapty-typo]notes/oops.md)",
      "[anchored](#frag)",
    ].join("\n")
    expect(JournalSource.markdownNoteLinks(body)).toEqual([])
  })

  test("rejects IDs outside the canonical character class", () => {
    const body = "[bad](notes/a..b.md)\n[ok](notes/a-b_c.md)\n[bad2](notes/.dot.md)"
    expect(JournalSource.markdownNoteLinks(body)).toEqual(["a-b_c"])
  })

  test("does not create graph edges by title or tag", () => {
    const body = "#decision #release same idea expressed differently without a notes/ link"
    expect(JournalSource.markdownNoteLinks(body)).toEqual([])
  })
})
