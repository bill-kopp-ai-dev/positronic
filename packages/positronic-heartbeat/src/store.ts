import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { Database } from "bun:sqlite"
import { Effect, Schema } from "effect"
import { database, definitionGlobal, root, sessions, assertHome } from "./paths"
import { Definition, GLOBAL_ID, HeartbeatError, Run, VERSION } from "./schema"
import type { RunStatus, SetInput, WithNextRun } from "./schema"

type StateRow = {
  id: string
  definition_hash: string
  revision: number
  enabled: number
  every_ms: number
  next_run_at: number | null
  last_run_at: number | null
  execution_session_id: string | null
  created_at: number
  updated_at: number
}
type RunRow = {
  id: string
  heartbeat_id: string
  execution_session_id: string | null
  revision: number
  scheduled_for: number
  reserved_at: number
  entered_at: number | null
  finished_at: number | null
  status: RunStatus
  detail: string | null
}

const message = (cause: unknown) => cause instanceof Error ? cause.message : String(cause)
const hash = (value: Definition) => new Bun.CryptoHasher("sha256").update(JSON.stringify(value)).digest("hex")
const fromRow = (row: RunRow): Run => ({
  id: row.id, heartbeatID: row.heartbeat_id, executionSessionID: row.execution_session_id,
  revision: row.revision, scheduledFor: row.scheduled_for, reservedAt: row.reserved_at,
  enteredAt: row.entered_at, finishedAt: row.finished_at, status: row.status, detail: row.detail,
})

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
    return Schema.decodeUnknownSync(Definition)({
      schemaVersion: values.schema_version, id: values.id, everyMs: values.every_ms,
      enabled: values.enabled, revision: values.revision, createdAt: values.created_at,
      updatedAt: values.updated_at, prompt: match[2]!.trim(),
    })
  } catch (cause) {
    throw new HeartbeatError({ reason: "corrupt-definition", path, message: message(cause) })
  }
}

function format(value: Definition): string {
  const fields = [
    ["schema_version", VERSION], ["id", value.id], ["every_ms", value.everyMs],
    ["enabled", value.enabled], ["revision", value.revision], ["created_at", value.createdAt],
    ["updated_at", value.updatedAt],
  ] as const
  return `---\n${fields.map(([key, item]) => `${key}: ${JSON.stringify(item)}`).join("\n")}\n---\n${value.prompt}\n`
}

export class HeartbeatStore {
  private readonly home: string
  private readonly now: () => number
  private legacyWarned = false

  constructor(input: { home: string; now?: () => number }) {
    this.home = assertHome(input.home)
    this.now = input.now ?? Date.now
  }

  private db(): Database {
    mkdirSync(root(this.home), { recursive: true, mode: 0o700 })
    chmodSync(root(this.home), 0o700)
    const db = new Database(database(this.home), { create: true })
    chmodSync(database(this.home), 0o600)
    db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000")
    db.transaction(() => db.exec(`CREATE TABLE IF NOT EXISTS heartbeat_global_state (
      id TEXT PRIMARY KEY CHECK (id = 'hb_global'), definition_hash TEXT NOT NULL,
      revision INTEGER NOT NULL, enabled INTEGER NOT NULL, every_ms INTEGER NOT NULL,
      next_run_at INTEGER, last_run_at INTEGER, execution_session_id TEXT,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    ); CREATE TABLE IF NOT EXISTS heartbeat_global_runs (
      id TEXT PRIMARY KEY, heartbeat_id TEXT NOT NULL, execution_session_id TEXT,
      revision INTEGER NOT NULL, scheduled_for INTEGER NOT NULL, reserved_at INTEGER NOT NULL,
      entered_at INTEGER, finished_at INTEGER, status TEXT NOT NULL, detail TEXT
    ); CREATE INDEX IF NOT EXISTS idx_heartbeat_global_runs_recent
      ON heartbeat_global_runs(reserved_at DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_heartbeat_global_runs_inflight
      ON heartbeat_global_runs(heartbeat_id) WHERE status IN ('reserved','running');`))()
    return db
  }

  private withDb<A>(body: (db: Database) => A): A {
    const db = this.db()
    try { return body(db) } finally { db.close() }
  }

  private wrap<A>(body: () => A): Effect.Effect<A, HeartbeatError> {
    return Effect.try({ try: body, catch: (cause) => cause instanceof HeartbeatError ? cause :
      new HeartbeatError({ reason: "io", message: message(cause) }) })
  }

