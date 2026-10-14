import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Reconciliation, JournalMigration } from "../src"

let root: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "journal-reconciliation-"))
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe("journal reconciliation", () => {
  test("verifyBundle is read-only and reports an empty diagnostics set for a fresh root", async () => {
    const result = await Reconciliation.verifyBundle({ bundlePath: root })
    expect(result.conformant).toBe(true)
    expect(result.diagnostics).toEqual([])
    expect(result.documentCount).toBe(0)
    expect(result.checkedAt).toMatch(/^1970-/)
  })

  test("replay is pure, deterministic, and rejects any non-dry-run mode", () => {
    const entries = JournalMigration.convertLegacyEntries({
      sourceHash: "a".repeat(64),
      convertedAt: "2026-10-14T12:00:00Z",
      entries: [
        { position: 0, timestamp: 1791990000000, author: "operator", body: "one" },
        { position: 1, timestamp: 1791990000000, author: "agent/session-a", body: "two" },
      ],
    })

    const first = Reconciliation.replay({
      sourceHash: "a".repeat(64),
      entries,
      bundlePath: "bundle-a",
      reviewedAt: "2026-10-14T12:00:00Z",
      inventoryReportPath: "report.json",
      mode: "dry-run",
    })
    const second = Reconciliation.replay({
      sourceHash: "a".repeat(64),
      entries,
      bundlePath: "bundle-a",
      reviewedAt: "2026-10-14T12:00:00Z",
      inventoryReportPath: "report.json",
      mode: "dry-run",
    })

    expect(first.mode).toBe("dry-run")
    expect(first.projections).toHaveLength(2)
    expect(first.projections[0].requestKey).toBe(second.projections[0].requestKey)
    expect(first.wouldPublish).toBe(2)
    expect(() =>
      Reconciliation.replay({
        sourceHash: "a".repeat(64),
        entries,
        bundlePath: "bundle-a",
        reviewedAt: "2026-10-14T12:00:00Z",
        inventoryReportPath: "report.json",
        mode: "apply" as never,
      }),
    ).toThrow()
  })

  test("replay rejects bad sourceHash and duplicate positions deterministically", () => {
    const entries = JournalMigration.convertLegacyEntries({
      sourceHash: "b".repeat(64),
      convertedAt: "2026-10-14T12:00:00Z",
      entries: [{ position: 0, timestamp: 1791990000000, author: "operator", body: "only" }],
    })
    expect(() =>
      Reconciliation.replay({
        sourceHash: "not-hex",
        entries,
        bundlePath: "bundle-a",
        reviewedAt: "2026-10-14T12:00:00Z",
        inventoryReportPath: "report.json",
      }),
    ).toThrow()
    const tampered = [...entries, entries[0]]
    expect(() =>
      Reconciliation.replay({
        sourceHash: "b".repeat(64),
        entries: tampered,
        bundlePath: "bundle-a",
        reviewedAt: "2026-10-14T12:00:00Z",
        inventoryReportPath: "report.json",
      }),
    ).toThrow()
  })
})