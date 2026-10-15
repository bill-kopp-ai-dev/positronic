import { isAlias, isCollection, parseDocument, stringify, visit } from "yaml"
import { Note } from "./note"

export type Value = null | boolean | number | string | Value[] | { [key: string]: Value }
export type Metadata = { [key: string]: Value }

function safe(value: unknown, depth = 0): Value {
  if (depth > 32) throw Note.fail("invalid-input", "yaml-depth")
  if (typeof value === "string" && /[\uD800-\uDFFF]/u.test(value)) throw Note.fail("invalid-input", "utf8-invalid")
  if (value === null || typeof value === "string" || typeof value === "boolean") return value
  if (typeof value === "number" && Number.isFinite(value)) return value
  if (Array.isArray(value)) return value.map((item) => safe(item, depth + 1))
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype)
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, safe(item, depth + 1)]))
  throw Note.fail("invalid-input", "yaml-value")
}

export function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(value))
    return false
  const [year, month, day] = value.slice(0, 10).split("-").map(Number)
  return (
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= new Date(Date.UTC(year, month, 0)).getUTCDate() &&
    Number.isFinite(Date.parse(value))
  )
}

export function validate(metadata: Metadata): void {
  if (typeof metadata.type !== "string" || !metadata.type.trim()) throw Note.fail("invalid-input", "okf-type")
  for (const field of ["title", "description", "resource"])
    if (metadata[field] !== undefined && typeof metadata[field] !== "string")
      throw Note.fail("invalid-input", "okf-field")
  if (
    metadata.tags !== undefined &&
    (!Array.isArray(metadata.tags) || !metadata.tags.every((item) => typeof item === "string"))
  )
    throw Note.fail("invalid-input", "okf-tags")
  if (metadata.protected !== undefined && typeof metadata.protected !== "boolean")
    throw Note.fail("invalid-input", "journal-protection")
  if (metadata.protected_writer_only !== undefined)
    throw Note.fail("invalid-input", "journal-derived-rights")
  if (metadata.lifecycle !== undefined && !["active", "cold"].includes(String(metadata.lifecycle)))
    throw Note.fail("invalid-input", "journal-lifecycle")
  if (metadata.status !== undefined && !["draft", "stable", "deprecated"].includes(String(metadata.status)))
    throw Note.fail("invalid-input", "okf-status")
  for (const field of ["occurred_at", "cooled_at"])
    if (metadata[field] !== undefined && metadata[field] !== null && !validDate(metadata[field]))
      throw Note.fail("invalid-input", "journal-date")
  if (metadata.review !== undefined) {
    if (!Array.isArray(metadata.review) || metadata.review.length > 32)
      throw Note.fail("invalid-input", "journal-review")
    const ids = new Set<string>()
    for (const item of metadata.review) {
      if (!item || Array.isArray(item) || typeof item !== "object") throw Note.fail("invalid-input", "journal-review")
      const review = item as Metadata
      const fields = [
        "id",
        "kind",
        "status",
        "confidence",
        "reason",
        "source",
        "rule_version",
        "flagged_at",
        "reopened_at",
        "resolved_at",
        "related_actions",
      ]
      if (Object.keys(review).some((key) => !fields.includes(key)))
        throw Note.fail("invalid-input", "journal-review-field")
      if (
        typeof review.id !== "string" ||
        !/^review-[a-f0-9]{64}$/.test(review.id) ||
        ids.has(review.id) ||
        typeof review.kind !== "string" ||
        !["contradiction", "stale", "duplicate", "unsupported", "low-confidence", "superseded", "incomplete"].includes(
          review.kind,
        ) ||
        typeof review.status !== "string" ||
        !["pending", "acknowledged", "resolved"].includes(review.status) ||
        typeof review.confidence !== "number" ||
        !Number.isFinite(review.confidence) ||
        review.confidence < 0 ||
        review.confidence > 1 ||
        typeof review.reason !== "string" ||
        !review.reason.length ||
        review.reason.length > 1024 ||
        typeof review.source !== "string" ||
        !review.source.length ||
        review.source.length > 256 ||
        typeof review.rule_version !== "string" ||
        !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(review.rule_version) ||
        typeof review.flagged_at !== "string" ||
        !validDate(review.flagged_at) ||
        (review.reopened_at !== undefined &&
          (typeof review.reopened_at !== "string" || !validDate(review.reopened_at))) ||
        (review.resolved_at !== undefined &&
          (typeof review.resolved_at !== "string" || !validDate(review.resolved_at))) ||
        !Array.isArray(review.related_actions) ||
        review.related_actions.length > 8 ||
        !review.related_actions.every((value) => typeof value === "string" && /^[a-z][a-z0-9._-]{0,63}$/.test(value))
      )
        throw Note.fail("invalid-input", "journal-review")
      if (review.status === "resolved" && review.resolved_at === undefined)
        throw Note.fail("invalid-input", "journal-review-resolution-date")
      ids.add(review.id)
    }
  }
  const actor = (value: Value) => {
    if (
      !value ||
      Array.isArray(value) ||
      typeof value !== "object" ||
      typeof value.by !== "string" ||
      !/^(?:human:[^\s]+|process:[^\s]+|[^\s/]+\/[^\s]+)$/.test(value.by) ||
      (value.at !== undefined && !validDate(value.at))
    )
      throw Note.fail("invalid-input", "okf-actor")
  }
  if (metadata.generated !== undefined) actor(metadata.generated)
  if (metadata.verified !== undefined)
    (Array.isArray(metadata.verified) ? metadata.verified : [metadata.verified]).forEach(actor)
}

/** Strict YAML core schema; no aliases, executable tags, duplicate keys or coercive repair. */
export function parse(document: string): { metadata: Metadata; body: string } {
  if (Buffer.byteLength(document, "utf8") > Note.LIMITS.documentBytes) throw Note.fail("payload-too-large")
  const parsed = frontmatter(document)
  validate(parsed.metadata)
  return parsed
}

/** Safe frontmatter extraction, also used for the reserved root index (which has no type). */
export function frontmatter(document: string): { metadata: Metadata; body: string } {
  if (Buffer.byteLength(document) > Note.LIMITS.responseBytes) throw Note.fail("payload-too-large")
  if (/[\uD800-\uDFFF]/u.test(document)) throw Note.fail("invalid-input", "utf8-invalid")
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(document)
  if (!match) throw Note.fail("invalid-input", "okf-frontmatter")
  const parsed = parseDocument(match[1], { schema: "core", uniqueKeys: true, strict: true })
  if (parsed.errors.length || parsed.warnings.length) throw Note.fail("invalid-input", "yaml-invalid")
  visit(parsed, (_, node, path) => {
    if (path.length > 32 || isAlias(node) || (isCollection(node) && node.items.length > 512))
      throw Note.fail("invalid-input", "yaml-complexity")
  })
  const metadata = safe(parsed.toJS({ maxAliasCount: 0 }))
  if (!metadata || Array.isArray(metadata) || typeof metadata !== "object")
    throw Note.fail("invalid-input", "okf-frontmatter")
  return { metadata, body: document.slice(match[0].length) }
}

export function serialize(metadata: Metadata, body: string): string {
  validate(metadata)
  const document = `---\n${stringify(safe(metadata), { sortMapEntries: true, lineWidth: 0, aliasDuplicateObjects: false })}---\n${body}`
  parse(document)
  return document
}

export * as Okf from "./okf"
