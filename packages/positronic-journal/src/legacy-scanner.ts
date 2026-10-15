import { createHash } from "node:crypto"
import { Note } from "./note"
import type { LegacyEntry as ConvertedLegacyEntry } from "./migration"

/**
 * Detected legacy encoding. Both formats are deterministic, line-oriented,
 * and intentionally narrow — heuristics are refused by throwing Note.fail
 * with code "legacy-format-unrecognized" so that operators must seed an
 * explicit mapping before we touch any byte position further in the pipeline.
 */
export type LegacyFormat = "v1-markdown-marker" | "v1-heading" | "v1-frontmatter"

/**
 * Scanner output. The `sourceHash` is stable across rescans of the same
 * byte sequence (sha256 over UTF-8 of the original file contents) so
 * downstream reconciliation can detect drift without trusting caller state.
 */
export interface LegacyScanResult {
  readonly entries: readonly ConvertedLegacyEntry[]
  readonly sourceHash: string
  readonly format: LegacyFormat
  readonly scannedAt: string
  readonly origin: string
}

export interface ScanInput {
  readonly origin: string
  readonly contents: string
  readonly scannedAt: string
}

const HEADING_DATE = "\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d+)?(?:Z|[+-]\\d{2}:\\d{2})"
const HEADING_RE = new RegExp(
  `^## (${HEADING_DATE}) [·|] (.+?)\\n\\n([\\s\\S]*?)(?=\\n## (?:${HEADING_DATE}) [·|] |$)`,
  "gm",
)
const FRONTMATTER_RE = /^---\nauthor: (.+?)\ntimestamp_ms: (\d+)\nreferences: (\[.*\]|)\n\n([\s\S]*?)\n---$/gm
const HEADER_MARKER = /^<!-- positronic-journal: ([A-Za-z0-9_-]+) -->$/gm
const ENTRY_MARKER = /^<!-- positronic-entry: ([A-Za-z0-9_-]+) -->$/gm

function decodeMetadata(value: string): unknown {
  if (!value || Buffer.from(value, "base64url").toString("base64url") !== value)
    throw Note.fail("invalid-input", "legacy-metadata-encoding")
  try {
    const json = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.from(value, "base64url"))
    return JSON.parse(json)
  } catch {
    throw Note.fail("invalid-input", "legacy-metadata-json")
  }
}

function scanMarkdownMarkers(contents: string): ConvertedLegacyEntry[] | undefined {
  const headers = [...contents.matchAll(HEADER_MARKER)]
  if (!headers.length) return undefined
  if (headers.length !== 1) throw Note.fail("conflict", "legacy-header-marker-count")
  const header = decodeMetadata(headers[0][1])
  if (
    !header || typeof header !== "object" || Array.isArray(header) ||
    (header as { schemaVersion?: unknown }).schemaVersion !== 1 ||
    typeof (header as { projectKey?: unknown }).projectKey !== "string" ||
    typeof (header as { projectPath?: unknown }).projectPath !== "string" ||
    typeof (header as { displayName?: unknown }).displayName !== "string" ||
    typeof (header as { journalPointer?: unknown }).journalPointer !== "string" ||
    !Number.isSafeInteger((header as { createdAt?: unknown }).createdAt) ||
    !Number.isSafeInteger((header as { lastEntryAt?: unknown }).lastEntryAt)
  ) throw Note.fail("invalid-input", "legacy-header-marker-invalid")
  const markers = [...contents.matchAll(ENTRY_MARKER)]
  if ((contents.match(/^<!-- positronic-entry:/gm) ?? []).length !== markers.length)
    throw Note.fail("invalid-input", "legacy-entry-marker-invalid")
  const entries = markers.map((match, position) => {
    const value = decodeMetadata(match[1])
    if (
      !value || typeof value !== "object" || Array.isArray(value) ||
      !Number.isSafeInteger((value as { timestamp?: unknown }).timestamp) ||
      typeof (value as { author?: unknown }).author !== "string" ||
      !(value as { author: string }).author.trim() ||
      typeof (value as { body?: unknown }).body !== "string" ||
      !(value as { body: string }).body.trim() ||
      ((value as { references?: unknown }).references !== undefined &&
        (!Array.isArray((value as { references: unknown }).references) ||
          !(value as { references: unknown[] }).references.every((reference) => typeof reference === "string")))
    ) throw Note.fail("invalid-input", "legacy-entry-marker-invalid")
    const entry = value as { timestamp: number; author: string; body: string; references?: string[] }
    return {
      position,
      timestamp: entry.timestamp,
      author: entry.author,
      body: bounded(entry.body),
      ...(entry.references ? { references: entry.references } : {}),
    }
  })
  dedupePositions(entries)
  return entries
}

