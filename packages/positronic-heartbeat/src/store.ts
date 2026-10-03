import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { isAbsolute, join, resolve } from "node:path"
import { Database } from "bun:sqlite"
import { Effect, Schema } from "effect"
import * as Paths from "./paths"
import { Definition, HeartbeatError, Run, VERSION } from "./schema"
import type { SetInput, RunStatus, WithNextRun } from "./schema"

type IndexRow = {
  session_id: string
  heartbeat_id: string
  directory: string
  definition_hash: string
  revision: number
  enabled: number
  every_ms: number
  next_run_at: number | null
  last_run_at: number | null
  created_at: number
  updated_at: number
}
type RunRow = {
  id: string
  heartbeat_id: string
  session_id: string
  revision: number
  scheduled_for: number
  reserved_at: number
  entered_at: number | null
  finished_at: number | null
  status: RunStatus
  detail: string | null
}

function message(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

function hash(definition: Definition): string {
  return new Bun.CryptoHasher("sha256").update(JSON.stringify(definition)).digest("hex")
}

function parse(content: string, path: string): Definition {
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(content)
  if (!match) throw new HeartbeatError({ reason: "corrupt-definition", path, message: "invalid frontmatter" })
  const values: Record<string, unknown> = {}
  for (const line of match[1]!.split("\n")) {
    const separator = line.indexOf(": ")
    if (separator < 1) throw new HeartbeatError({ reason: "corrupt-definition", path, message: "invalid frontmatter line" })
    const key = line.slice(0, separator)
    if (key in values) throw new HeartbeatError({ reason: "corrupt-definition", path, message: `duplicate key ${key}` })
    try { values[key] = JSON.parse(line.slice(separator + 2)) }
    catch (cause) { throw new HeartbeatError({ reason: "corrupt-definition", path, message: message(cause) }) }
  }
  try {
    const definition = Schema.decodeUnknownSync(Definition)({
      schemaVersion: values.schema_version,
      id: values.id,
      sessionID: values.session_id,
      directory: values.directory,
      everyMs: values.every_ms,
      enabled: values.enabled,
      revision: values.revision,
      createdAt: values.created_at,
      updatedAt: values.updated_at,
      prompt: match[2]!.trim(),
    })
    if (!isAbsolute(definition.directory) || resolve(definition.directory) !== definition.directory ||
        Paths.definition("/tmp", definition.sessionID).split("/").at(-1) !== path.split("/").at(-1)) {
      throw new Error("invalid directory or session ID")
    }
    return definition
  } catch (cause) {
    throw new HeartbeatError({ reason: "corrupt-definition", path, message: message(cause) })
  }
}

function format(definition: Definition): string {
  const fields = [
    ["schema_version", VERSION], ["id", definition.id], ["session_id", definition.sessionID],
    ["directory", definition.directory], ["every_ms", definition.everyMs], ["enabled", definition.enabled],
    ["revision", definition.revision], ["created_at", definition.createdAt], ["updated_at", definition.updatedAt],
  ] as const
  return `---\n${fields.map(([key, value]) => `${key}: ${JSON.stringify(value)}`).join("\n")}\n---\n${definition.prompt}\n`
}

function runFromRow(row: RunRow): Run {
  return {
    id: row.id, heartbeatID: row.heartbeat_id, sessionID: row.session_id, revision: row.revision,
    scheduledFor: row.scheduled_for, reservedAt: row.reserved_at, enteredAt: row.entered_at,
    finishedAt: row.finished_at, status: row.status, detail: row.detail,
  }
}

export class HeartbeatStore {
  private readonly home: string
  private readonly now: () => number
  private readonly corrupt = new Map<string, HeartbeatError>()

  constructor(input: { home: string; now?: () => number }) {
    this.home = Paths.assertHome(input.home)
    this.now = input.now ?? Date.now
  }

  private file(sessionID: string): string {
    try { return Paths.definition(this.home, sessionID) }
    catch (cause) { throw new HeartbeatError({ reason: "invalid-input", message: message(cause) }) }
  }

  private db(): Database {
    mkdirSync(Paths.root(this.home), { recursive: true, mode: 0o700 })
    chmodSync(Paths.root(this.home), 0o700)
    const db = new Database(Paths.database(this.home), { create: true })
    chmodSync(Paths.database(this.home), 0o600)
    db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000")
    db.exec(`CREATE TABLE IF NOT EXISTS heartbeat_sessions (
      session_id TEXT PRIMARY KEY, heartbeat_id TEXT NOT NULL UNIQUE, directory TEXT NOT NULL,
      definition_hash TEXT NOT NULL, revision INTEGER NOT NULL, enabled INTEGER NOT NULL,
      every_ms INTEGER NOT NULL, next_run_at INTEGER, last_run_at INTEGER,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    ); CREATE INDEX IF NOT EXISTS idx_heartbeat_sessions_due ON heartbeat_sessions(enabled, next_run_at);
    CREATE TABLE IF NOT EXISTS heartbeat_runs (
      id TEXT PRIMARY KEY, heartbeat_id TEXT NOT NULL, session_id TEXT NOT NULL,
      revision INTEGER NOT NULL, scheduled_for INTEGER NOT NULL, reserved_at INTEGER NOT NULL,
      entered_at INTEGER, finished_at INTEGER, status TEXT NOT NULL, detail TEXT
    ); CREATE INDEX IF NOT EXISTS idx_heartbeat_runs_session ON heartbeat_runs(session_id, reserved_at DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_heartbeat_runs_inflight ON heartbeat_runs(session_id)
      WHERE status IN ('reserved', 'running');`)
    return db
  }

  private withDb<A>(body: (db: Database) => A): A {
    const db = this.db()
    try { return body(db) } finally { db.close() }
  }

  private wrap<A>(body: () => A): Effect.Effect<A, HeartbeatError> {
    return Effect.try({ try: body, catch: (cause) => cause instanceof HeartbeatError ? cause : new HeartbeatError({ reason: "io", message: message(cause) }) })
  }

  private read(sessionID: string): Definition | undefined {
    const path = this.file(sessionID)
    if (!existsSync(path)) return undefined
    return parse(readFileSync(path, "utf8"), path)
  }

  private write(definition: Definition): void {
    const path = this.file(definition.sessionID)
    mkdirSync(Paths.sessions(this.home), { recursive: true, mode: 0o700 })
    chmodSync(Paths.sessions(this.home), 0o700)
    const temp = join(Paths.sessions(this.home), `.${definition.sessionID}.${crypto.randomUUID()}.tmp`)
    writeFileSync(temp, format(definition), { mode: 0o600 })
    renameSync(temp, path)
    chmodSync(path, 0o600)
  }

  private indexed(db: Database, sessionID: string): IndexRow | null {
    return db.query<IndexRow, [string]>("SELECT * FROM heartbeat_sessions WHERE session_id = ?").get(sessionID)
  }

  private materialize(db: Database, definition: Definition, now: number): WithNextRun {
    const existing = this.indexed(db, definition.sessionID)
    const fingerprint = hash(definition)
    const next = !definition.enabled ? null : existing?.definition_hash === fingerprint
      ? existing.next_run_at : now + definition.everyMs
    db.prepare(`INSERT INTO heartbeat_sessions VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(session_id) DO UPDATE SET heartbeat_id=excluded.heartbeat_id,
      directory=excluded.directory, definition_hash=excluded.definition_hash,
      revision=excluded.revision, enabled=excluded.enabled, every_ms=excluded.every_ms,
      next_run_at=excluded.next_run_at, last_run_at=excluded.last_run_at,
      updated_at=excluded.updated_at`).run(
      definition.sessionID, definition.id, definition.directory, fingerprint, definition.revision,
      definition.enabled ? 1 : 0, definition.everyMs, next, existing?.last_run_at ?? null,
      definition.createdAt, definition.updatedAt,
    )
    return { heartbeat: definition, nextRunAt: next, lastRunAt: existing?.last_run_at ?? null }
  }

  set(input: SetInput): Effect.Effect<WithNextRun, HeartbeatError> {
    return this.wrap(() => {
      this.file(input.sessionID)
      const prompt = input.prompt.trim()
      if (!isAbsolute(input.directory) || resolve(input.directory) !== input.directory ||
        !Number.isSafeInteger(input.everyMs) || input.everyMs < 60_000 || !prompt || prompt.length > 8_000) {
        throw new HeartbeatError({ reason: "invalid-input", message: "invalid directory, interval or prompt" })
      }
      const current = this.read(input.sessionID)
      const now = this.now()
      const definition: Definition = {
        schemaVersion: VERSION, id: current?.id ?? crypto.randomUUID(), sessionID: input.sessionID,
        directory: input.directory, everyMs: input.everyMs, prompt, enabled: true,
        revision: (current?.revision ?? 0) + 1, createdAt: current?.createdAt ?? now, updatedAt: now,
      }
      this.write(definition)
      return this.withDb((db) => this.materialize(db, definition, now))
    })
  }

  get(sessionID: string): Effect.Effect<WithNextRun | undefined, HeartbeatError> {
    return this.wrap(() => {
      this.file(sessionID)
      const definition = this.read(sessionID)
      if (definition) this.corrupt.delete(sessionID)
      else if (this.corrupt.has(sessionID)) throw this.corrupt.get(sessionID)!
      if (!definition) return undefined
      return this.withDb((db) => this.materialize(db, definition, this.now()))
    })
  }

  private enabled(sessionID: string, enabled: boolean): Effect.Effect<WithNextRun, HeartbeatError> {
    return this.wrap(() => {
      const current = this.read(sessionID)
      if (!current) throw new HeartbeatError({ reason: "missing", message: `heartbeat ${sessionID} does not exist` })
      const now = this.now()
      const definition = { ...current, enabled, revision: current.revision + 1, updatedAt: now }
      this.write(definition)
      return this.withDb((db) => this.materialize(db, definition, now))
    })
  }

  pause(sessionID: string): Effect.Effect<WithNextRun, HeartbeatError> { return this.enabled(sessionID, false) }
  resume(sessionID: string): Effect.Effect<WithNextRun, HeartbeatError> { return this.enabled(sessionID, true) }

  clear(sessionID: string): Effect.Effect<boolean, HeartbeatError> {
    return this.wrap(() => {
      const path = this.file(sessionID)
      const exists = existsSync(path)
      if (exists) rmSync(path)
      this.withDb((db) => db.prepare("DELETE FROM heartbeat_sessions WHERE session_id = ?").run(sessionID))
      this.corrupt.delete(sessionID)
      return exists
    })
  }

  history(input: { sessionID: string; limit?: number }): Effect.Effect<readonly Run[], HeartbeatError> {
    return this.wrap(() => {
      this.file(input.sessionID)
      const limit = input.limit ?? 50
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new HeartbeatError({ reason: "invalid-input", message: "limit must be 1..100" })
      return this.withDb((db) => db.query<RunRow, [string, number]>(
        "SELECT * FROM heartbeat_runs WHERE session_id = ? ORDER BY reserved_at DESC, rowid DESC LIMIT ?",
      ).all(input.sessionID, limit).map(runFromRow))
    })
  }

  due(now = this.now()): Effect.Effect<readonly Definition[], HeartbeatError> {
    return this.wrap(() => this.withDb((db) => db.query<{ session_id: string }, [number]>(
      "SELECT session_id FROM heartbeat_sessions WHERE enabled = 1 AND next_run_at <= ? AND next_run_at IS NOT NULL ORDER BY next_run_at LIMIT 100",
    ).all(now).flatMap(({ session_id }) => {
      try {
        const value = this.read(session_id)
        if (!value) {
          db.prepare("DELETE FROM heartbeat_sessions WHERE session_id=?").run(session_id)
          return []
        }
        return [value]
      }
      catch (cause) {
        if (!this.corrupt.has(session_id)) console.error("heartbeat corrupt definition", session_id, message(cause))
        this.corrupt.set(session_id, cause instanceof HeartbeatError ? cause : new HeartbeatError({ reason: "corrupt-definition", message: message(cause) }))
        return []
      }
    })))
  }

  claimDue(sessionID: string, now = this.now()): Effect.Effect<Run | undefined, HeartbeatError> {
    return this.wrap(() => this.withDb((db) => db.transaction(() => {
      const row = this.indexed(db, sessionID)
      if (!row?.enabled || row.next_run_at === null || row.next_run_at > now) return undefined
      const inflight = db.query<{ id: string }, [string]>(
        "SELECT id FROM heartbeat_runs WHERE session_id = ? AND status IN ('reserved', 'running')",
      ).get(sessionID)
      if (inflight) return undefined
      const next = now + row.every_ms
      const updated = db.prepare(`UPDATE heartbeat_sessions SET next_run_at = ?
        WHERE session_id = ? AND revision = ? AND enabled = 1 AND next_run_at = ?`).run(
        next, sessionID, row.revision, row.next_run_at,
      )
      if (updated.changes !== 1) return undefined
      const run: Run = {
        id: crypto.randomUUID(), heartbeatID: row.heartbeat_id, sessionID, revision: row.revision,
        scheduledFor: row.next_run_at, reservedAt: now, enteredAt: null, finishedAt: null,
        status: "reserved", detail: null,
      }
      db.prepare("INSERT INTO heartbeat_runs VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(
        run.id, run.heartbeatID, run.sessionID, run.revision, run.scheduledFor,
        run.reservedAt, null, null, run.status, null,
      )
      return run
    }).immediate()))
  }

  private run(db: Database, runID: string): RunRow {
    const row = db.query<RunRow, [string]>("SELECT * FROM heartbeat_runs WHERE id = ?").get(runID)
    if (!row) throw new HeartbeatError({ reason: "missing", message: `run ${runID} does not exist` })
    return row
  }

  markEntered(runID: string): Effect.Effect<boolean, HeartbeatError> {
    return this.wrap(() => this.withDb((db) => db.transaction(() => {
      const run = this.run(db, runID)
      if (run.status !== "reserved") return false
      const current = this.indexed(db, run.session_id)
      if (!current?.enabled || current.revision !== run.revision) {
        db.prepare("UPDATE heartbeat_runs SET status='skipped', detail='stale-definition', finished_at=? WHERE id=?").run(this.now(), runID)
        return false
      }
      const now = this.now()
      db.prepare("UPDATE heartbeat_runs SET status='running', entered_at=? WHERE id=?").run(now, runID)
      db.prepare("UPDATE heartbeat_sessions SET last_run_at=? WHERE session_id=?").run(now, run.session_id)
      return true
    }).immediate()))
  }

  refundClaim(runID: string): Effect.Effect<void, HeartbeatError> {
    return this.wrap(() => this.withDb((db) => db.transaction(() => {
      const run = this.run(db, runID)
      if (run.status !== "reserved") return
      const current = this.indexed(db, run.session_id)
      if (current?.enabled && current.revision === run.revision &&
          current.next_run_at === run.reserved_at + current.every_ms) {
        db.prepare("UPDATE heartbeat_sessions SET next_run_at=? WHERE session_id=?").run(run.scheduled_for, run.session_id)
      }
      db.prepare("UPDATE heartbeat_runs SET status='skipped', detail='busy', finished_at=? WHERE id=?").run(this.now(), runID)
    }).immediate()))
  }

  skipAndPauseDue(sessionID: string, now: number, detail: string, expectedRevision?: number): Effect.Effect<void, HeartbeatError> {
    return this.wrap(() => {
      const current = this.read(sessionID)
      if (!current?.enabled) return
      const row = this.withDb((db) => this.indexed(db, sessionID))
      if (!row?.enabled || row.next_run_at === null || row.next_run_at > now ||
          row.revision !== current.revision ||
          (expectedRevision !== undefined && row.revision !== expectedRevision)) return
      const definition = { ...current, enabled: false, revision: current.revision + 1, updatedAt: now }
      this.write(definition)
      this.withDb((db) => db.transaction(() => {
        this.materialize(db, definition, now)
        db.prepare("INSERT INTO heartbeat_runs VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(
          crypto.randomUUID(), current.id, sessionID, current.revision, row.next_run_at,
          now, null, now, "skipped", detail,
        )
      }).immediate())
    })
  }

  completeRun(runID: string, status: "succeeded" | "failed" | "skipped", detail?: string): Effect.Effect<Run, HeartbeatError> {
    return this.wrap(() => this.withDb((db) => db.transaction(() => {
      const run = this.run(db, runID)
      if (run.status !== "running") throw new HeartbeatError({ reason: "invalid-input", message: "run is not running" })
      const now = this.now()
      db.prepare("UPDATE heartbeat_runs SET status=?, detail=?, finished_at=? WHERE id=?").run(status, detail ?? null, now, runID)
      this.prune(db, run.session_id, now)
      return runFromRow(this.run(db, runID))
    }).immediate()))
  }

  private prune(db: Database, sessionID: string, now: number): void {
    db.prepare(`DELETE FROM heartbeat_runs WHERE session_id=? AND status NOT IN ('reserved','running') AND finished_at < ?`).run(
      sessionID, now - 30 * 24 * 60 * 60 * 1000,
    )
    db.prepare(`DELETE FROM heartbeat_runs WHERE id IN (
      SELECT id FROM heartbeat_runs WHERE session_id=? AND status NOT IN ('reserved','running')
      ORDER BY reserved_at DESC LIMIT -1 OFFSET 50000
    )`).run(sessionID)
  }

  recover(now = this.now()): Effect.Effect<void, HeartbeatError> {
    return this.wrap(() => {
      mkdirSync(Paths.sessions(this.home), { recursive: true, mode: 0o700 })
      const files = readdirSync(Paths.sessions(this.home)).filter((name) => name.endsWith(".md"))
      const valid = new Set<string>()
      this.withDb((db) => db.transaction(() => {
        for (const name of files) {
          const sessionID = name.slice(0, -3)
          try {
            const definition = this.read(sessionID)
            if (!definition) continue
            const row = this.indexed(db, sessionID)
            if (row && row.definition_hash !== hash(definition)) console.warn("heartbeat definition drift", sessionID)
            this.materialize(db, definition, now)
            valid.add(sessionID)
            this.corrupt.delete(sessionID)
          } catch (cause) {
            const error = cause instanceof HeartbeatError ? cause : new HeartbeatError({ reason: "corrupt-definition", path: name, message: message(cause) })
            this.corrupt.set(sessionID, error)
            console.error("heartbeat corrupt definition", name, error.message)
          }
        }
        for (const row of db.query<{ session_id: string }, []>("SELECT session_id FROM heartbeat_sessions").all()) {
          if (!valid.has(row.session_id)) db.prepare("DELETE FROM heartbeat_sessions WHERE session_id=?").run(row.session_id)
        }
        // First pass: rewind any in-flight run that reserved a window so we
        // do not lose its scheduled slot. The materialize call above already
        // overwrote `next_run_at`, so we use the run row's `scheduled_for` as
        // the canonical reset value when the session is still enabled at the
        // same revision.
        for (const run of db.query<RunRow, []>("SELECT * FROM heartbeat_runs WHERE status IN ('reserved','running')").all()) {
          if (run.status === "reserved") {
            const current = this.indexed(db, run.session_id)
            if (current?.enabled && current.revision === run.revision) {
              db.prepare("UPDATE heartbeat_sessions SET next_run_at=? WHERE session_id=?").run(run.scheduled_for, run.session_id)
            }
          }
          db.prepare("UPDATE heartbeat_runs SET status=?, detail='interrupted', finished_at=? WHERE id=?").run(
            run.status === "reserved" ? "skipped" : "failed", now, run.id,
          )
          this.prune(db, run.session_id, now)
        }
      }).immediate())
    })
  }
}
