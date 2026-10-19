import { Database } from "bun:sqlite"
import { createHash } from "node:crypto"
import { chmodSync, existsSync, lstatSync, mkdirSync } from "node:fs"
import { mkdir, statfs } from "node:fs/promises"
import { dirname, join } from "node:path"
import { Note } from "./note"
import { Effect } from "effect"
import { FileLock } from "@positronic/platform/file-lock"
import { JournalDisk } from "./disk"
import type { SourceDescription } from "./source"

export type Status = "pending" | "sent" | "dead"
export interface Entry {
  readonly id: string
  readonly source: SourceDescription
  readonly authorizationRevision: string
  readonly status: Status
  readonly attempts: number
  readonly lastError?: string
  readonly createdAt: number
  readonly sentAt?: number
  readonly nextRetryAt: number
  readonly memoryEvidenceID?: string
  readonly published: boolean
}
export interface Input {
  readonly source: SourceDescription
  readonly authorizationRevision: string
  readonly createdAt?: number
}
export interface Retraction {
  readonly source: SourceDescription
  readonly authorizationRevision: string
  readonly reason: string
}
export interface Limits {
  readonly rows: number
  readonly payloadBytes: number
}
export const DEFAULT_LIMITS: Limits = { rows: 4096, payloadBytes: 64 * 1024 * 1024 }

const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex")
const unavailable = () => Note.fail("io", "journal-outbox-unavailable")

/** Durable local projection intent. The caller must re-read and re-authorize the source before replay. */
export class Outbox {
  readonly path: string
  constructor(path: string, readonly limits: Limits = DEFAULT_LIMITS) {
    this.path = path
  }

  private open() {
    const parentInfo = lstatSync(dirname(this.path))
    if (parentInfo.isSymbolicLink() || !parentInfo.isDirectory()) throw unavailable()
    const existing = (() => {
      try {
        return lstatSync(this.path)
      } catch (cause) {
        if ((cause as NodeJS.ErrnoException).code === "ENOENT") return undefined
        throw cause
      }
    })()
    if (existing?.isSymbolicLink() || (existing && !existing.isFile())) throw Note.fail("conflict", "unsafe-outbox-path")
    const db = new Database(this.path, { create: true })
    chmodSync(this.path, 0o600)
    db.exec("PRAGMA busy_timeout = 5000")
    db.exec("PRAGMA journal_mode = WAL")
    db.exec("PRAGMA synchronous = FULL")
    for (const suffix of ["-wal", "-shm"]) {
      try {
        chmodSync(`${this.path}${suffix}`, 0o600)
      } catch (cause) {
        if ((cause as NodeJS.ErrnoException).code !== "ENOENT") throw cause
      }
    }
    db.exec(`
      CREATE TABLE IF NOT EXISTS journal_outbox (
        id TEXT PRIMARY KEY,
        source_id TEXT NOT NULL,
        source_revision TEXT NOT NULL,
        authorization_revision TEXT NOT NULL,
        payload_digest TEXT NOT NULL,
        payload TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('pending', 'sent', 'dead')),
        attempts INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        created_at INTEGER NOT NULL,
        sent_at INTEGER,
        next_retry_at INTEGER NOT NULL DEFAULT 0,
        lease_until INTEGER NOT NULL DEFAULT 0,
        published INTEGER NOT NULL DEFAULT 0,
        memory_evidence_id TEXT,
        UNIQUE(source_id, source_revision, authorization_revision)
      );
      CREATE INDEX IF NOT EXISTS journal_outbox_due ON journal_outbox(status, next_retry_at, created_at, id);
      CREATE INDEX IF NOT EXISTS journal_outbox_source ON journal_outbox(source_id, created_at);
      CREATE TABLE IF NOT EXISTS journal_source_state (
        source_id TEXT PRIMARY KEY,
        state TEXT NOT NULL CHECK(state IN ('active', 'suppressed')),
        reason TEXT,
        suppressed_revision TEXT,
        changed_at INTEGER NOT NULL,
        retracted_at INTEGER
      );
    `)
    const columns = db.query<{ name: string }, []>("PRAGMA table_info(journal_outbox)").all()
    if (!columns.some((column) => column.name === "published"))
      db.exec("ALTER TABLE journal_outbox ADD COLUMN published INTEGER NOT NULL DEFAULT 0")
    const sourceColumns = db.query<{ name: string }, []>("PRAGMA table_info(journal_source_state)").all()
    if (!sourceColumns.some((column) => column.name === "suppressed_revision"))
      db.exec("ALTER TABLE journal_source_state ADD COLUMN suppressed_revision TEXT")
    if (!sourceColumns.some((column) => column.name === "retracted_at"))
      db.exec("ALTER TABLE journal_source_state ADD COLUMN retracted_at INTEGER")
    return db
  }

