import { Database } from "bun:sqlite"
import { Note } from "./note"

export function replace(
  path: string,
  bundleId: string,
  notes: readonly { summary: Note.Summary; body: string }[],
): void {
  const db = new Database(path, { create: true })
  using close = { [Symbol.dispose]: () => db.close() }
  db.exec("PRAGMA busy_timeout = 5000")
  db.exec(
    "CREATE TABLE IF NOT EXISTS journal_notes_v1 (bundle_id TEXT NOT NULL, note_id TEXT NOT NULL, revision TEXT NOT NULL, summary TEXT NOT NULL, content TEXT NOT NULL, PRIMARY KEY (bundle_id, note_id))",
  )
  db.transaction(() => {
    db.query("DELETE FROM journal_notes_v1 WHERE bundle_id = ?").run(bundleId)
    const insert = db.query("INSERT INTO journal_notes_v1 VALUES (?, ?, ?, ?, ?)")
    for (const note of notes)
      insert.run(bundleId, note.summary.noteId, note.summary.documentRevision, JSON.stringify(note.summary), note.body)
  })()
}

export function read(path: string, bundleId: string): { noteId: string; revision: string; content: string }[] {
  const db = new Database(path, { readonly: true })
  using close = { [Symbol.dispose]: () => db.close() }
  return db
    .query<
      { noteId: string; revision: string; content: string },
      [string]
    >("SELECT note_id AS noteId, revision, content FROM journal_notes_v1 WHERE bundle_id = ?")
    .all(bundleId)
}

export * as NoteIndex from "./note-index"