function splitHeadingEntries(contents: string): ConvertedLegacyEntry[] {
  const matches = [...contents.matchAll(HEADING_RE)]
  if (matches.length === 0) return []
  return matches
    .map<ConvertedLegacyEntry | null>((match) => {
      const occurredAt = match[1]
      const author = match[2].trim()
      const body = bounded(match[3].trim())
      const timestamp = Date.parse(occurredAt)
      if (!Number.isFinite(timestamp)) return null
      return { position: -1, timestamp, author, body }
    })
    .filter((value): value is ConvertedLegacyEntry => value !== null)
    .map((entry, position) => ({ ...entry, position }))
}

function bounded(body: string): string {
  return body.length > Note.LIMITS.documentBytes ? body.slice(0, Note.LIMITS.documentBytes) : body
}

function parseReferences(raw: string): readonly string[] {
  const trimmed = raw.trim()
  if (!trimmed) return []
  if (!trimmed.startsWith("[") || !trimmed.endsWith("]")) throw Note.fail("invalid-input", "legacy-references-shape")
  const inner = trimmed.slice(1, -1).trim()
  if (!inner) return []
  return inner
    .split(",")
    .map((item) => item.trim())
    .map((item) => {
      if (!(item.startsWith('"') && item.endsWith('"')) && !(item.startsWith("'") && item.endsWith("'")))
        throw Note.fail("invalid-input", "legacy-references-quoting")
      return item.slice(1, -1)
    })
}

function dedupePositions(entries: ConvertedLegacyEntry[]): void {
  const seen = new Set<number>()
  for (const entry of entries) {
    if (seen.has(entry.position)) throw Note.fail("conflict", "legacy-duplicate-position")
    seen.add(entry.position)
  }
}

/**
 * Deterministic legacy scanner. No I/O is performed; the caller supplies the
 * raw byte contents. Empty input returns an empty entry list without throwing.
 * Unrecognized shapes surface a typed Note.fail so the operator can extend the
 * supported format list explicitly rather than letting heuristic drift leak
 * into downstream stages.
 */
export function scan(input: ScanInput): LegacyScanResult {
  if (!input.origin.trim()) throw Note.fail("invalid-input", "legacy-origin-empty")
  if (!input.scannedAt.trim()) throw Note.fail("invalid-input", "legacy-scan-time-empty")
  const sourceHash = createHash("sha256").update(input.contents).digest("hex")
  const marked = scanMarkdownMarkers(input.contents)
  if (marked) return { entries: marked, sourceHash, format: "v1-markdown-marker", scannedAt: input.scannedAt, origin: input.origin }
  const heading = splitHeadingEntries(input.contents)
  if (heading.length > 0) {
    dedupePositions(heading)
    return { entries: heading, sourceHash, format: "v1-heading", scannedAt: input.scannedAt, origin: input.origin }
  }
  const frontmatter = [...input.contents.matchAll(FRONTMATTER_RE)]
  if (frontmatter.length > 0) {
    const entries: ConvertedLegacyEntry[] = frontmatter.map((match, position) => {
      const author = match[1].trim()
      const timestamp = Number(match[2])
      const references = parseReferences(match[3])
      const body = bounded(match[4].trim())
      return { position, timestamp, author, body, references }
    })
    dedupePositions(entries)
    return {
      entries,
      sourceHash,
      format: "v1-frontmatter",
      scannedAt: input.scannedAt,
      origin: input.origin,
    }
  }
  if (input.contents.trim().length === 0) {
    return { entries: [], sourceHash, format: "v1-heading", scannedAt: input.scannedAt, origin: input.origin }
  }
  throw Note.fail("invalid-input", "legacy-format-unrecognized")
}

export const LegacyJournalScanner = { scan }
export * as LegacyScanner from "./legacy-scanner"