  async enqueue(input: Input): Promise<Entry> {
    const root = dirname(this.path)
    await JournalDisk.assertPath(root)
    // The production outbox shares the Journal admission lock. Standalone fixtures
    // also get a private lock; recovery/status updates use their SQLite transaction.
    return Effect.runPromise(FileLock.withLock(root, ".write-lock", Effect.tryPromise({
      try: async () => {
        const payloadBytes = Buffer.byteLength(JSON.stringify(input.source))
        const home = dirname(root)
        const categories = await JournalDisk.inventory([
          { path: join(home, "journals"), category: "journal", enforcement: "journal" },
          { path: root, category: "state", enforcement: "journal" },
          { path: join(home, "journal-backups"), category: "backups", enforcement: "journal" },
        ])
        const total = categories.reduce((n, item) => n + item.apparentBytes, 0)
        const disk = await statfs(root)
        // WAL frames, transaction copies, B-tree/index pages and crash recovery.
        // Existing entries are still consultable at hard capacity.
        const existing = this.existingEntry(input)
        if (existing) return existing.status === "dead" ? this.enqueueLocked(input) : existing
        JournalDisk.admit({ local: 0, total, reserved: await JournalDisk.reserved(home), growth: payloadBytes * 8 + 256 * 1024, available: disk.bavail * disk.bsize })
        return this.enqueueLocked(input)
      },
      catch: (cause) => cause instanceof Note.Error ? cause : unavailable(),
    }).pipe(Effect.uninterruptible)).pipe(Effect.mapError((cause) => cause instanceof Note.Error ? cause : unavailable())))
  }

  private existingEntry(input: Input): Entry | undefined {
    if (!existsSync(this.path)) return undefined
    const db = this.open()
    const id = digest(["journal-outbox-v1", input.source.sourceId, input.source.sourceRevision, input.authorizationRevision])
    const result = Effect.runSync(Effect.try({ try: () => this.readOne(db, id), catch: () => unavailable() }).pipe(Effect.ensuring(Effect.sync(() => db.close())), Effect.orDie))
    return result
  }

  private async enqueueLocked(input: Input): Promise<Entry> {
    if (!input.authorizationRevision.trim()) throw Note.fail("invalid-input", "outbox-authorization-revision")
    const payload = JSON.stringify(input.source)
    if (Buffer.byteLength(payload) > this.limits.payloadBytes) throw Note.fail("journal-full", "outbox-payload-limit")
    await mkdir(dirname(this.path), { recursive: true, mode: 0o700 }).catch(() => unavailable())
    const db = this.open()
    try {
      let result!: Entry
      db.transaction(() => {
        const usage = db.query<{ rows: number; bytes: number }, []>(
          "SELECT COUNT(*) AS rows, COALESCE(SUM(length(payload)), 0) AS bytes FROM journal_outbox WHERE status != 'sent'",
        ).get()!
        const id = digest(["journal-outbox-v1", input.source.sourceId, input.source.sourceRevision, input.authorizationRevision])
        const existing = this.readOne(db, id)
        if (existing) {
          const sourceState = db.query<{ state: string }, [string]>(
            "SELECT state FROM journal_source_state WHERE source_id = ?",
          ).get(input.source.sourceId)
          if (existing.status === "dead" && sourceState?.state !== "suppressed") {
            db.query(
              "UPDATE journal_outbox SET status = 'pending', attempts = 0, last_error = NULL, sent_at = NULL, next_retry_at = ?, lease_until = 0, published = 0, memory_evidence_id = NULL WHERE id = ?",
            ).run(input.createdAt ?? Date.now(), id)
            result = this.readOne(db, id)!
          } else result = existing
          return
        }
        if (usage.rows >= this.limits.rows || usage.bytes + Buffer.byteLength(payload) > this.limits.payloadBytes)
          throw Note.fail("journal-full", "outbox-capacity")
        const createdAt = input.createdAt ?? Date.now()
        db.query(
          "INSERT INTO journal_outbox (id, source_id, source_revision, authorization_revision, payload_digest, payload, status, created_at, next_retry_at) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, 0)",
        ).run(id, input.source.sourceId, input.source.sourceRevision, input.authorizationRevision, digest(input.source), payload, createdAt)
        result = this.readOne(db, id)!
      }).immediate()
      return result
    } catch (cause) {
      if (cause instanceof Note.Error) throw cause
      throw unavailable()
    } finally {
      db.close()
    }
  }

