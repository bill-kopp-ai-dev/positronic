import { Schema } from "effect"
import { Note } from "./note"
import { Okf } from "./okf"
import { fingerprint } from "./schema"

/** Already authorized for exactly one source access class; no raw operation or free-form diagnostic. */
export const Projection = Schema.Struct({
  completionID: Note.Revision,
  operationID: Note.Text,
  attempt: Schema.Int.check(Schema.isGreaterThan(0)),
  sourceSessionID: Note.Text,
  projectKey: Schema.optional(Note.Key),
  action: Schema.Literals(["create", "update", "recreate"]),
  state: Schema.Literals(["success", "partial", "failed"]),
  phase: Schema.Literals(["inventory", "processing", "publishing", "complete"]),
  createdAt: Note.DateTime,
  finishedAt: Note.DateTime,
  processed: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1 })),
  batches: Schema.optional(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
  analysisCalls: Schema.optional(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
  result: Schema.optional(Schema.Literals(["published", "no-op", "no-sources"])),
  resumable: Schema.Boolean,
  diagnostic: Schema.optional(
    Schema.Literals([
      "interrupted",
      "budget-exhausted",
      "source-changed",
      "revision-changed",
      "permission-insufficient",
      "invalid-contract",
      "unavailable",
    ]),
  ),
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export type Projection = Schema.Schema.Type<typeof Projection>

export const destination = (projectKey: string | undefined, sessionID: string) =>
  fingerprint(JSON.stringify([projectKey ?? "global", sessionID]))
export const requestKey = (completionID: string, destination: string) =>
  fingerprint(JSON.stringify(["dream-journal-v1", completionID, destination]))

export function toDreamSnapshotNote(raw: Projection): Note.Content {
  const projection = Schema.decodeUnknownSync(Projection)(raw)
  if (
    !Okf.validDate(projection.finishedAt) ||
    !Okf.validDate(projection.createdAt) ||
    Date.parse(projection.finishedAt) < Date.parse(projection.createdAt)
  )
    throw Note.fail("invalid-input", "dream-conclusion-date")
  const content: Note.Content = {
    type: "JournalEntry:DreamSystem",
    title: `Dream ${projection.state} · ${projection.operationID.slice(0, 36)} · attempt ${projection.attempt}`,
    tags: ["dream", `dream:${projection.state}`, "auto:heartbeat"],
    occurred_at: projection.finishedAt,
    body: [
      `Dream ${projection.action} attempt: ${projection.state}.`,
      `Operation: ${projection.operationID}; completion: ${projection.completionID}; attempt: ${projection.attempt}.`,
      `Source: session:${projection.sourceSessionID}; project: ${projection.projectKey ?? "global"}.`,
      `Started: ${projection.createdAt}; finished: ${projection.finishedAt}; phase: ${projection.phase}.`,
      `Source coverage: 1 authorized source; processed: ${projection.processed}. This is cumulative operation progress for this source, not published facts or writes.`,
      `Batches: ${projection.batches ?? "unavailable for this access class"}; analysis calls: ${projection.analysisCalls ?? "unavailable for this access class"}.`,
      `Result: ${projection.result ?? "unavailable"}; resumable: ${projection.resumable}.`,
      ...(projection.diagnostic ? [`Diagnostic: ${projection.diagnostic}.`] : []),
      ...(projection.state === "partial"
        ? [
            "This partial attempt does not establish graph publication or the definitive end of the operation. A resume produces a separate completion.",
          ]
        : []),
      "This snapshot contains only this source's authorized projection; global totals and other sources are omitted.",
    ].join("\n\n"),
  }
  if (Buffer.byteLength(content.body) > 6000) throw Note.fail("payload-too-large", "dream-snapshot-limit")
  return content
}
export * as DreamSnapshot from "./dream-snapshot"
