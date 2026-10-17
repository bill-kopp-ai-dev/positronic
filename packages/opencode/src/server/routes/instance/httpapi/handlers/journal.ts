import { Effect, Schema } from "effect"
import { Note } from "@positronic/journal"
import { JournalAccess } from "@/positronic/journal/access"
import { asJournalError, JournalQuery, LegacyJournal } from "../groups/journal"

type Target = { params: { keyOrName: string } }
type Ref = { params: { keyOrName: string; noteId: string } }
const operator = { invoker: "operator" } as const
const filter = (query: Schema.Schema.Type<typeof JournalQuery>): Note.Filter => ({
  limit: query.limit,
  cursor: query.cursor,
  text: query.text,
  lifecycle: query.lifecycle,
  protected: query.protected === undefined ? undefined : query.protected === "true",
  archive: query.archive === undefined ? undefined : query.archive === "true",
  reviewStatus: query.reviewStatus,
})

/** HTTP compatibility only; no legacy wrapper is added to Journal.Service. */
export const legacyComposite = Effect.fn("JournalHttp.legacyComposite")(function* (
  access: JournalAccess.Interface,
  key: string,
) {
  const entries: { timestamp: number; author: string; body: string; preview: string }[] = []
  let page = yield* access.noteList(key, { limit: Note.LIMITS.page }, operator)
  const bundle = page.bundle
  let bytes = 0
  while (true) {
    for (const summary of page.items) {
      const entry = {
        timestamp: Date.parse(summary.generatedAt),
        author: "agent",
        body: "",
        preview: summary.description || summary.title,
      }
      bytes += Buffer.byteLength(JSON.stringify(entry))
      if (bytes > Note.LIMITS.responseBytes - 2048) return yield* Note.fail("conflict", "legacy-response-limit")
      entries.push(entry)
    }
    if (!page.nextCursor) return { entries, bundle }
    page = yield* access.noteList(key, { limit: Note.LIMITS.page, cursor: page.nextCursor }, operator)
  }
})

export function legacyEnvelope(
  result: { entries: typeof LegacyJournal.Type.entries; bundle: Note.Page["bundle"] },
  metadata: Omit<typeof LegacyJournal.Type.header, "createdAt" | "lastEntryAt">,
): typeof LegacyJournal.Type {
  return {
    header: { ...metadata, createdAt: result.bundle.createdAt, lastEntryAt: result.bundle.lastEntryAt },
    entries: result.entries,
  }
}

export function makeJournalHandlers(access: JournalAccess.Interface) {
  return {
    list: (ctx: Target & { query: Schema.Schema.Type<typeof JournalQuery> }) =>
      access.noteList(ctx.params.keyOrName, filter(ctx.query), operator).pipe(Effect.mapError(asJournalError)),
    search: (ctx: Target & { query: Schema.Schema.Type<typeof JournalQuery> }) =>
      access.noteSearch(ctx.params.keyOrName, filter(ctx.query), operator).pipe(Effect.mapError(asJournalError)),
    read: (ctx: Ref) =>
      access.noteRead(ctx.params.keyOrName, ctx.params.noteId, operator).pipe(Effect.mapError(asJournalError)),
    history: (ctx: Ref & { query: Note.HistoryQuery }) =>
      access
        .noteHistory(ctx.params.keyOrName, ctx.params.noteId, { limit: ctx.query.limit, cursor: ctx.query.cursor }, operator)
        .pipe(Effect.mapError(asJournalError)),
    append: (ctx: Target & { payload: Note.Append }) =>
      access.noteAppend(ctx.params.keyOrName, ctx.payload, operator).pipe(Effect.mapError(asJournalError)),
    update: (ctx: Ref & { payload: Note.Update }) =>
      access
        .noteUpdate(ctx.params.keyOrName, ctx.params.noteId, ctx.payload, operator)
        .pipe(Effect.mapError(asJournalError)),
    archive: (ctx: Ref & { payload: Note.Archive }) =>
      access
        .noteDelete(ctx.params.keyOrName, ctx.params.noteId, ctx.payload, operator)
        .pipe(Effect.mapError(asJournalError)),
    protection: (ctx: Ref & { payload: Note.SetProtected }) =>
      access.setProtected(ctx.params.keyOrName, ctx.params.noteId, ctx.payload, operator).pipe(Effect.mapError(asJournalError)),
    lifecycle: (ctx: Ref & { payload: Note.SetLifecycle }) =>
      access.setLifecycle(ctx.params.keyOrName, ctx.params.noteId, ctx.payload, operator).pipe(Effect.mapError(asJournalError)),
    flagReview: (ctx: Ref & { payload: Note.FlagReview }) =>
      access.flagForReview(ctx.params.keyOrName, ctx.params.noteId, ctx.payload, operator).pipe(Effect.mapError(asJournalError)),
    resolveReview: (ctx: Ref & { params: { reviewId: string }; payload: Note.ResolveReview }) =>
      (ctx.params.reviewId !== ctx.payload.reviewId
        ? Effect.fail(Note.fail("invalid-input", "review-id-mismatch"))
        : access.resolveReview(ctx.params.keyOrName, ctx.params.noteId, ctx.payload, operator)
      ).pipe(Effect.mapError(asJournalError)),
    reinforce: (ctx: Ref & { payload: Note.Reinforce }) =>
      access.reinforce(ctx.params.keyOrName, ctx.params.noteId, ctx.payload, operator).pipe(Effect.mapError(asJournalError)),
    restore: (ctx: Ref & { payload: Note.Restore }) =>
      access.restore(ctx.params.keyOrName, ctx.params.noteId, ctx.payload, operator).pipe(Effect.mapError(asJournalError)),
    index: (ctx: Target & { query: Schema.Schema.Type<typeof JournalQuery> }) =>
      access.noteIndex(ctx.params.keyOrName, filter(ctx.query), operator).pipe(Effect.mapError(asJournalError)),
    storageStats: (ctx: Target) => access.storageStats(ctx.params.keyOrName, operator).pipe(Effect.mapError(asJournalError)),
    agingCandidates: (ctx: Target) => access.agingCandidates(ctx.params.keyOrName, operator).pipe(Effect.mapError(asJournalError)),
    repoMaintenance: (ctx: Target & { payload: Note.RepoMaintenanceRequest }) =>
      access.repoMaintenance(ctx.params.keyOrName, ctx.payload, operator).pipe(Effect.mapError(asJournalError)),
    compact: (ctx: Target & { payload: Note.CompactRequest }) =>
      access.compact(ctx.params.keyOrName, ctx.payload, operator).pipe(Effect.mapError(asJournalError)),
    request: (ctx: Target) => access.request(ctx.params.keyOrName, operator).pipe(Effect.mapError(asJournalError)),
    operation: (ctx: { params: { keyOrName: string; operationId: string } }) =>
      access
        .operation(ctx.params.keyOrName, { operationId: ctx.params.operationId }, operator)
        .pipe(Effect.mapError(asJournalError)),
    byRequest: (ctx: Target & { query: { requestId: string } }) =>
      access.operation(ctx.params.keyOrName, { requestId: ctx.query.requestId }, operator).pipe(Effect.mapError(asJournalError)),
    reconcile: (ctx: Target & { payload: Omit<import("@positronic/journal").Reconciliation.ApplyInput, "journal" | "principal" | "target" | "home"> }) =>
      access.reconcile(ctx.params.keyOrName, ctx.payload, operator).pipe(Effect.mapError(asJournalError)),
  }
}