  claimDue(input: { readonly now?: number; readonly leaseMs?: number; readonly limit?: number; readonly id?: string } = {}): Entry[] {
    if (!existsSync(this.path)) return []
    const now = input.now ?? Date.now()
    const leaseUntil = now + (input.leaseMs ?? 30_000)
    const limit = Math.max(1, Math.min(100, Math.trunc(input.limit ?? 20)))
    const db = this.open()
    try {
      let entries: Entry[] = []
      db.transaction(() => {
        const due = db.query<{ id: string }, [number, number, string | null, string | null, number]>(
          "SELECT id FROM journal_outbox WHERE (status = 'pending' OR (status = 'sent' AND published = 0)) AND next_retry_at <= ? AND lease_until <= ? AND (? IS NULL OR id = ?) ORDER BY created_at, id LIMIT ?",
        ).all(now, now, input.id ?? null, input.id ?? null, limit)
        const update = db.query("UPDATE journal_outbox SET attempts = attempts + 1, lease_until = ? WHERE id = ? AND (status = 'pending' OR (status = 'sent' AND published = 0))")
        for (const row of due) update.run(leaseUntil, row.id)
        entries = due.map((row) => this.readOne(db, row.id)!).filter(Boolean)
      }).immediate()
      return entries
    } catch (cause) {
      if (cause instanceof Note.Error) throw cause
      throw unavailable()
    } finally {
      db.close()
    }
  }

  markSent(id: string, memoryEvidenceID: string, sentAt = Date.now()): Entry {
    return this.change(id, (db) => {
      const existing = this.readOne(db, id)
      if (!existing) throw Note.fail("not-found", "outbox-entry-missing")
      if (existing.status === "sent") {
        if (existing.memoryEvidenceID !== memoryEvidenceID) throw Note.fail("conflict", "outbox-evidence-diverged")
        return existing
      }
      db.query("UPDATE journal_outbox SET status = 'sent', sent_at = ?, lease_until = 0, last_error = NULL, memory_evidence_id = ? WHERE id = ?")
        .run(sentAt, memoryEvidenceID, id)
      return this.readOne(db, id)!
    })
  }

  markPublished(id: string): Entry {
    return this.change(id, (db) => {
      const entry = this.readOne(db, id)
      if (!entry) throw Note.fail("not-found", "outbox-entry-missing")
      if (entry.status !== "sent") throw Note.fail("conflict", "outbox-not-sent")
      db.query("UPDATE journal_outbox SET published = 1 WHERE id = ?").run(id)
      return this.readOne(db, id)!
    })
  }

  retry(id: string, error: string, nextRetryAt: number): Entry {
    return this.change(id, (db) => {
      db.query("UPDATE journal_outbox SET last_error = ?, next_retry_at = ?, lease_until = 0 WHERE id = ? AND (status = 'pending' OR (status = 'sent' AND published = 0))")
        .run(error.slice(0, 256), nextRetryAt, id)
      const entry = this.readOne(db, id)
      if (!entry) throw Note.fail("not-found", "outbox-entry-missing")
      return entry
    })
  }

