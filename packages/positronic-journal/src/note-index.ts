import { Database } from "bun:sqlite"
import { Note } from "./note"

export const SCHEMA_VERSION = 2

export function replace(
  path: string,
  bundleId: string,
  notes: readonly { summary: Note.Summary; body: string; document: string }[],
): void {
  const db = new Database(path, { create: true })
  using close = { [Symbol.dispose]: () => db.close() }
  db.exec("PRAGMA busy_timeout = 5000")
  db.exec(
    "CREATE TABLE IF NOT EXISTS journal_notes_v1 (bundle_id TEXT NOT NULL, note_id TEXT NOT NULL, revision TEXT NOT NULL, summary TEXT NOT NULL, content TEXT NOT NULL, PRIMARY KEY (bundle_id, note_id))",
  )
  db.transaction(() => {
    // Own migration ledger; never use user_version or mutate another feature's tables.
    db.exec("CREATE TABLE IF NOT EXISTS journal_index_schema (version INTEGER NOT NULL)")
    const versions = db.query<{ version: number }, []>("SELECT version FROM journal_index_schema").all()
    if (versions.length > 1 || (versions[0] && versions[0].version !== SCHEMA_VERSION))
      throw Note.fail("corrupt", "index-schema-version")
    const columns = db.query<{ name: string }, []>("PRAGMA table_info(journal_notes_v1)").all()
    for (const name of ["document", "concept_id"])
      if (!columns.some((column) => column.name === name))
        db.exec(`ALTER TABLE journal_notes_v1 ADD COLUMN ${name} TEXT`)
    if (!versions.length) db.query("INSERT INTO journal_index_schema VALUES (?)").run(SCHEMA_VERSION)
    db.query("DELETE FROM journal_notes_v1 WHERE bundle_id = ?").run(bundleId)
    const insert = db.query(
      "INSERT INTO journal_notes_v1 (bundle_id, note_id, revision, summary, content, document, concept_id) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    for (const note of notes)
      insert.run(
        bundleId,
        note.summary.noteId,
        note.summary.documentRevision,
        JSON.stringify(note.summary),
        note.body,
        note.document,
        note.summary.conceptId,
      )
  })()
}

export function read(path: string, bundleId: string) {
  const db = new Database(path, { readonly: true })
  using close = { [Symbol.dispose]: () => db.close() }
  return db
    .query<
      { noteId: string; revision: string; content: string; document: string | null; conceptId: string | null },
      [string]
    >("SELECT note_id AS noteId, revision, content, document, concept_id AS conceptId FROM journal_notes_v1 WHERE bundle_id = ?")
    .all(bundleId)
}

export * as NoteIndex from "./note-index"
