import { Schema } from "effect"
import { HttpApiEndpoint, OpenApi } from "effect/unstable/httpapi"
import { Note } from "@positronic/journal"
import { WorkspaceRoutingQueryFields } from "../middleware/workspace-routing"

const fields = { reason: Schema.String, code: Schema.String, message: Schema.String }
export class JournalInvalid extends Schema.ErrorClass<JournalInvalid>("JournalInvalid")(fields, {
  httpApiStatus: 400,
}) {}
export class JournalForbidden extends Schema.ErrorClass<JournalForbidden>("JournalForbidden")(fields, {
  httpApiStatus: 403,
}) {}
export class JournalMissing extends Schema.ErrorClass<JournalMissing>("JournalMissing")(fields, {
  httpApiStatus: 404,
}) {}
export class JournalConflict extends Schema.ErrorClass<JournalConflict>("JournalConflict")(fields, {
  httpApiStatus: 409,
}) {}
export class JournalTooLarge extends Schema.ErrorClass<JournalTooLarge>("JournalTooLarge")(fields, {
  httpApiStatus: 413,
}) {}
export class JournalInternal extends Schema.ErrorClass<JournalInternal>("JournalInternal")(fields, {
  httpApiStatus: 500,
}) {}
export const JournalErrors = [
  JournalInvalid,
  JournalForbidden,
  JournalMissing,
  JournalConflict,
  JournalTooLarge,
  JournalInternal,
] as const
export const LegacyJournal = Schema.Struct({
  header: Schema.Struct({
    schemaVersion: Schema.Literal(1),
    projectKey: Schema.String,
    journalPointer: Schema.String,
    projectPath: Schema.String,
    displayName: Schema.String,
    createdAt: Schema.Number,
    lastEntryAt: Schema.Number,
  }),
  entries: Schema.Array(
    Schema.Struct({ timestamp: Schema.Number, author: Schema.String, body: Schema.String, preview: Schema.String }),
  ),
}).annotate({ identifier: "PositronicJournalList" })
export function asJournalError(error: Note.Error) {
  const value = {
    reason: error.reason,
    code: error.code,
    message:
      error.reason === "not-found"
        ? "Journal resource unavailable"
        : error.reason === "io" || error.reason === "corrupt"
          ? "Journal storage unavailable"
          : error.code === "legacy-response-limit"
            ? "Use GET /experimental/positronic/journal/:keyOrName/notes with pagination"
            : error.code === "agent-content-only"
              ? "Request content changes through /journal-add in an authenticated agent session"
              : `Journal request refused: ${error.code}`,
  }
  if (error.reason === "invalid-input") return new JournalInvalid(value)
  if (error.reason === "forbidden") return new JournalForbidden(value)
  if (error.reason === "not-found") return new JournalMissing(value)
  if (error.reason === "payload-too-large") return new JournalTooLarge(value)
  if (error.reason === "io" || error.reason === "corrupt") return new JournalInternal(value)
  return new JournalConflict(value)
}
const root = "/experimental/positronic/journal/:keyOrName"
const target = Schema.Struct({ keyOrName: Note.TargetName })
const note = Schema.Struct({ keyOrName: Note.TargetName, noteId: Note.ID })
const review = Schema.Struct({ keyOrName: Note.TargetName, noteId: Note.ID, reviewId: Schema.String.check(Schema.isPattern(/^review-[a-f0-9]{64}$/)) })
export const JournalQuery = Schema.Struct({
  ...WorkspaceRoutingQueryFields,
  limit: Schema.optional(
    Schema.NumberFromString.check(Schema.isInt(), Schema.isBetween({ minimum: 1, maximum: Note.LIMITS.page })),
  ),
  cursor: Schema.optional(Note.RequestID),
  text: Schema.optional(Note.Text),
  lifecycle: Schema.optional(Note.Lifecycle),
  protected: Schema.optional(Schema.Literals(["true", "false"])),
  archive: Schema.optional(Schema.Literals(["true", "false"])),
  reviewStatus: Schema.optional(Schema.Literals(["pending", "acknowledged", "resolved"])),
}).annotate({ parseOptions: { onExcessProperty: "error" } })