  markDead(id: string, error: string): Entry {
    return this.change(id, (db) => {
      db.query("UPDATE journal_outbox SET status = 'dead', last_error = ?, lease_until = 0 WHERE id = ? AND (status = 'pending' OR (status = 'sent' AND published = 0))")
        .run(error.slice(0, 256), id)
      const entry = this.readOne(db, id)
      if (!entry) throw Note.fail("not-found", "outbox-entry-missing")
      return entry
    })
  }

  cancelSource(sourceId: string, reason: string): number {
    const db = this.open()
    try {
      return db.query("UPDATE journal_outbox SET status = 'dead', last_error = ?, lease_until = 0 WHERE source_id = ? AND (status = 'pending' OR (status = 'sent' AND published = 0))")
        .run(reason.slice(0, 256), sourceId).changes
    } catch {
      throw unavailable()
    } finally {
      db.close()
    }
  }

  suppressSource(sourceId: string, reason: string, changedAt = Date.now()): void {
    mkdirSync(dirname(this.path), { recursive: true, mode: 0o700 })
    const db = this.open()
    try {
      db.transaction(() => {
        const latest = db.query<{ sourceRevision: string }, [string]>(
          "SELECT source_revision AS sourceRevision FROM journal_outbox WHERE source_id = ? ORDER BY rowid DESC LIMIT 1",
        ).get(sourceId)
        db.query("INSERT INTO journal_source_state (source_id, state, reason, suppressed_revision, changed_at, retracted_at) VALUES (?, 'suppressed', ?, ?, ?, NULL) ON CONFLICT(source_id) DO UPDATE SET state = 'suppressed', reason = excluded.reason, suppressed_revision = excluded.suppressed_revision, changed_at = excluded.changed_at, retracted_at = NULL")
          .run(sourceId, reason.slice(0, 256), latest?.sourceRevision ?? null, changedAt)
        db.query("UPDATE journal_outbox SET status = 'dead', last_error = ?, lease_until = 0 WHERE source_id = ? AND (status = 'pending' OR (status = 'sent' AND published = 0))")
          .run(reason.slice(0, 256), sourceId)
      }).immediate()
    } catch {
      throw unavailable()
    } finally {
      db.close()
    }
  }

  restoreSource(sourceId: string, sourceRevision: string, changedAt = Date.now(), mode: "restore" | "rollback" = "restore"): void {
    mkdirSync(dirname(this.path), { recursive: true, mode: 0o700 })
    const db = this.open()
    try {
      db.transaction(() => {
        const state = db.query<{ suppressedRevision: string | null }, [string]>(
          "SELECT suppressed_revision AS suppressedRevision FROM journal_source_state WHERE source_id = ? AND state = 'suppressed'",
        ).get(sourceId)
        if (!state) return
        const queued = db.query("SELECT 1 FROM journal_outbox WHERE source_id=? AND source_revision=?").get(sourceId, sourceRevision)
        if (mode === "restore" && (!queued || state.suppressedRevision === sourceRevision))
          throw Note.fail("conflict", "outbox-restore-revision-required")
        if (mode === "rollback" && state.suppressedRevision !== null && state.suppressedRevision !== sourceRevision)
          throw Note.fail("conflict", "outbox-restore-revision-required")
        db.query("UPDATE journal_source_state SET state = 'active', reason = NULL, suppressed_revision = NULL, changed_at = ?, retracted_at = NULL WHERE source_id = ?")
          .run(changedAt, sourceId)
      }).immediate()
    } catch (cause) {
      if (cause instanceof Note.Error) throw cause
      throw unavailable()
    } finally {
      db.close()
    }
  }

