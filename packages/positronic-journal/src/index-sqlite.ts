import { Database } from "bun:sqlite"
import { dirname } from "node:path"
import { mkdirSync } from "node:fs"
import type { JournalEntry } from "./schema"

const MIGRATIONS = [
  {
    index: 200,
    sql: `CREATE TABLE IF NOT EXISTS journal_entries (
      position INTEGER PRIMARY KEY,
      timestamp INTEGER NOT NULL,
      author TEXT NOT NULL,
      body TEXT NOT NULL,
      references_json TEXT
    )`,
  },
  {
    index: 201,
    sql: `CREATE TABLE IF NOT EXISTS journal_metadata (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )`,
  },
] as const

export function openIndex(indexPath: string): Database {
  mkdirSync(dirname(indexPath), { recursive: true, mode: 0o700 })
  const db = new Database(indexPath, { create: true })
  for (const migration of MIGRATIONS) {
    db.exec(migration.sql)
  }
  db.exec("PRAGMA journal_mode = WAL")
  return db
}

export function closeIndex(db: Database): void {
  db.close()
}

export function rebuildIndex(indexPath: string, entries: readonly JournalEntry[], fp: string): void {
  const db = openIndex(indexPath)
  try {
    db.transaction(() => {
      db.exec("DELETE FROM journal_entries")
      const insert = db.prepare(
        "INSERT INTO journal_entries (position, timestamp, author, body, references_json) VALUES (?, ?, ?, ?, ?)",
      )
      entries.forEach((entry, position) => {
        insert.run(position, entry.timestamp, entry.author, entry.body, JSON.stringify(entry.references ?? []))
      })
      const upsertMeta = db.prepare(
        "INSERT INTO journal_metadata (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      )
      upsertMeta.run("fingerprint", fp)
    })()
  } finally {
    db.close()
  }
}

export function readIndexFingerprint(indexPath: string): string | null {
  const db = openIndex(indexPath)
  try {
    const row = db.query<{ value: string }, [string]>("SELECT value FROM journal_metadata WHERE key = ?").get("fingerprint")
    return row?.value ?? null
  } finally {
    db.close()
  }
}

export function readIndexEntries(indexPath: string): readonly JournalEntry[] {
  const db = openIndex(indexPath)
  try {
    type Row = { position: number; timestamp: number; author: string; body: string; references_json: string }
    const rows = db
      .query<Row, []>(
        "SELECT position, timestamp, author, body, references_json FROM journal_entries ORDER BY position ASC",
      )
      .all()
    return rows.map((row) => {
      const references = JSON.parse(row.references_json) as string[]
      const entry: JournalEntry = {
        timestamp: row.timestamp,
        author: row.author,
        body: row.body,
        ...(references.length > 0 ? { references } : {}),
      }
      return entry
    })
  } finally {
    db.close()
  }
}

export * as IndexSqlite from "./index-sqlite"