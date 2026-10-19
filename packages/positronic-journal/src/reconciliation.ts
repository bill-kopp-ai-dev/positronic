import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import { resolve } from "node:path"
import { Effect } from "effect"
import { Conformance } from "./conformance"
import { Note } from "./note"
import { Okf } from "./okf"
import { Paths } from "./paths"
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
  readonly action: "create" | "update" | "recreate" | "skip"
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
): Promise<{
  readonly entryCount: number
  readonly sourceHash: string
  readonly entries: readonly { readonly noteId: string; readonly position: number; readonly documentHash: string }[]
}> {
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
    typeof (parsed as { entryCount?: unknown }).entryCount !== "number" ||
    !Array.isArray((parsed as { entries?: unknown }).entries)
  )
    throw Note.fail("invalid-input", "inventory-report-schema")
  const entries = (parsed as { entries: unknown[] }).entries.map((entry) => {
    if (
      !entry || typeof entry !== "object" || Array.isArray(entry) ||
      typeof (entry as { noteId?: unknown }).noteId !== "string" ||
      !Number.isSafeInteger((entry as { position?: unknown }).position) ||
      typeof (entry as { documentHash?: unknown }).documentHash !== "string"
    ) throw Note.fail("invalid-input", "inventory-report-entry")
    return entry as { noteId: string; position: number; documentHash: string }
  })
  return {
    sourceHash: (parsed as { sourceHash: string }).sourceHash,
    entryCount: (parsed as { entryCount: number }).entryCount,
    entries,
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

/** Validates the reviewed conversion manifest against exact bundle bytes. */
export async function verifyManifest(input: {
  readonly bundlePath: string
  readonly sourceHash: string
  readonly expectedCount: number
  readonly entries: readonly ConvertedEntry[]
}): Promise<VerifyBundleResult> {
  JournalMigration.validateManifest({ entries: input.entries, expectedCount: input.expectedCount })
  if (!/^[a-f0-9]{64}$/.test(input.sourceHash)) throw Note.fail("invalid-input", "legacy-manifest-source-hash")
  const root = resolve(input.bundlePath)
  const result = await verifyBundle({ bundlePath: root })
  const diagnostics = [...result.diagnostics]
  for (const entry of input.entries) {
    const path = resolve(root, "notes", `${entry.noteId}.md`)
    if (!path.startsWith(`${root}/`)) throw Note.fail("invalid-input", "manifest-path-escape")
    const document = await readFile(path, "utf8").catch((cause: unknown) => {
      if ((cause as NodeJS.ErrnoException).code === "ENOENT") return undefined
      throw Note.fail("io", "manifest-note-read")
    })
    if (document === undefined) diagnostics.push({ path, code: "manifest-note-missing" })
    else if (document !== entry.document || createHash("sha256").update(document).digest("hex") !== entry.documentHash)
      diagnostics.push({ path, code: "manifest-note-diverged" })
  }
  return { ...result, conformant: result.conformant && diagnostics.length === 0, diagnostics }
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
  const byPosition = new Map(input.inventoryScan.entries.map((entry) => [entry.position, entry]))
  if (
    report.entries.length !== input.inventoryScan.entries.length ||
    report.entries.some((item) => {
      const entry = byPosition.get(item.position)
      return !entry || entry.noteId !== item.noteId || entry.documentHash !== item.documentHash
    })
  ) throw Note.fail("conflict", "inventory-manifest-drift")
  const projected = replay({
    sourceHash: input.inventoryScan.sourceHash,
    entries: input.inventoryScan.entries,
    bundlePath: input.bundlePath,
    reviewedAt: input.reviewedAt,
    inventoryReportPath: input.inventoryReportPath,
    mode: "dry-run",
  })
  const root = resolve(input.bundlePath)
  const projections = await Promise.all(projected.projections.map(async (projection) => {
    const entry = byPosition.get(Number(projection.operationId.slice("replay-".length)))
    if (!entry) throw Note.fail("conflict", "inventory-position-missing")
    const path = resolve(root, "notes", `${entry.noteId}.md`)
    if (!path.startsWith(`${root}/`)) throw Note.fail("invalid-input", "manifest-path-escape")
    const existing = await readFile(path, "utf8").catch((cause: unknown) => {
      if ((cause as NodeJS.ErrnoException).code === "ENOENT") return undefined
      throw Note.fail("io", "replay-note-read")
    })
    if (existing === undefined) return projection
    if (existing !== entry.document || createHash("sha256").update(existing).digest("hex") !== entry.documentHash)
      throw Note.fail("conflict", "converted-note-divergence")
    return { ...projection, action: "skip" as const }
  }))
  const wouldSkip = projections.filter((item) => item.action === "skip").length
  return { ...projected, projections, wouldSkip, wouldPublish: projections.length - wouldSkip }
}

export interface ApplyInput {
  readonly journal?: import("./bundle-store").BundleJournalStore
  readonly home: string
  readonly target: import("./note").Target
  readonly principal: import("./note").Principal
  readonly sourceHash: string
  readonly inventoryReportPath: string
  readonly reviewedAt: string
  readonly inventoryScan: Awaited<ReturnType<typeof Inventory.scan>>
  readonly dryRun: boolean
}

export interface AppliedProjection {
  readonly noteId: string
  readonly operationId: string
  readonly action: "created" | "skipped" | "rejected"
  readonly documentRevision: string
  readonly destination: string
  readonly requestKey: string
  readonly reason?: string
}

export interface ApplyResult {
  readonly sourceHash: string
  readonly dryRun: boolean
  readonly reviewedAt: string
  readonly published: number
  readonly skipped: number
  readonly rejected: number
  readonly projections: readonly AppliedProjection[]
}

export async function apply(input: ApplyInput): Promise<ApplyResult> {
  if (!input.journal) throw Note.fail("disabled", "apply-missing-journal")
  if (!/^[a-f0-9]{64}$/.test(input.sourceHash)) throw Note.fail("invalid-input", "apply-source-hash")
  if (input.sourceHash !== input.inventoryScan.sourceHash)
    throw Note.fail("conflict", "apply-source-hash-drift")
  if (!Okf.validDate(input.reviewedAt)) throw Note.fail("invalid-input", "apply-reviewed-at")
  const report = await readInventoryReport(input.inventoryReportPath)
  if (report.sourceHash !== input.inventoryScan.sourceHash)
    throw Note.fail("conflict", "apply-source-hash-drift")
  if (report.entryCount !== input.inventoryScan.entries.length)
    throw Note.fail("conflict", "apply-entry-count-drift")
  // Sanity-check the manifest against the scan: each entry in the
  // report must match a scan entry by (noteId, documentHash) and
  // the scan entries must be convertible to `ConvertedEntry` with
  // a serialized `document` (validated by validateManifest below).
  const byPosition = new Map(input.inventoryScan.entries.map((entry) => [entry.position, entry]))
  if (
    report.entries.length !== input.inventoryScan.entries.length ||
    report.entries.some((item) => {
      const entry = byPosition.get(item.position)
      return !entry || entry.noteId !== item.noteId || entry.documentHash !== item.documentHash
    })
  ) throw Note.fail("conflict", "apply-manifest-drift")
  // Validate the supplied entries against `validateManifest` so that
  // any synthetic scan without serialized documents is rejected
  // before we ever call into noteAppend.
  const converted = input.inventoryScan.entries as unknown as readonly ConvertedEntry[]
  try {
    JournalMigration.validateManifest({ entries: [...converted], expectedCount: converted.length })
  } catch (cause: unknown) {
    if (cause instanceof Note.Error) throw cause
    throw Note.fail("invalid-input", "apply-manifest-mismatch")
  }
  const bundleRoot = Paths.bundlePath(input.home, input.target.key)
  const projected = replay({
    sourceHash: input.inventoryScan.sourceHash,
    entries: converted,
    bundlePath: bundleRoot,
    reviewedAt: input.reviewedAt,
    inventoryReportPath: input.inventoryReportPath,
    mode: "dry-run",
  })
  const projections: AppliedProjection[] = []
  let published = 0
  let skipped = 0
  let rejected = 0
  for (const projection of projected.projections) {
    const entry = byPosition.get(Number(projection.operationId.slice("replay-".length))) as ConvertedEntry | undefined
    if (!entry) {
      rejected++
      projections.push({ ...projection, action: "rejected", reason: "position-missing" })
      continue
    }
    if (projection.action === "skip" || input.dryRun) {
      skipped++
      projections.push({ ...projection, action: "skipped" })
      continue
    }
    const document = entry.document
    if (typeof document !== "string" || document.length === 0) {
      rejected++
      projections.push({ ...projection, action: "rejected", reason: "document-missing" })
      continue
    }
    const documentHash = createHash("sha256").update(document).digest("hex")
    if (documentHash !== entry.documentHash) {
      rejected++
      projections.push({ ...projection, action: "rejected", reason: "document-hash-diverged" })
      continue
    }
    // Idempotency for J-8.4: consult noteRead before publishing and
    // classify the entry as `skipped` when the noteId already
    // exists. The principal passed to apply does not require read
    // rights because the read is internal to the projection.
    let alreadyPresent = false
    try {
      const readExit = await Effect.runPromiseExit(
        input.journal!.noteRead(input.target, entry.noteId, input.principal) as Effect.Effect<
          unknown,
          Note.Error
        >,
      )
      if (readExit._tag === "Success") alreadyPresent = true
    } catch {
      // absent notes map to not-found; treat any other error as "absent"
    }
    if (alreadyPresent) {
      skipped++
      projections.push({ ...projection, action: "skipped", reason: "already-present" })
      continue
    }
    let handle
    try {
      handle = await Effect.runPromise(
        input.journal.request(input.target, input.principal) as Effect.Effect<
          { requestId: string },
          Note.Error
        >,
      )
    } catch (cause: unknown) {
      const reason =
        cause && typeof cause === "object" && "code" in cause
          ? String((cause as { code: unknown }).code)
          : "request-failed"
      rejected++
      projections.push({ ...projection, action: "rejected", reason })
      continue
    }
    try {
      const parsed = Okf.parse(document)
      // Reduce the parsed metadata to plain literal slots before
      // forwarding to `noteAppend` so Schema.decodeUnknownSync does
      // not see any wrapper-class prototypes that `safe` rejects.
      const title = parsed.metadata.title
      const description = parsed.metadata.description
      const tags = Array.isArray(parsed.metadata.tags)
        ? parsed.metadata.tags.map((t) => String(t))
        : undefined
      const occurred = parsed.metadata.occurred_at
      const contentInput = {
        type: String(parsed.metadata.type),
        body: parsed.body,
        ...(typeof title === "string" ? { title } : {}),
        ...(typeof description === "string" ? { description } : {}),
        ...(tags ? { tags } : {}),
        ...(typeof occurred === "string" ? { occurred_at: occurred } : {}),
      }
      const appendInput: import("./note").Append = {
        requestId: handle.requestId,
        ifAbsent: true,
        input: contentInput,
      }
      const result = await Effect.runPromise(
        input.journal!.noteAppendAtId(input.target, entry.noteId, appendInput, input.principal) as Effect.Effect<
          { documentRevision: string },
          Note.Error
        >,
      )
      // `documentRevision` reflects the bundle-store re-serialized
      // document (with `generated` and `sources` injected); that
      // fingerprint is intentionally distinct from the canonical
      // manifest `documentHash`. Both hash spaces are valid; the
      // apply path only asserts that the publish succeeded.
      if (typeof result.documentRevision !== "string" || result.documentRevision.length === 0) {
        rejected++
        projections.push({ ...projection, action: "rejected", reason: "missing-revision" })
        continue
      }
      published++
      projections.push({ ...projection, action: "created", documentRevision: result.documentRevision })
    } catch (cause: unknown) {
      const reason =
        cause && typeof cause === "object" && "code" in cause
          ? String((cause as { code: unknown }).code)
          : "append-failed"
      skipped++
      projections.push({ ...projection, action: "skipped", reason })
    }
  }
  return {
    sourceHash: input.inventoryScan.sourceHash,
    dryRun: input.dryRun,
    reviewedAt: input.reviewedAt,
    published,
    skipped,
    rejected,
    projections,
  }
}

export const Reconciliation = { verifyBundle, verifyManifest, replay, replayFromInventory, apply }
export * as ReconciliationNamespace from "./reconciliation"
export { JournalMigration }