export const journalEndpoints = [
  HttpApiEndpoint.get("journalNoteSearch", `${root}/notes/search`, {
    params: target,
    query: JournalQuery,
    success: Note.Page,
    error: JournalErrors,
  }).annotateMerge(
    OpenApi.annotations({
      identifier: "experimental.positronic.project.journal.note.search",
      summary: "Search authorized journal notes",
    }),
  ),
  HttpApiEndpoint.get("journalNoteList", `${root}/notes`, {
    params: target,
    query: JournalQuery,
    success: Note.Page,
    error: JournalErrors,
  }).annotateMerge(
    OpenApi.annotations({
      identifier: "experimental.positronic.project.journal.note.list",
      summary: "Page authorized journal summaries",
    }),
  ),
  HttpApiEndpoint.get("journalNoteRead", `${root}/notes/:noteId`, {
    params: note,
    success: Note.Detail,
    error: JournalErrors,
  }).annotateMerge(
    OpenApi.annotations({
      identifier: "experimental.positronic.project.journal.note.read",
      summary: "Read an exact authorized journal document",
    }),
  ),
  HttpApiEndpoint.get("journalNoteHistory", `${root}/notes/:noteId/history`, {
    params: note,
    query: Schema.Struct({ ...WorkspaceRoutingQueryFields, ...Note.HistoryQuery.fields }).annotate({
      parseOptions: { onExcessProperty: "error" },
    }),
    success: Note.History,
    error: JournalErrors,
  }).annotateMerge(
    OpenApi.annotations({
      identifier: "experimental.positronic.project.journal.note.history",
      summary: "Read authorized journal audit with bounded pagination",
    }),
  ),
  HttpApiEndpoint.post("journalNoteProtection", `${root}/notes/:noteId/protection`, {
    params: note,
    payload: Note.SetProtected,
    success: Note.Mutation,
    error: JournalErrors,
  }).annotateMerge(OpenApi.annotations({ identifier: "experimental.positronic.project.journal.note.setProtected", summary: "Change note protection with operator confirmation and CAS" })),
  HttpApiEndpoint.post("journalNoteLifecycle", `${root}/notes/:noteId/lifecycle`, {
    params: note,
    payload: Note.SetLifecycle,
    success: Note.Mutation,
    error: JournalErrors,
  }).annotateMerge(OpenApi.annotations({ identifier: "experimental.positronic.project.journal.note.setLifecycle", summary: "Change note lifecycle with CAS" })),
  HttpApiEndpoint.post("journalNoteReviewFlag", `${root}/notes/:noteId/reviews`, {
    params: note,
    payload: Note.FlagReview,
    success: Note.Mutation,
    error: JournalErrors,
  }).annotateMerge(OpenApi.annotations({ identifier: "experimental.positronic.project.journal.note.flagForReview", summary: "Record a deduplicated review flag" })),
  HttpApiEndpoint.post("journalNoteReviewResolve", `${root}/notes/:noteId/reviews/:reviewId/resolve`, {
    params: review,
    payload: Note.ResolveReview,
    success: Note.Mutation,
    error: JournalErrors,
  }).annotateMerge(OpenApi.annotations({ identifier: "experimental.positronic.project.journal.note.resolveReview", summary: "Resolve or reopen a review flag" })),
  HttpApiEndpoint.post("journalNoteReinforce", `${root}/notes/:noteId/reinforcement`, {
    params: note,
    payload: Note.Reinforce,
    success: Note.Mutation,
    error: JournalErrors,
  }).annotateMerge(OpenApi.annotations({ identifier: "experimental.positronic.project.journal.note.reinforce", summary: "Record evidence based reinforcement" })),
  HttpApiEndpoint.post("journalNoteRestore", `${root}/notes/:noteId/restore`, {
    params: note,
    payload: Note.Restore,
    success: Note.Mutation,
    error: JournalErrors,
  }).annotateMerge(OpenApi.annotations({ identifier: "experimental.positronic.project.journal.note.restore", summary: "Restore an archived note with CAS and collision checks" })),
  HttpApiEndpoint.post("journalNoteAppend", `${root}/notes`, {
    params: target,
    payload: Note.Append,
    success: Note.Mutation,
    error: JournalErrors,
  }).annotateMerge(
    OpenApi.annotations({
      identifier: "experimental.positronic.project.journal.note.append",
      summary: "Append journal content through an authenticated agent session",
    }),
  ),
  HttpApiEndpoint.patch("journalNoteUpdate", `${root}/notes/:noteId`, {
    params: note,
    payload: Note.Update,
    success: Note.Mutation,
    error: JournalErrors,
  }).annotateMerge(
    OpenApi.annotations({
      identifier: "experimental.positronic.project.journal.note.update",
      summary: "Update journal content through an authenticated agent session with CAS",
    }),
  ),
  HttpApiEndpoint.post("journalNoteArchive", `${root}/notes/:noteId/archive`, {
    params: note,
    payload: Note.Archive,
    success: Note.Mutation,
    error: JournalErrors,
  }).annotateMerge(
    OpenApi.annotations({
      identifier: "experimental.positronic.project.journal.note.delete",
      summary: "Archive an authorized journal note with CAS",
    }),
  ),
  HttpApiEndpoint.get("journalNoteIndex", `${root}/index`, {
    params: target,
    query: JournalQuery,
    success: Note.Index,
    error: JournalErrors,
  }).annotateMerge(
    OpenApi.annotations({
      identifier: "experimental.positronic.project.journal.note.index",
      summary: "Read a bounded authorized journal index",
    }),
  ),
  HttpApiEndpoint.get("journalStorageStats", `${root}/storage`, {
    params: target,
    success: Note.StorageStats,
    error: JournalErrors,
  }).annotateMerge(OpenApi.annotations({ identifier: "experimental.positronic.project.journal.note.storageStats", summary: "Read authorized journal storage and index coverage" })),
  HttpApiEndpoint.get("journalAgingCandidates", `${root}/aging-candidates`, {
    params: target,
    success: Note.AgingCandidates,
    error: JournalErrors,
  }).annotateMerge(OpenApi.annotations({ identifier: "experimental.positronic.project.journal.note.agingCandidates", summary: "List diagnostic aging candidates without deleting notes" })),
  HttpApiEndpoint.post("journalRepoMaintenance", `${root}/maintenance`, {
    params: target,
    payload: Note.RepoMaintenanceRequest,
    success: Note.RepoMaintenanceResult,
    error: JournalErrors,
  }).annotateMerge(OpenApi.annotations({ identifier: "experimental.positronic.project.journal.note.repoMaintenance", summary: "Inspect or rebuild the derived index; physical purge remains disabled" })),
  HttpApiEndpoint.post("journalCompact", `${root}/compactions`, {
    params: target,
    payload: Note.CompactRequest,
    success: Note.CompactResult,
    error: JournalErrors,
  }).annotateMerge(OpenApi.annotations({ identifier: "experimental.positronic.project.journal.note.compact", summary: "Run an agent-authorized, reversible Journal compaction" })),
  HttpApiEndpoint.post("journalRequest", `${root}/requests`, {
    params: target,
    payload: Schema.Struct({}).annotate({ parseOptions: { onExcessProperty: "error" } }),
    success: Note.Handle,
    error: JournalErrors,
  }).annotateMerge(
    OpenApi.annotations({
      identifier: "experimental.positronic.project.journal.request",
      summary: "Reserve a signed expiring request handle for this principal and target",
    }),
  ),
  HttpApiEndpoint.get("journalOperationByRequest", `${root}/operations`, {
    params: target,
    query: Schema.Struct({ ...WorkspaceRoutingQueryFields, requestId: Note.RequestID }).annotate({
      parseOptions: { onExcessProperty: "error" },
    }),
    success: Note.Mutation,
    error: JournalErrors,
  }).annotateMerge(
    OpenApi.annotations({
      identifier: "experimental.positronic.project.journal.operation.byRequest",
      summary: "Resolve the current principal's journal request",
    }),
  ),
  HttpApiEndpoint.get("journalOperation", `${root}/operations/:operationId`, {
    params: Schema.Struct({ keyOrName: Note.TargetName, operationId: Note.ID }),
    success: Note.Mutation,
    error: JournalErrors,
  }).annotateMerge(
    OpenApi.annotations({
      identifier: "experimental.positronic.project.journal.operation.get",
      summary: "Inspect the current principal's journal operation",
    }),
  ),
] as const
