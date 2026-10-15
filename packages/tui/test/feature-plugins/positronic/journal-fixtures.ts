import type { Note } from "@positronic/journal/note"
import type { Detail } from "../../../src/feature-plugins/positronic/journal/api"

export const summary = (index = 0): Note.Summary => ({
  noteId: `note-${index}`,
  conceptId: `notes/note-${index}`,
  type: "JournalEntry:Agent",
  title: `Note ${index} · ação 日本語`,
  description: "Authorized journal entry",
  tags: ["journal"],
  generatedAt: "2026-10-15T12:00:00Z",
  status: "stable",
  lifecycle: "active",
  protected: false,
  archived: false,
  pendingReview: false,
  documentRevision: "a".repeat(64),
})

export function page(items: readonly Note.Summary[] = [summary()], nextCursor?: string): Note.Page {
  return {
    bundle: { id: "bundle", createdAt: 0, lastEntryAt: 0 },
    items,
    total: items.length,
    generation: "generation-1",
    nextCursor,
    projectionStatus: { index: "current", memory: "pending" },
  }
}

export function detail(item = summary()): Detail {
  return {
    summary: item,
    document: "---\ntitle: Example\n---\n# Canonical document\n\n[Source](https://example.com)",
    body: "Journal body · conteúdo 日本語\n\n[Reference](https://example.com)",
    effectiveRights: { read: true, update: false, archive: false },
    syncStatus: "pending",
    projectionStatus: { index: "current", memory: "pending" },
  }
}

export async function until(check: () => boolean, message = "Journal did not settle") {
  for (let attempt = 0; attempt < 200; attempt++) {
    if (check()) return
    await new Promise<void>((resolve) => setTimeout(resolve, 5))
  }
  throw new Error(message)
}

export * as JournalFixtures from "./journal-fixtures"