  private read(): Definition | undefined {
    const path = definitionGlobal(this.home)
    return existsSync(path) ? parse(readFileSync(path, "utf8"), path) : undefined
  }

  private write(value: Definition): void {
    const dir = root(this.home)
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    chmodSync(dir, 0o700)
    const temp = join(dir, `.${GLOBAL_ID}.${crypto.randomUUID()}.tmp`)
    writeFileSync(temp, format(value), { mode: 0o600 })
    renameSync(temp, definitionGlobal(this.home))
    chmodSync(definitionGlobal(this.home), 0o600)
  }

  private state(db: Database): StateRow | null {
    return db.query<StateRow, [string]>("SELECT * FROM heartbeat_global_state WHERE id=?").get(GLOBAL_ID)
  }

  private materialize(db: Database, value: Definition, now: number): WithNextRun {
    const previous = this.state(db)
    const fingerprint = hash(value)
    const next = !value.enabled ? null : previous?.definition_hash === fingerprint
      ? previous.next_run_at : now + value.everyMs
    db.prepare(`INSERT INTO heartbeat_global_state
      (id, definition_hash, revision, enabled, every_ms, next_run_at, last_run_at,
       execution_session_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET definition_hash=excluded.definition_hash,
      revision=excluded.revision, enabled=excluded.enabled, every_ms=excluded.every_ms,
      next_run_at=excluded.next_run_at, last_run_at=excluded.last_run_at,
      updated_at=excluded.updated_at`).run(
      GLOBAL_ID, fingerprint, value.revision, value.enabled ? 1 : 0, value.everyMs,
      next, previous?.last_run_at ?? null, previous?.execution_session_id ?? null,
      value.createdAt, value.updatedAt,
    )
    return { heartbeat: value, nextRunAt: next, lastRunAt: previous?.last_run_at ?? null }
  }

  set(input: SetInput): Effect.Effect<WithNextRun, HeartbeatError> {
    return this.wrap(() => {
      const prompt = input.prompt.trim()
      if (!Number.isSafeInteger(input.everyMs) || input.everyMs < 60_000 || !prompt || prompt.length > 8_000)
        throw new HeartbeatError({ reason: "invalid-input", message: "invalid interval or prompt" })
      return this.withDb((db) => db.transaction(() => {
        const current = this.read()
        const now = this.now()
        const value: Definition = {
          schemaVersion: VERSION, id: GLOBAL_ID, everyMs: input.everyMs, prompt,
          enabled: true, revision: (current?.revision ?? 0) + 1,
          createdAt: current?.createdAt ?? now, updatedAt: now,
        }
        this.write(value)
        return this.materialize(db, value, now)
      }).immediate())
    })
  }

  get(): Effect.Effect<WithNextRun | undefined, HeartbeatError> {
    return this.wrap(() => this.withDb((db) => db.transaction(() => {
      const value = this.read()
      return value ? this.materialize(db, value, this.now()) : undefined
    }).immediate()))
  }

  private enabled(enabled: boolean): Effect.Effect<WithNextRun, HeartbeatError> {
    return this.wrap(() => this.withDb((db) => db.transaction(() => {
      const current = this.read()
      if (!current) throw new HeartbeatError({ reason: "missing", message: "global heartbeat does not exist" })
      const now = this.now()
      const value = { ...current, enabled, revision: current.revision + 1, updatedAt: now }
      this.write(value)
      return this.materialize(db, value, now)
    }).immediate()))
  }

  pause(): Effect.Effect<WithNextRun, HeartbeatError> { return this.enabled(false) }
  resume(): Effect.Effect<WithNextRun, HeartbeatError> { return this.enabled(true) }

  clear(): Effect.Effect<boolean, HeartbeatError> {
    return this.wrap(() => this.withDb((db) => db.transaction(() => {
      const path = definitionGlobal(this.home)
      const existed = existsSync(path)
      if (existed) rmSync(path)
      db.prepare("DELETE FROM heartbeat_global_state WHERE id=?").run(GLOBAL_ID)
      return existed
    }).immediate()))
  }

