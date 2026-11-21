import { and, asc, desc, eq, gt, gte, lte, ne, or, sql } from "drizzle-orm"
import { Effect, Schema } from "effect"
import { Database } from "../database/database"
import { MessageDecodeError } from "./error"
import { SessionMessage } from "./message"
import { SessionSchema } from "./schema"
import { SessionContextEpochTable, SessionMessageTable } from "./sql"

type DatabaseService = Database.Interface["db"]

const decode = Schema.decodeUnknownEffect(SessionMessage.Message)

/** Number of messages read per page. */
export const PageSize = 50

export interface Entry {
  readonly seq: number
  readonly message: SessionMessage.Message
}

/**
 * A consistent view over the projected messages of one Session.
 *
 * The reader fixes the epoch baseline, the compaction boundary and the upper
 * sequence when it opens, so every page read through it observes the same
 * window even when the Session keeps growing while the turn runs.
 */
export interface Reader {
  readonly sessionID: SessionSchema.ID
  readonly baselineSeq: number
  readonly compaction: { readonly seq: number } | undefined
  readonly upperSeq: number
}

export const latestCompaction = Effect.fnUntraced(function* (db: DatabaseService, sessionID: SessionSchema.ID) {
  return yield* db
    .select({ seq: SessionMessageTable.seq })
    .from(SessionMessageTable)
    .where(and(eq(SessionMessageTable.session_id, sessionID), eq(SessionMessageTable.type, "compaction")))
    .orderBy(desc(SessionMessageTable.seq))
    .limit(1)
    .get()
    .pipe(Effect.orDie)
})

/**
 * The rows visible to the runner: everything from the compaction boundary on,
 * plus the System updates the epoch still requires even when they sit before
 * that boundary.
 */
const visible = (
  sessionID: SessionSchema.ID,
  compaction: { readonly seq: number } | undefined,
  baselineSeq: number | undefined,
) =>
  and(
    eq(SessionMessageTable.session_id, sessionID),
    compaction
      ? or(
          gte(SessionMessageTable.seq, compaction.seq),
          baselineSeq === undefined
            ? undefined
            : and(eq(SessionMessageTable.type, "system"), gt(SessionMessageTable.seq, baselineSeq)),
        )
      : undefined,
    baselineSeq === undefined
      ? undefined
      : or(ne(SessionMessageTable.type, "system"), gt(SessionMessageTable.seq, baselineSeq)),
  )

const messageRows = Effect.fnUntraced(function* (
  db: DatabaseService,
  sessionID: SessionSchema.ID,
  compaction: { readonly seq: number } | undefined,
  baselineSeq?: number,
) {
  const rows = yield* db
    .select()
    .from(SessionMessageTable)
    .where(visible(sessionID, compaction, baselineSeq))
    .orderBy(asc(SessionMessageTable.seq))
    .all()
    .pipe(Effect.orDie)
  return rows
})

const decodeMessageRow = (row: typeof SessionMessageTable.$inferSelect) =>
  decode({ ...row.data, id: row.id, type: row.type }).pipe(
    Effect.mapError(
      () =>
        new MessageDecodeError({
          sessionID: SessionSchema.ID.make(row.session_id),
          messageID: SessionMessage.ID.make(row.id),
        }),
    ),
  )

export const load = Effect.fn("SessionHistory.load")(function* (db: DatabaseService, sessionID: SessionSchema.ID) {
  const [epoch, compaction] = yield* Effect.all(
    [
      db
        .select({ baselineSeq: SessionContextEpochTable.baseline_seq })
        .from(SessionContextEpochTable)
        .where(eq(SessionContextEpochTable.session_id, sessionID))
        .get()
        .pipe(Effect.orDie),
      latestCompaction(db, sessionID),
    ],
    { concurrency: "unbounded" },
  )
  return yield* Effect.forEach(yield* messageRows(db, sessionID, compaction, epoch?.baselineSeq), decodeMessageRow)
})

export const loadForRunner = Effect.fn("SessionHistory.loadForRunner")(function* (
  db: DatabaseService,
  sessionID: SessionSchema.ID,
  baselineSeq: number,
) {
  return (yield* entriesForRunner(db, sessionID, baselineSeq)).map((entry) => entry.message)
})

export const entriesForRunner = Effect.fn("SessionHistory.entriesForRunner")(function* (
  db: DatabaseService,
  sessionID: SessionSchema.ID,
  baselineSeq: number,
) {
  const reader = yield* openReader(db, sessionID, baselineSeq)
  const entries: Entry[] = []
  yield* forEachEntryPage(db, reader, PageSize, (page) =>
    Effect.sync(() => {
      entries.push(...page)
    }),
  )
  return entries
})

/**
 * Open a reader over the projected messages of one Session.
 *
 * The compaction boundary and the upper sequence are captured here, so the
 * pages read afterwards describe the same window as the single read they
 * replace, and messages written while the turn runs stay out of the context.
 */
export const openReader = Effect.fnUntraced(function* (
  db: DatabaseService,
  sessionID: SessionSchema.ID,
  baselineSeq: number,
) {
  const [compaction, upper] = yield* Effect.all(
    [
      latestCompaction(db, sessionID),
      db
        .select({ seq: sql<number | null>`max(${SessionMessageTable.seq})` })
        .from(SessionMessageTable)
        .where(eq(SessionMessageTable.session_id, sessionID))
        .get()
        .pipe(Effect.orDie),
    ],
    { concurrency: "unbounded" },
  )
  return {
    sessionID,
    baselineSeq,
    compaction,
    upperSeq: upper?.seq ?? 0,
  } satisfies Reader
})

/**
 * Read one page of the reader window, ordered by the session sequence.
 *
 * The page continues after `afterSeq` and never reaches beyond the upper
 * sequence captured when the reader opened.
 */
export const entryPage = Effect.fnUntraced(function* (
  db: DatabaseService,
  reader: Reader,
  afterSeq: number,
  limit: number,
) {
  return yield* db
    .select()
    .from(SessionMessageTable)
    .where(
      and(
        visible(reader.sessionID, reader.compaction, reader.baselineSeq),
        gt(SessionMessageTable.seq, afterSeq),
        lte(SessionMessageTable.seq, reader.upperSeq),
      ),
    )
    .orderBy(asc(SessionMessageTable.seq))
    .limit(limit)
    .all()
    .pipe(Effect.orDie)
})

/**
 * Walk the reader window page by page.
 *
 * Only one page of raw rows and one page of decoded messages are alive at a
 * time: the caller receives the decoded page and the rows behind it are
 * released before the next page is read.
 */
export const forEachEntryPage = Effect.fnUntraced(function* (
  db: DatabaseService,
  reader: Reader,
  limit: number,
  onPage: (entries: readonly Entry[]) => Effect.Effect<void>,
) {
  let afterSeq = -1
  for (;;) {
    const rows = yield* entryPage(db, reader, afterSeq, limit)
    const last = rows.at(-1)
    if (last === undefined) return
    const entries = yield* Effect.forEach(rows, (row) =>
      decodeMessageRow(row).pipe(Effect.map((message) => ({ seq: row.seq, message }))),
    )
    yield* onPage(entries)
    afterSeq = last.seq
  }
})

export * as SessionHistory from "./history"
