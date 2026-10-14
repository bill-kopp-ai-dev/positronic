import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import { resolve } from "node:path"
import { Conformance } from "./conformance"
import { Note } from "./note"
import { Okf } from "./okf"
import { JournalMigration } from "./migration"
import type { ConvertedEntry } from "./migration"
import type { Inventory } from "./inventory"

export interface VerifyBundleInput {
  readonly bundlePath: string
}

export interface VerifyBundleResult {
  readonly bundlePath: string
  readonly conformant: boolean
  readonly documentCount: number
  readonly diagnostics: readonly { readonly path: string; readonly code: string }[]
  readonly checkedAt: string
}

export interface ReplayInput {
  readonly sourceHash: string
  readonly inventoryReportPath: string
  readonly bundlePath: string
  readonly entries: readonly ConvertedEntry[]
  readonly reviewedAt: string
  /** Dry-run is the default and the only supported mode in Stage II. */
  readonly mode?: "dry-run"
}

export interface ReplayProjection {
  readonly noteId: string
  readonly operationId: string
  readonly action: "create" | "update" | "recreate"
  readonly documentRevision: string
  readonly destination: string
  readonly requestKey: string
}

export interface ReplayResult {
  readonly sourceHash: string
  readonly mode: "dry-run"
  readonly reviewedAt: string
  readonly wouldPublish: number
  readonly wouldSkip: number
  readonly projections: readonly ReplayProjection[]
}

async function readInventoryReport(
  reportPath: string,
): Promise<{ readonly entryCount: number; readonly sourceHash: string }> {
  if (!reportPath.trim()) throw Note.fail("invalid-input", "inventory-report-empty")
  let document: string
  try {
    document = await readFile(reportPath, "utf8")
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === "ENOENT") throw Note.fail("not-found", "inventory-report-missing")
    throw Note.fail("io", "inventory-report-read")
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(document)
  } catch {
    throw Note.fail("corrupt", "inventory-report-parse")
  }
  if (
    !parsed ||
    typeof parsed !== "object" ||
    (parsed as { schema?: unknown }).schema !== "positronic/inventory-report@v1" ||
    typeof (parsed as { sourceHash?: unknown }).sourceHash !== "string" ||
    typeof (parsed as { entryCount?: unknown }).entryCount !== "number"
  )
    throw Note.fail("invalid-input", "inventory-report-schema")
  return {
    sourceHash: (parsed as { sourceHash: string }).sourceHash,
    entryCount: (parsed as { entryCount: number }).entryCount,
  }
}

function replayDestination(sourceHash: string, entry: ConvertedEntry): string {
  return createHash("sha256").update(`${sourceHash}:${entry.noteId}`).digest("hex").slice(0, 32)
}

function replayRequestKey(sourceHash: string, entry: ConvertedEntry): string {
  return createHash("sha256").update(`replay:${sourceHash}:${entry.documentHash}`).digest("hex")
}

/** Read-only structural verification; never writes anywhere. */
export async function verifyBundle(input: VerifyBundleInput): Promise<VerifyBundleResult> {
  if (!input.bundlePath.trim()) throw Note.fail("invalid-input", "bundle-path-empty")
  const bundlePath = resolve(input.bundlePath)
  const inspection = await Conformance.inspect(bundlePath)
  const checkedAt = new Date(0).toISOString()
  if (!Okf.validDate(checkedAt)) throw Note.fail("invalid-input", "bundle-check-time")
  return {
    bundlePath,
    conformant: inspection.conformant,
    documentCount: inspection.documentCount,
    diagnostics: [...inspection.issues, ...inspection.diagnostics],
    checkedAt,
  }
}

/**
 * Pure replay projection. No I/O, no writes, no network. Returns the exact set
 * of operations that *would* be issued if `--apply` were enabled later; today
 * the only supported mode is "dry-run", and any caller that requested apply
 * is treated as a misuse of the Stage II surface.
 */
export function replay(input: ReplayInput): ReplayResult {
  if (input.mode !== undefined && input.mode !== "dry-run")
    throw Note.fail("disabled", "reconciliation-replay-mode")
  if (!/^[a-f0-9]{64}$/.test(input.sourceHash)) throw Note.fail("invalid-input", "replay-source-hash")
  if (!Okf.validDate(input.reviewedAt)) throw Note.fail("invalid-input", "replay-reviewed-at")
  if (!input.bundlePath.trim()) throw Note.fail("invalid-input", "replay-bundle-empty")
  const positions = new Set<number>()
  for (const entry of input.entries) {
    if (positions.has(entry.position)) throw Note.fail("conflict", "replay-duplicate-position")
    positions.add(entry.position)
    if (!/^[a-f0-9]{64}$/.test(entry.documentHash)) throw Note.fail("invalid-input", "replay-document-hash")
  }
  const projections = input.entries.map<ReplayProjection>((entry) => ({
    noteId: entry.noteId,
    operationId: `replay-${entry.position}`,
    action: "create",
    documentRevision: entry.documentHash,
    destination: replayDestination(input.sourceHash, entry),
    requestKey: replayRequestKey(input.sourceHash, entry),
  }))
  return {
    sourceHash: input.sourceHash,
    mode: "dry-run",
    reviewedAt: input.reviewedAt,
    wouldPublish: projections.length,
    wouldSkip: 0,
    projections,
  }
}

/**
 * Helper that chains scan → read inventory → replay. It still produces no
 * writes; callers must pipe the projections to a future apply-only entrypoint
 * after operator authorization.
 */
export async function replayFromInventory(input: {
  readonly inventoryScan: Awaited<ReturnType<typeof Inventory.scan>>
  readonly bundlePath: string
  readonly reviewedAt: string
  readonly inventoryReportPath: string
}): Promise<ReplayResult> {
  const report = await readInventoryReport(input.inventoryReportPath)
  if (report.sourceHash !== input.inventoryScan.sourceHash)
    throw Note.fail("conflict", "inventory-source-hash-drift")
  if (report.entryCount !== input.inventoryScan.entries.length)
    throw Note.fail("conflict", "inventory-entry-count-drift")
  return replay({
    sourceHash: input.inventoryScan.sourceHash,
    entries: input.inventoryScan.entries,
    bundlePath: input.bundlePath,
    reviewedAt: input.reviewedAt,
    inventoryReportPath: input.inventoryReportPath,
    mode: "dry-run",
  })
}

export const Reconciliation = { verifyBundle, replay }
export * as ReconciliationNamespace from "./reconciliation"
export { JournalMigration }