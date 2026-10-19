import { createHash } from "node:crypto"
import { Schema } from "effect"
import { Note } from "./note"

/** A neutral, bounded description of one authorized journal file for a graph adapter. */
export interface SourceDescription {
  readonly bundleId: string
  readonly noteId: string
  readonly sourceId: string
  readonly sourceRevision: string
  readonly projectKey?: string
  readonly sessionID?: string
  readonly access: "project" | "session" | "global"
  readonly observedAt: string
  readonly title: string
  readonly summary: string
  readonly content: string
  readonly metadata: Readonly<Record<string, string>>
  readonly links: readonly string[]
}

export type Identity = Pick<SourceDescription, "bundleId" | "noteId" | "sourceId" | "projectKey" | "sessionID">

export const Description = Schema.Struct({
  bundleId: Note.Text,
  noteId: Note.ID,
  sourceId: Note.Text,
  sourceRevision: Note.Revision,
  projectKey: Schema.optional(Note.Key),
  sessionID: Schema.optional(Note.Text),
  access: Schema.Literals(["project", "session", "global"]),
  observedAt: Note.DateTime,
  title: Schema.String,
  summary: Schema.String,
  content: Schema.String.check(Schema.isMaxLength(8000)),
  metadata: Schema.Record(Schema.String, Schema.String),
  links: Schema.Array(Note.ID),
}).annotate({ parseOptions: { onExcessProperty: "error" } })

export function stableSourceID(bundleId: string, noteId: string): string {
  return createHash("sha256").update(JSON.stringify(["journal-source-v1", bundleId, noteId])).digest("hex")
}

/** Builds a graph-neutral descriptor. The caller must pass a currently authorized, active note. */
export function describeSource(input: {
  readonly bundleId: string
  readonly projectKey?: string
  readonly sessionID?: string
  readonly detail: Schema.Schema.Type<typeof Note.Detail>
  readonly observedAt?: string
}): SourceDescription {
  if (!input.bundleId.trim()) throw Note.fail("invalid-input", "journal-source-bundle")
  const { summary } = input.detail
  if (summary.archived || summary.lifecycle !== "active" || summary.status === "deprecated" || summary.pendingReview)
    throw Note.fail("forbidden", "journal-source-ineligible")
  const parsed = input.detail.document
  const observedAt = input.observedAt ?? summary.generatedAt ?? new Date(0).toISOString()
  const sourceRevision = createHash("sha256").update(parsed).digest("hex")
  const sourceId = stableSourceID(input.bundleId, summary.noteId)
  const title = summary.title || summary.type
  const content = boundedUtf8([title, summary.description, input.detail.body].filter(Boolean).join("\n\n"), 8000)
  const labels = [summary.type, summary.title, summary.description, ...summary.tags].filter(Boolean)
  const metadata = Object.fromEntries(
    [
      ["journal.entry", "true"],
      ["journal.noteId", summary.noteId],
      ["journal.type", summary.type],
      ["journal.status", summary.status],
      ["journal.lifecycle", summary.lifecycle],
      ["journal.labels", labels.join(" ").slice(0, 1000)],
    ].filter(([, value]) => value),
  )
  return {
    bundleId: input.bundleId,
    noteId: summary.noteId,
    sourceId,
    sourceRevision,
    ...(input.projectKey ? { projectKey: input.projectKey } : {}),
    ...(input.sessionID ? { sessionID: input.sessionID } : {}),
    access: input.sessionID ? "session" : input.projectKey ? "project" : "global",
    observedAt,
    title,
    summary: summary.description,
    content,
    metadata,
    links: markdownNoteLinks(input.detail.body),
  }
}

/** Only explicit Markdown links to canonical note files create graph edge candidates. */
export function markdownNoteLinks(body: string): string[] {
  const links = new Set<string>()
  for (const match of body.matchAll(/\[[^\]]*\]\(notes\/([A-Za-z0-9][A-Za-z0-9_-]{0,127})\.md(?:#[^)]*)?\)/gu))
    links.add(match[1])
  return [...links]
}

function boundedUtf8(value: string, limit: number): string {
  let output = ""
  for (const character of value) {
    if (Buffer.byteLength(output + character, "utf8") > limit) break
    output += character
  }
  return output
}

export * as JournalSource from "./source"
