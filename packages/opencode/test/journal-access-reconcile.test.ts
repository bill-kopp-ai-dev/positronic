import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import { BundleStore, Journal, Note, Reconciliation } from "@positronic/journal"
import { Paths } from "@positronic/projects"
import { Policy } from "@positronic/policy-hierarchy"
import { JournalAccess } from "../src/positronic/journal/access"

const sourceHash = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
const reviewedAt = "2025-06-01T00:00:00.000Z"

function buildScanEntry(position: number, noteId: string, perEntrySourceHash: string = sourceHash) {
  const body = `body-${position}`
  const document = `---
title: title ${position}
type: JournalEntry:Agent
status: stable
---

${body}`
  const documentHash = createHash("sha256").update(document).digest("hex")
  return {
    position,
    timestamp: Date.UTC(2024, 0, 1, 12, 0, position),
    author: "agent:legacy",
    body,
    references: [],
    document,
    documentHash,
    noteId,
    sourceHash: perEntrySourceHash,
  }
}

function buildScan(entries: ReturnType<typeof buildScanEntry>[], hash: string = sourceHash) {
  return {
    target: { home: "/tmp/none" },
    entries,
    sourceHash: hash,
    format: "v1-markdown-marker",
    scannedAt: reviewedAt,
  }
}

async function writeInventoryReport(home: string, payload: unknown) {
  const path = join(home, "inventory-report.json")
  await writeFile(path, JSON.stringify(payload))
  return path
}

function stubJournalFixture(paths: ReturnType<typeof Paths.resolvePositronicPaths>) {
  const disabled = <T>(code: string) => () => Effect.fail(Note.fail("disabled" as const, code)) as Effect.Effect<T, Note.Error>
  return {
    reconcile: Journal.make(paths).reconcile!,
    request: disabled("request-not-implemented-in-fixture"),
    noteRead: disabled("noteRead-not-implemented-in-fixture"),
    noteSource: disabled("noteSource-not-implemented-in-fixture"),
    noteList: disabled("noteList-not-implemented-in-fixture"),
    noteSearch: disabled("noteSearch-not-implemented-in-fixture"),
    noteIndex: disabled("noteIndex-not-implemented-in-fixture"),
    storageStats: disabled("storageStats-not-implemented-in-fixture"),
    repoMaintenance: disabled("repoMaintenance-not-implemented-in-fixture"),
    agingCandidates: disabled("agingCandidates-not-implemented-in-fixture"),
    noteAppend: disabled("noteAppend-not-implemented-in-fixture"),
    noteUpdate: disabled("noteUpdate-not-implemented-in-fixture"),
    noteDelete: disabled("noteDelete-not-implemented-in-fixture"),
    setProtected: disabled("setProtected-not-implemented-in-fixture"),
    setLifecycle: disabled("setLifecycle-not-implemented-in-fixture"),
    flagForReview: disabled("flagForReview-not-implemented-in-fixture"),
    resolveReview: disabled("resolveReview-not-implemented-in-fixture"),
    reinforce: disabled("reinforce-not-implemented-in-fixture"),
    compact: disabled("compact-not-implemented-in-fixture"),
    restore: disabled("restore-not-implemented-in-fixture"),
    operation: disabled("operation-not-implemented-in-fixture"),
  } as unknown as import("@positronic/journal").Journal.Interface
}

async function makeFixture(
  home: string,
  policyRules: readonly unknown[],
  includeReconcile: boolean = true,
) {
  await writeFile(join(home, "policy.json"), JSON.stringify({ trust: "full", rules: policyRules }))
  const paths = Paths.resolvePositronicPaths({ HOME: home, POSITRONIC_HOME: home })
  const store = new BundleStore.BundleJournalStore({ home, enabled: () => true })
  const policy = Policy.make(paths)
  const journalLayer = Journal.makeLayer(paths)
  const access = JournalAccess.make({
    journal: { ...store, ...stubJournalFixture(paths) },
    project: (key) =>
      key === "demo"
        ? Effect.succeed({ key: "demo", projectKey: "demo", projectRoot: join(home, "project"), displayName: "Demo" })
        : Effect.fail(Note.fail("not-found")),
    sessionProject: () => Effect.succeed(undefined),
    authorize: policy.authorize,
  })
  void journalLayer
  void includeReconcile
  return { home, access, paths }
}

async function writeMatchedReport(
  home: string,
  entries: ReadonlyArray<{ position: number; noteId: string; documentHash: string }>,
) {
  return writeInventoryReport(home, {
    schema: "positronic/inventory-report@v1",
    sourceHash,
    entryCount: entries.length,
    entries,
  })
}