  publishedSources(): ReadonlySet<string> {
    if (!existsSync(this.path)) return new Set()
    const db = this.open()
    try {
      return new Set(db.query<{ sourceId: string; sourceRevision: string }, []>(
        `SELECT o.source_id AS sourceId, o.source_revision AS sourceRevision
         FROM journal_outbox o
         LEFT JOIN journal_source_state s ON s.source_id = o.source_id
         WHERE o.status = 'sent' AND o.published = 1 AND (s.state IS NULL OR s.state = 'active')
           AND NOT EXISTS (
             SELECT 1 FROM journal_outbox newer
             WHERE newer.source_id = o.source_id
               AND newer.rowid > o.rowid
           )`,
      ).all().map((row) => `${row.sourceId}:${row.sourceRevision}`))
    } catch {
      return new Set()
    } finally {
      db.close()
    }
  }

  status() {
    if (!existsSync(this.path)) return { pending: 0, sent: 0, dead: 0 }
    const db = this.open()
    try {
      const counts = db.query<{ status: Status; count: number }, []>(
        "SELECT status, COUNT(*) AS count FROM journal_outbox GROUP BY status",
      ).all()
      const latest = db.query<{ lastError: string | null; createdAt: number }, []>(
        "SELECT last_error AS lastError, created_at AS createdAt FROM journal_outbox WHERE last_error IS NOT NULL ORDER BY created_at DESC LIMIT 1",
      ).get()
      return {
        pending: counts.find((item) => item.status === "pending")?.count ?? 0,
        sent: counts.find((item) => item.status === "sent")?.count ?? 0,
        dead: counts.find((item) => item.status === "dead")?.count ?? 0,
        ...(latest ? { lastError: latest.lastError, lastErrorAt: latest.createdAt } : {}),
      }
    } catch {
      throw unavailable()
    } finally {
      db.close()
    }
  }

  hasRecoverable(): boolean {
    if (!existsSync(this.path)) return false
    const db = this.open()
    try {
      return !!db.query<{ present: number }, []>(
        "SELECT 1 AS present FROM journal_outbox WHERE status = 'pending' OR (status = 'sent' AND published = 0) LIMIT 1",
      ).get() || !!db.query<{ present: number }, []>(
        "SELECT 1 AS present FROM journal_source_state WHERE state = 'suppressed' AND suppressed_revision IS NOT NULL AND retracted_at IS NULL LIMIT 1",
      ).get()
    } catch {
      throw unavailable()
    } finally {
      db.close()
    }
  }

  pendingRetractions(limit = 100): Retraction[] {
    if (!existsSync(this.path)) return []
    const db = this.open()
    try {
      return db.query<{ payload: string; authorizationRevision: string; reason: string | null }, [number]>(
        `SELECT o.payload AS payload, o.authorization_revision AS authorizationRevision, s.reason AS reason
         FROM journal_source_state s
         JOIN journal_outbox o ON o.source_id = s.source_id AND o.source_revision = s.suppressed_revision
         WHERE s.state = 'suppressed' AND s.suppressed_revision IS NOT NULL AND s.retracted_at IS NULL
           AND o.rowid = (SELECT MAX(latest.rowid) FROM journal_outbox latest WHERE latest.source_id = s.source_id AND latest.source_revision = s.suppressed_revision)
         ORDER BY s.changed_at, s.source_id LIMIT ?`,
      ).all(Math.max(1, Math.min(100, Math.trunc(limit)))).map((row) => ({
        source: JSON.parse(row.payload) as SourceDescription,
        authorizationRevision: row.authorizationRevision,
        reason: row.reason ?? "journal source archived",
      }))
    } catch {
      throw unavailable()
    } finally {
      db.close()
    }
  }

  markSourceRetracted(sourceId: string, sourceRevision: string, changedAt = Date.now()): void {
    const db = this.open()
    try {
      const result = db.query(
        "UPDATE journal_source_state SET retracted_at = ? WHERE source_id = ? AND state = 'suppressed' AND suppressed_revision = ?",
      ).run(changedAt, sourceId, sourceRevision)
      if (result.changes !== 1) throw Note.fail("conflict", "outbox-retraction-state-changed")
    } catch (cause) {
      if (cause instanceof Note.Error) throw cause
      throw unavailable()
    } finally {
      db.close()
    }
  }

