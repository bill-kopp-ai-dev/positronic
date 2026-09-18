import { Schema } from "effect"

export const JOURNAL_SCHEMA_VERSION = 1

export const JournalHeader = Schema.Struct({
  schemaVersion: Schema.Literal(JOURNAL_SCHEMA_VERSION),
  projectKey: Schema.String.check(Schema.isMinLength(1)),
  journalPointer: Schema.String.check(Schema.isMinLength(1)),
  projectPath: Schema.String.check(Schema.isMinLength(1)),
  displayName: Schema.String.check(Schema.isMinLength(1)),
  createdAt: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0)),
  lastEntryAt: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0)),
})
export interface JournalHeader extends Schema.Schema.Type<typeof JournalHeader> {}

export const JournalEntry = Schema.Struct({
  timestamp: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0)),
  author: Schema.String.check(Schema.isMinLength(1)),
  body: Schema.String.check(Schema.isMinLength(1)),
  references: Schema.optional(Schema.Array(Schema.String)),
})
export interface JournalEntry extends Schema.Schema.Type<typeof JournalEntry> {}

export const JournalFilter = Schema.Struct({
  since: Schema.optional(Schema.Number),
  until: Schema.optional(Schema.Number),
  author: Schema.optional(Schema.String),
  topic: Schema.optional(Schema.String),
})
export interface JournalFilter extends Schema.Schema.Type<typeof JournalFilter> {}

export const AppendInput = Schema.Struct({
  author: Schema.String.check(Schema.isMinLength(1)),
  body: Schema.String.check(Schema.isMinLength(1)),
  references: Schema.optional(Schema.Array(Schema.String)),
  timestamp: Schema.optional(Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0))),
})
export interface AppendInput extends Schema.Schema.Type<typeof AppendInput> {}

export const JournalSummary = Schema.Struct({
  timestamp: Schema.Number,
  author: Schema.String,
  preview: Schema.String,
})
export interface JournalSummary extends Schema.Schema.Type<typeof JournalSummary> {}

export class JournalError extends Schema.TaggedErrorClass<JournalError>()("JournalError", {
  reason: Schema.Literals([
    "missing-header",
    "corrupt-header",
    "wrong-project",
    "corrupt-entry",
    "entry-too-large",
    "journal-full",
    "io",
    "invalid-input",
  ]),
  path: Schema.optional(Schema.String),
  message: Schema.optional(Schema.String),
}) {}

export function encodeMetadata(value: unknown): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url")
}

export function decodeMetadata<T>(value: string): T {
  return JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as T
}

export function fingerprint(value: string): string {
  const hasher = new Bun.CryptoHasher("sha256")
  hasher.update(value)
  return hasher.digest("hex")
}

export function previewOf(body: string, max = 120): string {
  const single = body.replace(/\s+/g, " ").trim()
  return single.length <= max ? single : single.slice(0, max - 1) + "…"
}

export function matchesFilter(entry: JournalEntry, filter: JournalFilter | undefined): boolean {
  if (!filter) return true
  if (filter.since !== undefined && entry.timestamp < filter.since) return false
  if (filter.until !== undefined && entry.timestamp > filter.until) return false
  if (filter.author !== undefined && entry.author !== filter.author) return false
  if (filter.topic !== undefined) {
    const haystack = `${entry.body}\n${entry.references?.join("\n") ?? ""}`.toLocaleLowerCase()
    if (!haystack.includes(filter.topic.toLocaleLowerCase())) return false
  }
  return true
}

export * as Schema from "./schema"