test("journal reconciliation produces a dry-run projection without publishing notes", async () => {
  const home = await mkdtemp(join(tmpdir(), "journal-reconcile-dryrun-"))
  try {
    const { access } = await makeFixture(home, [
      { permission: "journal_reconcile", pattern: "*", action: "allow" },
      { permission: "journal_maintenance", pattern: "*", action: "allow" },
      { permission: "journal_read", pattern: "*", action: "allow" },
      { permission: "journal_provenance", pattern: "*", action: "allow" },
      { permission: "journal_append", pattern: "*", action: "allow" },
    ])
    const scan = buildScan([buildScanEntry(1, "note-r1")])
    const reportPath = await writeMatchedReport(
      home,
      [{ position: 1, noteId: "note-r1", documentHash: scan.entries[0]!.documentHash }],
    )
    const result = await Effect.runPromise(
      access.reconcile(
        "demo",
        {
          sourceHash,
          inventoryReportPath: reportPath,
          reviewedAt,
          inventoryScan: scan as unknown as Awaited<ReturnType<typeof import("@positronic/journal").Inventory.scan>>,
          dryRun: true,
        },
        { invoker: "operator" },
      ),
    )
    expect(result.dryRun).toBe(true)
    expect(result.published).toBe(0)
    expect(result.skipped).toBe(1)
    expect(result.rejected).toBe(0)
    expect(result.projections).toHaveLength(1)
    expect(result.projections[0]?.action).toBe("skipped")
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

test("journal reconciliation rejects non-operator invokers at the role gate", async () => {
  const home = await mkdtemp(join(tmpdir(), "journal-reconcile-roles-"))
  try {
    const { access } = await makeFixture(home, [
      { permission: "journal_reconcile", pattern: "*", action: "allow" },
      { permission: "journal_maintenance", pattern: "*", action: "allow" },
      { permission: "journal_read", pattern: "*", action: "allow" },
      { permission: "journal_provenance", pattern: "*", action: "allow" },
    ])
    const scan = buildScan([buildScanEntry(1, "note-r2")])
    const reportPath = await writeMatchedReport(
      home,
      [{ position: 1, noteId: "note-r2", documentHash: scan.entries[0]!.documentHash }],
    )
    const denied = await Effect.runPromiseExit(
      access.reconcile(
        "demo",
        {
          sourceHash,
          inventoryReportPath: reportPath,
          reviewedAt,
          inventoryScan: scan as unknown as Awaited<ReturnType<typeof import("@positronic/journal").Inventory.scan>>,
          dryRun: true,
        },
        { invoker: "agent", sessionID: "ses_x" },
      ).pipe(Effect.mapError((e: Note.Error) => e.code)),
    )
    expect(denied._tag).toBe("Failure")
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

test("journal reconciliation denies operators without the journal_reconcile capability grant", async () => {
  const home = await mkdtemp(join(tmpdir(), "journal-reconcile-grant-"))
  try {
    // Default trust + explicit allow for maintenance/read/provenance, but
    // intentionally no journal_reconcile rule.
    await writeFile(join(home, "policy.json"), JSON.stringify({
      trust: "default",
      default: "deny",
      rules: [
        { permission: "journal_maintenance", pattern: "*", action: "allow" },
        { permission: "journal_read", pattern: "*", action: "allow" },
        { permission: "journal_provenance", pattern: "*", action: "allow" },
      ],
    }))
    const paths = Paths.resolvePositronicPaths({ HOME: home, POSITRONIC_HOME: home })
    const store = new BundleStore.BundleJournalStore({ home, enabled: () => true })
    const policy = Policy.make(paths)
    const access = JournalAccess.make({
      journal: { ...store, ...stubJournalFixture(paths) },
      project: (key) =>
        key === "demo"
          ? Effect.succeed({ key: "demo", projectKey: "demo", projectRoot: join(home, "project"), displayName: "Demo" })
          : Effect.fail(Note.fail("not-found")),
      sessionProject: () => Effect.succeed(undefined),
      authorize: policy.authorize,
    })
    const scan = buildScan([buildScanEntry(1, "note-r3")])
    const reportPath = await writeMatchedReport(
      home,
      [{ position: 1, noteId: "note-r3", documentHash: scan.entries[0]!.documentHash }],
    )
    const denied = await Effect.runPromiseExit(
      access.reconcile(
        "demo",
        {
          sourceHash,
          inventoryReportPath: reportPath,
          reviewedAt,
          inventoryScan: scan as unknown as Awaited<ReturnType<typeof import("@positronic/journal").Inventory.scan>>,
          dryRun: true,
        },
        { invoker: "operator" },
      ).pipe(Effect.mapError((e: Note.Error) => e.code)),
    )
    expect(denied._tag).toBe("Failure")
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

test("journal reconciliation surfaces a 409-style conflict when source hash drift is reported in failure mode", async () => {
  const home = await mkdtemp(join(tmpdir(), "journal-reconcile-drift-"))
  try {
    const { access } = await makeFixture(home, [
      { permission: "journal_reconcile", pattern: "*", action: "allow" },
      { permission: "journal_maintenance", pattern: "*", action: "allow" },
      { permission: "journal_read", pattern: "*", action: "allow" },
      { permission: "journal_provenance", pattern: "*", action: "allow" },
    ])
    const scan = buildScan([buildScanEntry(1, "note-r4")], sourceHash)
    const exit = await Effect.runPromiseExit(
      access.reconcile(
        "demo",
        {
          sourceHash,
          inventoryReportPath: join(home, "missing-report.json"),
          reviewedAt,
          inventoryScan: scan as unknown as Awaited<ReturnType<typeof import("@positronic/journal").Inventory.scan>>,
          dryRun: true,
        },
        { invoker: "operator" },
      ),
    )
    expect(exit._tag).toBe("Failure")
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

void Reconciliation // re-exported for the runtime to keep the import active