  sourceStatus(sourceId: string, sourceRevision: string) {
    return this.sourceProjection(sourceId, sourceRevision).memory
  }

  sourceIsSuppressed(sourceId: string): boolean {
    if (!existsSync(this.path)) return false
    const db = this.open()
    try {
      return !!db.query<{ present: number }, [string]>(
        "SELECT 1 AS present FROM journal_source_state WHERE source_id = ? AND state = 'suppressed' LIMIT 1",
      ).get(sourceId)
    } catch {
      throw unavailable()
    } finally {
      db.close()
    }
  }

  sourceProjection(sourceId: string, sourceRevision: string): Note.MemoryProjection {
    if (!existsSync(this.path))
      return { memory: "unavailable", memoryDiagnostic: { state: "not-enqueued", retryable: false } }
    const db = this.open()
    return Effect.runSync(Effect.try({
      try: () => {
        const suppressed = db.query<{ state: string }, [string]>(
          "SELECT state FROM journal_source_state WHERE source_id = ?",
        ).get(sourceId)
        if (suppressed?.state === "suppressed")
          return { memory: "unavailable", memoryDiagnostic: { state: "ineligible", retryable: false } } as const
        const row = db.query<{
          status: Status; published: number; revision: string; attempts: number; error: string | null; retryAt: number
        }, [string]>(
          "SELECT status, published, source_revision AS revision, attempts, last_error AS error, next_retry_at AS retryAt FROM journal_outbox WHERE source_id = ? ORDER BY rowid DESC LIMIT 1",
        ).get(sourceId)
        if (!row)
          return { memory: "unavailable", memoryDiagnostic: { state: "not-enqueued", retryable: false } } as const
        if (row.revision !== sourceRevision)
          return { memory: "unavailable", memoryDiagnostic: { state: "stale", retryable: false } } as const
        if (row.status === "dead")
          return { memory: "unavailable", memoryDiagnostic: { state: "failed", retryable: false, attempts: row.attempts } } as const
        if (row.status === "sent" && row.published === 1)
          return { memory: "synced", memoryDiagnostic: { state: "synced", retryable: false } } as const
        return {
          memory: "pending",
          memoryDiagnostic: {
            state: row.error ? "retrying" : "queued", retryable: true,
            attempts: row.attempts, nextRetryAt: row.retryAt,
          },
        } as const
      },
      catch: () => unavailable(),
    }).pipe(Effect.ensuring(Effect.sync(() => db.close())), Effect.orDie))
  }

  private change(id: string, work: (db: Database) => Entry): Entry {
    const db = this.open()
    try {
      let result!: Entry
      db.transaction(() => (result = work(db))).immediate()
      return result
    } catch (cause) {
      if (cause instanceof Note.Error) throw cause
      throw unavailable()
    } finally {
      db.close()
    }
  }

  private readOne(db: Database, id: string): Entry | undefined {
    const row = db.query<{
      id: string; payload: string; authorizationRevision: string; status: Status; attempts: number
      lastError: string | null; createdAt: number; sentAt: number | null; nextRetryAt: number
      memoryEvidenceID: string | null; published: number
    }, [string]>(
      "SELECT id, payload, authorization_revision AS authorizationRevision, status, attempts, last_error AS lastError, created_at AS createdAt, sent_at AS sentAt, next_retry_at AS nextRetryAt, memory_evidence_id AS memoryEvidenceID, published FROM journal_outbox WHERE id = ?",
    ).get(id)
    if (!row) return undefined
    return {
      id: row.id,
      source: JSON.parse(row.payload) as SourceDescription,
      authorizationRevision: row.authorizationRevision,
      status: row.status,
      attempts: row.attempts,
      ...(row.lastError ? { lastError: row.lastError } : {}),
      createdAt: row.createdAt,
      ...(row.sentAt === null ? {} : { sentAt: row.sentAt }),
      nextRetryAt: row.nextRetryAt,
      published: row.published === 1,
      ...(row.memoryEvidenceID ? { memoryEvidenceID: row.memoryEvidenceID } : {}),
    }
  }
}

export * as JournalOutbox from "./outbox"
