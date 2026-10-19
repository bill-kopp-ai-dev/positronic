import { createHash } from "node:crypto"
import { Schema } from "effect"
import { Note } from "./note"
import { Okf } from "./okf"

export const REVIEW_KINDS = [
  "contradiction",
  "stale",
  "duplicate",
  "unsupported",
  "low-confidence",
  "superseded",
  "incomplete",
] as const
export const REVIEW_STATUSES = ["pending", "acknowledged", "resolved"] as const
export const REVIEW_LIMIT = 32
export const EVENT_LIMIT = 2048
export const EVENT_SUMMARY_LIMIT = Note.LIMITS.notes * 5
export const USE_COUNT_LIMIT = 100_000
export const REINFORCEMENT_COUNT_LIMIT = 10_000
export const REINFORCEMENT_KEY_LIMIT = 256
export const IMPORTANCE_LIMIT = 100
export const POLICY_VERSION = "journal-maintenance-v1"

const reviewId = Schema.String.check(Schema.isPattern(/^review-[a-f0-9]{64}$/))
const ruleVersion = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/))
const source = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(256))
const reason = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(1024))
const action = Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9._-]{0,63}$/))

export const Review = Schema.Struct({
  id: reviewId,
  kind: Schema.Literals(REVIEW_KINDS),
  status: Schema.Literals(REVIEW_STATUSES),
  confidence: Schema.Number.check(Schema.isBetween({ minimum: 0, maximum: 1 })),
  reason,
  source,
  rule_version: ruleVersion,
  flagged_at: Note.DateTime,
  reopened_at: Schema.optional(Note.DateTime),
  resolved_at: Schema.optional(Note.DateTime),
  related_actions: Schema.Array(action).check(Schema.isMaxLength(8)),
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export type Review = Schema.Schema.Type<typeof Review>

export const Operational = Schema.Struct({
  use_count: Schema.Number.check(
    Schema.isInt(),
    Schema.isBetween({ minimum: 0, maximum: USE_COUNT_LIMIT }),
  ),
  last_used_at: Schema.optional(Note.DateTime),
  reinforcement_count: Schema.Number.check(
    Schema.isInt(),
    Schema.isBetween({ minimum: 0, maximum: REINFORCEMENT_COUNT_LIMIT }),
  ),
  last_reinforced_at: Schema.optional(Note.DateTime),
  reinforcement_keys: Schema.optional(Schema.Array(Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/))).check(Schema.isMaxLength(REINFORCEMENT_KEY_LIMIT))),
  importance: Schema.Number.check(Schema.isInt(), Schema.isBetween({ minimum: 0, maximum: IMPORTANCE_LIMIT })),
  policy_version: ruleVersion,
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export type Operational = Schema.Schema.Type<typeof Operational>

export const Event = Schema.Struct({
  id: Schema.String.check(Schema.isPattern(/^event-[a-f0-9]{64}$/)),
  note_id: Note.ID,
  kind: Schema.Literals(["lifecycle", "protection", "review", "reinforcement", "restore", "archive"]),
  before: Schema.optional(Schema.String.check(Schema.isMaxLength(128))),
  after: Schema.String.check(Schema.isMaxLength(128)),
  actor: Note.Text,
  at: Note.DateTime,
  source: Schema.optional(Schema.String.check(Schema.isMaxLength(256))),
  evidence: Schema.optional(Schema.String.check(Schema.isMaxLength(1024))),
  reason: Schema.optional(Schema.String.check(Schema.isMaxLength(1024))),
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export type Event = Schema.Schema.Type<typeof Event>
export const EventSummary = Schema.Struct({
  note_id: Note.ID,
  kind: Schema.Literals(["lifecycle", "protection", "review", "reinforcement", "restore", "archive"]),
  first_at: Note.DateTime,
  count: Schema.Number.check(
    Schema.isInt(),
    Schema.isBetween({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER }),
  ),
  last_event: Event,
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export type EventSummary = Schema.Schema.Type<typeof EventSummary>

export const emptyOperational: Operational = {
  use_count: 0,
  reinforcement_count: 0,
  importance: 0,
  policy_version: POLICY_VERSION,
}

export function validateReview(value: unknown): Review {
  const result = Schema.decodeUnknownSync(Review)(value)
  if (
    !Okf.validDate(result.flagged_at) ||
    (result.reopened_at !== undefined && !Okf.validDate(result.reopened_at)) ||
    (result.resolved_at !== undefined && !Okf.validDate(result.resolved_at)) ||
    (result.status === "resolved" && result.resolved_at === undefined) ||
    (result.reopened_at !== undefined && Date.parse(result.reopened_at) < Date.parse(result.flagged_at)) ||
    (result.resolved_at !== undefined && Date.parse(result.resolved_at) < Date.parse(result.flagged_at))
  )
    throw Note.fail("invalid-input", "journal-review-date")
  return result
}

export function operational(value?: Operational): Operational {
  if (!value) return { ...emptyOperational }
  const result = Schema.decodeUnknownSync(Operational)(value)
  if (
    (result.last_used_at !== undefined && !Okf.validDate(result.last_used_at)) ||
    (result.last_reinforced_at !== undefined && !Okf.validDate(result.last_reinforced_at))
  )
    throw Note.fail("invalid-input", "journal-date")
  return result
}

export function createReview(input: Omit<Review, "id">, noteId: string): Review {
  const value = validateReview({
    ...input,
    id: `review-${createHash("sha256")
      .update(JSON.stringify([noteId, input.kind, input.source, input.rule_version]))
      .digest("hex")}`,
  })
  return value
}

/** Reflags the same rule/source identity without extending its original age. */
export function upsertReview(reviews: readonly Review[], incoming: Review): Review[] {
  const current = reviews.map(validateReview)
  const next = validateReview(incoming)
  const index = current.findIndex((item) => item.id === next.id)
  if (index < 0) {
    if (current.length >= REVIEW_LIMIT) throw Note.fail("journal-full", "review-limit")
    return [...current, next]
  }
  const previous = current[index]
  current[index] = {
    ...next,
    flagged_at: previous.flagged_at,
    ...(previous.reopened_at ? { reopened_at: previous.reopened_at } : {}),
    ...(previous.status === "resolved" ? { status: "resolved", resolved_at: previous.resolved_at } : {}),
  }
  return current
}

/** Reopening is an explicit data transition; it preserves the original flag date. */
export function reopenReview(review: Review, at: string): Review {
  const current = validateReview(review)
  if (!Okf.validDate(at)) throw Note.fail("invalid-input", "journal-date")
  const reopened = { ...current, status: "pending" as const, flagged_at: current.flagged_at, reopened_at: at }
  delete reopened.resolved_at
  return reopened
}

export function blocksRecall(review: Review): boolean {
  return (
    review.status === "pending" &&
    ["contradiction", "stale", "duplicate", "unsupported", "superseded"].includes(review.kind)
  )
}

export function transitionLifecycle(
  metadata: Okf.Metadata,
  lifecycle: "active" | "cold",
  at: string,
): Okf.Metadata {
  if (!Okf.validDate(at)) throw Note.fail("invalid-input", "journal-date")
  const result = { ...metadata, lifecycle } as Okf.Metadata
  if (lifecycle === "cold") result.cooled_at = at
  else delete result.cooled_at
  Okf.validate(result)
  return result
}

export function diagnostics(metadata: Okf.Metadata): string[] {
  const result: string[] = []
  if (metadata.lifecycle === "cold" && metadata.cooled_at === undefined) result.push("cold-missing-cooled-at")
  if (metadata.lifecycle === "active" && metadata.cooled_at !== undefined) result.push("active-has-cooled-at")
  return result
}

/** Explicit repair. Parsing and reads never call this or infer a timestamp. */
export function repairColdDate(metadata: Okf.Metadata, at: string): Okf.Metadata {
  if (metadata.lifecycle !== "cold" || metadata.cooled_at !== undefined)
    throw Note.fail("conflict", "cold-date-repair-not-required")
  return transitionLifecycle(metadata, "cold", at)
}

export function appendEvent(
  events: readonly Event[] | undefined,
  summaries: readonly EventSummary[] | undefined,
  event: Event,
): { events: Event[]; summaries: EventSummary[] } {
  let current = (events ?? []).map((item) => Schema.decodeUnknownSync(Event)(item))
  let compacted = (summaries ?? []).map((item) => Schema.decodeUnknownSync(EventSummary)(item))
  const next = Schema.decodeUnknownSync(Event)(event)
  if (!Okf.validDate(next.at)) throw Note.fail("invalid-input", "journal-date")
  if (current.some((item) => item.id === next.id) || compacted.some((item) => item.last_event.id === next.id))
    return { events: current, summaries: compacted }
  if (current.length >= EVENT_LIMIT) {
    for (const item of current) {
      const index = compacted.findIndex((summary) => summary.note_id === item.note_id && summary.kind === item.kind)
      if (index < 0) {
        if (compacted.length >= EVENT_SUMMARY_LIMIT)
          throw Note.fail("journal-full", "maintenance-event-summary-limit")
        compacted.push({ note_id: item.note_id, kind: item.kind, first_at: item.at, count: 1, last_event: item })
        continue
      }
      const previous = compacted[index]
      if (previous.count === Number.MAX_SAFE_INTEGER)
        throw Note.fail("journal-full", "maintenance-event-summary-limit")
      compacted[index] = {
        ...previous,
        count: previous.count + 1,
        last_event: item,
      }
    }
    current = []
  }
  return { events: [...current, next], summaries: compacted }
}

export function eventId(input: Omit<Event, "id">): string {
  return `event-${createHash("sha256").update(JSON.stringify(input)).digest("hex")}`
}

export * as Maintenance from "./maintenance"
