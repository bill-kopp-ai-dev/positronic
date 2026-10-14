import { createHash } from "node:crypto"
import { Note } from "./note"
import { Okf } from "./okf"

export interface LegacyEntry {
  readonly position: number
  readonly timestamp: number
  readonly author: string
  readonly body: string
  readonly references?: readonly string[]
}

export interface ConvertedEntry {
  readonly position: number
  readonly sourceHash: string
  readonly noteId: string
  readonly documentHash: string
  readonly document: string
}

/** Pure conversion helper. It creates no bundle files, ACL, operations, or grants. */
export function convertLegacyEntries(input: {
  readonly sourceHash: string
  readonly entries: readonly LegacyEntry[]
  readonly convertedAt: string
}): ConvertedEntry[] {
  if (!/^[a-f0-9]{64}$/.test(input.sourceHash)) throw Note.fail("invalid-input", "legacy-source-hash")
  if (!Okf.validDate(input.convertedAt)) throw Note.fail("invalid-input", "legacy-conversion-time")
  const positions = new Set<number>()
  return input.entries.map((entry) => {
    if (
      !Number.isSafeInteger(entry.position) ||
      entry.position < 0 ||
      positions.has(entry.position) ||
      !Number.isSafeInteger(entry.timestamp) ||
      typeof entry.author !== "string" ||
      !entry.author.trim() ||
      typeof entry.body !== "string" ||
      !entry.body.trim() ||
      (entry.references !== undefined && !entry.references.every((reference) => typeof reference === "string"))
    )
      throw Note.fail("invalid-input", "legacy-entry-invalid")
    positions.add(entry.position)
    const sourceHash = createHash("sha256").update(JSON.stringify(entry)).digest("hex")
    const noteId = `legacy-${entry.position}-${createHash("sha256")
      .update(JSON.stringify([input.sourceHash, entry.position]))
      .digest("hex")
      .slice(0, 20)}`
    const metadata: Okf.Metadata = {
      type: "LegacyJournalEntry",
      title: `Imported legacy entry ${entry.position + 1}`,
      generated: { by: "positronic/journal-migration", at: input.convertedAt },
      legacy_author: entry.author,
      legacy_timestamp_ms: entry.timestamp,
      legacy_references: [...(entry.references ?? [])],
    }
    const importedDate = new Date(entry.timestamp)
    if (Number.isFinite(importedDate.getTime())) {
      const occurredAt = importedDate.toISOString()
      if (Okf.validDate(occurredAt)) metadata.occurred_at = occurredAt
    }
    const document = Okf.serialize(metadata, entry.body)
    return {
      position: entry.position,
      sourceHash,
      noteId,
      documentHash: createHash("sha256").update(document).digest("hex"),
      document,
    }
  })
}

/** Refuses duplicate manifest positions/IDs and reports exact count drift. */
export function validateManifest(input: {
  readonly entries: readonly ConvertedEntry[]
  readonly expectedCount: number
}): void {
  if (
    input.entries.length !== input.expectedCount ||
    new Set(input.entries.map((entry) => entry.position)).size !== input.entries.length ||
    new Set(input.entries.map((entry) => entry.noteId)).size !== input.entries.length ||
    input.entries.some((entry) => {
      if (!/^[a-f0-9]{64}$/.test(entry.sourceHash) || !/^[a-f0-9]{64}$/.test(entry.documentHash)) return true
      return createHash("sha256").update(entry.document).digest("hex") !== entry.documentHash
    })
  )
    throw Note.fail("conflict", "legacy-manifest-mismatch")
}

export * as JournalMigration from "./migration"