  history(input: { limit?: number } = {}): Effect.Effect<readonly Run[], HeartbeatError> {
    return this.wrap(() => {
      const limit = input.limit ?? 50
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)
        throw new HeartbeatError({ reason: "invalid-input", message: "limit must be 1..100" })
      return this.withDb((db) => db.query<RunRow, [number]>(
        "SELECT * FROM heartbeat_global_runs ORDER BY reserved_at DESC, rowid DESC LIMIT ?",
      ).all(limit).map(fromRow))
    })
  }

  executionSession(): Effect.Effect<string | undefined, HeartbeatError> {
    return this.wrap(() => this.withDb((db) => this.state(db)?.execution_session_id ?? undefined))
  }

  setExecutionSession(sessionID: string): Effect.Effect<void, HeartbeatError> {
    return this.wrap(() => this.withDb((db) => {
      db.prepare("UPDATE heartbeat_global_state SET execution_session_id=? WHERE id=?").run(sessionID, GLOBAL_ID)
    }))
  }

  due(now = this.now()): Effect.Effect<readonly Definition[], HeartbeatError> {
    return this.wrap(() => this.withDb((db) => db.transaction(() => {
      const value = this.read()
      if (!value) {
        db.prepare("DELETE FROM heartbeat_global_state WHERE id=?").run(GLOBAL_ID)
        return []
      }
      const row = this.state(db)
      if (!row || row.definition_hash !== hash(value)) this.materialize(db, value, now)
      const current = this.state(db)
      return current?.enabled && current.next_run_at !== null && current.next_run_at <= now ? [value] : []
    }).immediate()))
  }

  claimDue(now = this.now()): Effect.Effect<Run | undefined, HeartbeatError> {
    return this.wrap(() => this.withDb((db) => db.transaction(() => {
      const row = this.state(db)
      const value = this.read()
      if (!value || !row || hash(value) !== row.definition_hash || !row.enabled ||
          row.next_run_at === null || row.next_run_at > now) return undefined
      if (db.query<{ id: string }, [string]>(
        "SELECT id FROM heartbeat_global_runs WHERE heartbeat_id=? AND status IN ('reserved','running')",
      ).get(GLOBAL_ID)) return undefined
      const updated = db.prepare(`UPDATE heartbeat_global_state SET next_run_at=?
        WHERE id=? AND revision=? AND enabled=1 AND next_run_at=?`).run(
        now + row.every_ms, GLOBAL_ID, row.revision, row.next_run_at,
      )
      if (updated.changes !== 1) return undefined
      const run: Run = {
        id: crypto.randomUUID(), heartbeatID: GLOBAL_ID, executionSessionID: row.execution_session_id,
        revision: row.revision, scheduledFor: row.next_run_at, reservedAt: now,
        enteredAt: null, finishedAt: null, status: "reserved", detail: null,
      }
      db.prepare(`INSERT INTO heartbeat_global_runs
        (id, heartbeat_id, execution_session_id, revision, scheduled_for, reserved_at,
         entered_at, finished_at, status, detail) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
        run.id, GLOBAL_ID, run.executionSessionID, run.revision, run.scheduledFor,
        now, null, null, run.status, null,
      )
      return run
    }).immediate()))
  }

  private run(db: Database, id: string): RunRow {
    const row = db.query<RunRow, [string]>("SELECT * FROM heartbeat_global_runs WHERE id=?").get(id)
    if (!row) throw new HeartbeatError({ reason: "missing", message: `run ${id} does not exist` })
    return row
  }

  markEntered(id: string): Effect.Effect<boolean, HeartbeatError> {
    return this.wrap(() => this.withDb((db) => db.transaction(() => {
      const run = this.run(db, id)
      if (run.status !== "reserved") return false
      const current = this.state(db)
      if (!current?.enabled || current.revision !== run.revision ||
          current.execution_session_id !== run.execution_session_id) {
        db.prepare("UPDATE heartbeat_global_runs SET status='skipped', detail='stale-definition', finished_at=? WHERE id=?")
          .run(this.now(), id)
        return false
      }
      const now = this.now()
      db.prepare("UPDATE heartbeat_global_runs SET status='running', entered_at=? WHERE id=?").run(now, id)
      db.prepare("UPDATE heartbeat_global_state SET last_run_at=? WHERE id=?").run(now, GLOBAL_ID)
      return true
    }).immediate()))
  }

  refundClaim(id: string): Effect.Effect<void, HeartbeatError> {
    return this.wrap(() => this.withDb((db) => db.transaction(() => {
      const run = this.run(db, id)
      if (run.status !== "reserved") return
      const current = this.state(db)
      if (current?.enabled && current.revision === run.revision &&
          current.next_run_at === run.reserved_at + current.every_ms)
        db.prepare("UPDATE heartbeat_global_state SET next_run_at=? WHERE id=?").run(run.scheduled_for, GLOBAL_ID)
      db.prepare("UPDATE heartbeat_global_runs SET status='skipped', detail='busy', finished_at=? WHERE id=?")
        .run(this.now(), id)
    }).immediate()))
  }

  skipAndPauseDue(now: number, detail: string, expectedRevision?: number): Effect.Effect<void, HeartbeatError> {
    return this.wrap(() => this.withDb((db) => db.transaction(() => {
      const value = this.read()
      const row = this.state(db)
      if (!value?.enabled || !row?.enabled || row.next_run_at === null || row.next_run_at > now ||
          row.revision !== value.revision ||
          (expectedRevision !== undefined && row.revision !== expectedRevision)) return
      const next = { ...value, enabled: false, revision: value.revision + 1, updatedAt: now }
      this.write(next)
      this.materialize(db, next, now)
      db.prepare(`INSERT INTO heartbeat_global_runs
        (id, heartbeat_id, execution_session_id, revision, scheduled_for, reserved_at,
         entered_at, finished_at, status, detail) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
        crypto.randomUUID(), GLOBAL_ID, row.execution_session_id, value.revision,
        row.next_run_at, now, null, now, "skipped", detail,
      )
    }).immediate()))
  }

  completeRun(id: string, status: "succeeded" | "failed" | "skipped", detail?: string): Effect.Effect<Run, HeartbeatError> {
    return this.wrap(() => this.withDb((db) => db.transaction(() => {
      const run = this.run(db, id)
      if (run.status !== "running") throw new HeartbeatError({ reason: "invalid-input", message: "run is not running" })
      const now = this.now()
      db.prepare("UPDATE heartbeat_global_runs SET status=?, detail=?, finished_at=? WHERE id=?")
        .run(status, detail ?? null, now, id)
      this.prune(db, now)
      return fromRow(this.run(db, id))
    }).immediate()))
  }

  private prune(db: Database, now: number): void {
    db.prepare("DELETE FROM heartbeat_global_runs WHERE status NOT IN ('reserved','running') AND finished_at < ?")
      .run(now - 30 * 24 * 60 * 60 * 1000)
    db.prepare(`DELETE FROM heartbeat_global_runs WHERE id IN (
      SELECT id FROM heartbeat_global_runs WHERE status NOT IN ('reserved','running')
      ORDER BY reserved_at DESC LIMIT -1 OFFSET 50000
    )`).run()
  }

  recover(now = this.now()): Effect.Effect<void, HeartbeatError> {
    return this.wrap(() => {
      if (!this.legacyWarned && existsSync(sessions(this.home)) &&
          readdirSync(sessions(this.home)).some((name) => name.endsWith(".md"))) {
        console.warn(`Legacy session heartbeats found in ${sessions(this.home)}; configure the global heartbeat explicitly.`)
        this.legacyWarned = true
      }
      this.withDb((db) => db.transaction(() => {
        if (!this.legacyWarned && db.query<{ name: string }, []>(
          "SELECT name FROM sqlite_master WHERE type='table' AND name='heartbeat_sessions'",
        ).get() && db.query<{ found: number }, []>(
          "SELECT 1 AS found FROM heartbeat_sessions LIMIT 1",
        ).get()) {
          console.warn(`Legacy session heartbeat rows found in ${database(this.home)}; configure the global heartbeat explicitly.`)
          this.legacyWarned = true
        }
        try {
          const value = this.read()
          if (value) this.materialize(db, value, now)
          else db.prepare("DELETE FROM heartbeat_global_state WHERE id=?").run(GLOBAL_ID)
        } catch (cause) {
          if (!(cause instanceof HeartbeatError) || cause.reason !== "corrupt-definition") throw cause
          console.error("global heartbeat corrupt definition", definitionGlobal(this.home), cause.message)
        }
        for (const run of db.query<RunRow, []>(
          "SELECT * FROM heartbeat_global_runs WHERE status IN ('reserved','running')",
        ).all()) {
          if (run.status === "reserved") {
            const current = this.state(db)
            if (current?.enabled && current.revision === run.revision)
              db.prepare("UPDATE heartbeat_global_state SET next_run_at=? WHERE id=?")
                .run(run.scheduled_for, GLOBAL_ID)
          }
          db.prepare("UPDATE heartbeat_global_runs SET status=?, detail='interrupted', finished_at=? WHERE id=?")
            .run(run.status === "reserved" ? "skipped" : "failed", now, run.id)
          this.prune(db, now)
        }
      }).immediate())
    })
  }
}
