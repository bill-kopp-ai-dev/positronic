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

export function managedDetail(item = summary()): Detail {
  return {
    ...detail(item),
    effectiveRights: { read: true, update: false, archive: !item.protected && !item.archived },
    management: {
      rights: {
        setProtected: !item.archived,
        setLifecycle: !item.protected && !item.archived,
        flagForReview: !item.archived,
        resolveReview: !item.archived,
        restore: item.archived,
      },
      operationalRevision: 1,
      importance: 30,
      useCount: 2,
      reinforcementCount: 1,
      lastUsedAt: "2026-10-14T12:00:00Z",
      lastReinforcedAt: "2026-10-13T12:00:00Z",
      policyVersion: "journal-maintenance-v1",
      agingReasons: item.protected ? ["protected-spared"] : ["cold"],
      reviews: [
        {
          id: `review-${"c".repeat(64)}`,
          kind: "stale",
          status: "pending",
          confidence: 0.75,
          reason: "Operator check requested",
          source: "rule:test",
          ruleVersion: "v1",
          flaggedAt: "2026-10-12T12:00:00Z",
          relatedActions: [],
        },
      ],
    },
  }
}

export function mutation(noteId = "note-0"): Note.Mutation {
  return {
    operationId: "op-test",
    noteId,
    committed: true,
    state: "committed",
    documentRevision: "b".repeat(64),
    operationalRevision: 2,
    syncStatus: "pending",
    projectionStatus: { index: "current", memory: "pending" },
  }
}

export function history(): Note.History {
  return {
    items: [
      {
        id: "event-test",
        kind: "review",
        actor: "operator",
        at: "2026-10-15T12:00:00Z",
        after: "pending:stale",
        reason: "Check required",
        aggregatedCount: 1,
      },
    ],
    total: 1,
    generation: "a".repeat(64),
  }
}

export function stats(): Note.StorageStats {
  return {
    target: "global",
    notes: 100,
    active: 70,
    cold: 30,
    archived: 10,
    protected: 8,
    pendingReview: 4,
    sampledAt: "2026-10-15T12:00:00Z",
    countsCoverage: "exact",
    graphSync: { pending: 3, synced: 100, unavailable: 7, coverage: "partial" },
    bytes: 100_000,
    limitBytes: 110_000,
    availableBytes: 80_000,
    indexCoverage: 0.9,
    disk: {
      categories: [
        { category: "notes", enforcement: "journal", apparentBytes: 90_000, allocatedBytes: 98_000, files: 110 },
      ],
      journalBytes: 100_000,
      observedBytes: 20_000,
      allocatedBytes: 120_000,
      reservedBytes: 1000,
      availableBytes: 80_000,
      coverage: "partial",
      memoryQuotaEnforced: false,
      retention: "retain-all-until-policy",
      pressure: "critical",
      policy: {
        warnBytes: 80_000,
        criticalBytes: 90_000,
        hardBytes: 110_000,
        totalBytes: 220_000,
        recoveryBytes: 10_000,
      },
    },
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
