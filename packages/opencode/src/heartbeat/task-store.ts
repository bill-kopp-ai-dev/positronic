import { Database } from "bun:sqlite"
import { chmod, lstat, mkdir } from "node:fs/promises"
import { hostname } from "node:os"
import { join } from "node:path"
import { Effect, Schema } from "effect"
import { MemoryDurability } from "@positronic/memory-graphify/durability"

export class TaskError extends Schema.TaggedErrorClass<TaskError>()("HeartbeatTaskError", {
  reason: Schema.Literals(["invalid-input", "busy", "conflict", "forbidden", "io"]),
  message: Schema.String,
}) {}
const fail = (reason: TaskError["reason"], message: string) => new TaskError({ reason, message })
export const LIMITS = { sources: 2048, bytes: 64 * 1024 * 1024, payload: 16 * 1024 * 1024 } as const
export interface Task {
  id: string
  revision: number
  enabled: number
  config: string
  activated_at: number
  activation_sequence: number
  next_due_at: number
  token: string | null
  pid: number | null
  host: string | null
}
export interface Source {
  id: string
  sequence: number
  operation_id: string
  attempt: number
  state: "reserved" | "published" | "acknowledged"
  payload: string | null
  published_at: string | null
  next_check_at: number
  dispatch_order: number
}
export interface Job {
  task_id: string
  source_id: string
  source_key: string
  destination: string
  principal_id: string
  state: "pending" | "claimed" | "committed" | "skipped" | "suspended"
  request_id: string | null
  draft: string | null
  note_id: string | null
  reason: string | null
  suspension_reason: string | null
  token: string | null
  pid: number | null
  host: string | null
}
export interface Publication {
  id: string
  operationID: string
  attempt: number
  payload: string
}
export interface Diagnostic {
  completionID: string
  sourceSessionID: string
  destination: string
  reason: string | null
  suspensionReason: string | null
}
function alive(pid: number | null, host: string | null) {
  if (!pid) return false
  if (host !== hostname()) return true
  return Effect.runSync(
    Effect.try({
      try: () => {
        process.kill(pid, 0)
        return true
      },
      catch: (cause) => !(cause && typeof cause === "object" && "code" in cause && cause.code === "ESRCH"),
    }).pipe(Effect.catch((value) => Effect.succeed(value))),
  )
}

/** Generic durable task inbox/claims. Checkpoints never substitute for outstanding destination jobs. */
export class TaskStore {
  readonly root: string
  readonly path: string
  constructor(
    readonly home: string,
    readonly now: () => number = Date.now,
  ) {
    this.root = join(home, "heartbeats")
    this.path = join(this.root, "tasks.sqlite")
  }
  private existing<A, E>(absent: A, body: Effect.Effect<A, E>) {
    return Effect.tryPromise({
      try: () => lstat(this.path).then(() => true).catch((cause: NodeJS.ErrnoException) => {
        if (cause.code === "ENOENT") return false
        throw cause
      }),
      catch: () => fail("io", "task storage unavailable"),
    }).pipe(Effect.flatMap((exists) => (exists ? body : Effect.succeed(absent))))
  }
  private run<A>(body: (db: Database) => A) {
    return Effect.tryPromise({
      try: async () => {
        await MemoryDurability.assertPath(this.home, this.path, this.root)
        await mkdir(this.root, { recursive: true, mode: 0o700 })
      },
      catch: () => fail("io", "task storage unavailable"),
    }).pipe(
      Effect.andThen(
        Effect.acquireUseRelease(
          Effect.try({
            try: () => {
              return new Database(this.path, { create: true })
            },
            catch: () => fail("io", "task database unavailable"),
          }),
          (db) =>
            Effect.tryPromise({
              try: () => chmod(this.path, 0o600),
              catch: () => fail("io", "task database ownership unavailable"),
            }).pipe(
              Effect.andThen(
                Effect.try({
                  try: () => {
                    db.exec(`PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;
            CREATE TABLE IF NOT EXISTS heartbeat_tasks (
              id TEXT PRIMARY KEY, revision INTEGER NOT NULL, enabled INTEGER NOT NULL,
              config TEXT NOT NULL, activated_at INTEGER NOT NULL, activation_sequence INTEGER NOT NULL,
              next_due_at INTEGER NOT NULL, token TEXT, pid INTEGER, host TEXT);
            CREATE TABLE IF NOT EXISTS heartbeat_task_sources (
              slot INTEGER PRIMARY KEY AUTOINCREMENT, sequence INTEGER NOT NULL DEFAULT 0, task_id TEXT NOT NULL, id TEXT NOT NULL,
              operation_id TEXT NOT NULL, attempt INTEGER NOT NULL, state TEXT NOT NULL,
              payload TEXT, bytes INTEGER NOT NULL, published_at TEXT, next_check_at INTEGER NOT NULL DEFAULT 0,
              dispatch_order INTEGER NOT NULL DEFAULT 0,
              UNIQUE(task_id,id));
            CREATE TABLE IF NOT EXISTS heartbeat_task_jobs (
              task_id TEXT NOT NULL, source_id TEXT NOT NULL, source_key TEXT NOT NULL,
              destination TEXT NOT NULL, principal_id TEXT NOT NULL, state TEXT NOT NULL,
              request_id TEXT, draft TEXT, note_id TEXT, reason TEXT, suspension_reason TEXT, token TEXT, pid INTEGER, host TEXT,
              PRIMARY KEY(task_id,source_id,destination));
            CREATE TABLE IF NOT EXISTS heartbeat_task_checkpoints (
              task_id TEXT NOT NULL, source_key TEXT NOT NULL, destination TEXT NOT NULL,
              sequence INTEGER NOT NULL, source_id TEXT NOT NULL, state TEXT NOT NULL, note_id TEXT,
              PRIMARY KEY(task_id,source_key,destination));
            CREATE TABLE IF NOT EXISTS heartbeat_task_reports (
              task_id TEXT NOT NULL, destination TEXT NOT NULL, revision INTEGER NOT NULL,
              due_at INTEGER NOT NULL, finished_at INTEGER NOT NULL, report TEXT NOT NULL,
              PRIMARY KEY(task_id,destination));
            CREATE INDEX IF NOT EXISTS heartbeat_task_sources_pending
              ON heartbeat_task_sources(task_id,state,next_check_at,sequence);`)
                    db.exec("CREATE TABLE IF NOT EXISTS heartbeat_task_schema (version INTEGER PRIMARY KEY)")
                    const versions = db
                      .query<{ version: number }, []>("SELECT version FROM heartbeat_task_schema")
                      .all()
                    if (versions.length && (versions.length !== 1 || versions[0]!.version !== 1))
                      throw fail("io", "incompatible task schema")
                    if (!versions.length) db.exec("INSERT INTO heartbeat_task_schema VALUES (1)")
                    return db.transaction(() => body(db)).immediate()
                  },
                  catch: (cause) => (cause instanceof TaskError ? cause : fail("io", "task transaction unavailable")),
                }),
              ),
            ),
          (db) => Effect.sync(() => db.close()),
        ),
      ),
    )
  }
  get(taskID: string) {
    return this.existing(
      null,
      this.run((db) => db.query<Task, [string]>("SELECT * FROM heartbeat_tasks WHERE id=?").get(taskID)),
    )
  }
  configure(
    taskID: string,
    input: { expectedRevision: number; enabled: boolean; config: string },
    backfill: readonly Publication[] = [],
  ) {
    return this.run((db) => {
      if (!Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0)
        throw fail("invalid-input", "task revision must be a nonnegative integer")
      const prior = db.query<Task, [string]>("SELECT * FROM heartbeat_tasks WHERE id=?").get(taskID)
      if ((prior?.revision ?? 0) !== input.expectedRevision) throw fail("conflict", "task configuration changed")
      if (Buffer.byteLength(input.config) > 64 * 1024) throw fail("invalid-input", "task configuration exceeds limit")
      if (["journalize-dream", "memory-maintenance", "memory-compaction"].includes(taskID) && input.enabled) {
        const config = JSON.parse(input.config) as { everyMs: number }
        const intervals = new Map(db.query<Task, []>("SELECT * FROM heartbeat_tasks WHERE enabled=1").all()
          .map((task) => [task.id, (JSON.parse(task.config) as { everyMs: number }).everyMs]))
        intervals.set(taskID, config.everyMs)
        const journal = intervals.get("journalize-dream") ?? 30 * 60_000
        const maintenance = intervals.get("memory-maintenance")
        const compaction = intervals.get("memory-compaction")
        if ((maintenance !== undefined && maintenance <= journal) ||
          (compaction !== undefined && compaction <= (maintenance ?? Math.max(journal, 86400_000))))
          throw fail("invalid-input", "maintenance cadence must exceed journal; compaction must exceed maintenance")
      }
      const marker = db
        .query<{ sequence: number }, []>("SELECT COALESCE(MAX(sequence),0) sequence FROM heartbeat_task_sources")
        .get()!.sequence
      db.prepare(
        `INSERT INTO heartbeat_tasks(id,revision,enabled,config,activated_at,activation_sequence,next_due_at)
        VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision, enabled=excluded.enabled,
        config=excluded.config, next_due_at=excluded.next_due_at`,
      ).run(
        taskID,
        (prior?.revision ?? 0) + 1,
        input.enabled ? 1 : 0,
        input.config,
        prior?.activated_at ?? this.now(),
        prior?.activation_sequence ?? marker,
        this.now(),
      )
      if (["memory-maintenance", "memory-compaction"].includes(taskID)) {
        const config = JSON.parse(input.config) as { sessionIDs: string[] }
        const reports = db.query<{ destination: string }, [string]>("SELECT destination FROM heartbeat_task_reports WHERE task_id=?").all(taskID)
        for (const report of reports) if (!config.sessionIDs.includes(report.destination))
          db.prepare("DELETE FROM heartbeat_task_reports WHERE task_id=? AND destination=?").run(taskID, report.destination)
      }
      for (const source of backfill) {
        if (db.query("SELECT 1 FROM heartbeat_task_sources WHERE task_id=? AND id=?").get(taskID, source.id)) continue
        this.capacity(db, taskID, Buffer.byteLength(source.payload))
        if (Buffer.byteLength(source.payload) > LIMITS.payload)
          throw fail("invalid-input", "completion payload exceeds reservation")
        db.prepare(
          `INSERT INTO heartbeat_task_sources(task_id,id,operation_id,attempt,state,payload,bytes,published_at,sequence)
          VALUES(?,?,?,?,'published',?,?,?,(SELECT COALESCE(MAX(sequence),0)+1 FROM heartbeat_task_sources))`,
        ).run(
          taskID,
          source.id,
          source.operationID,
          source.attempt,
          source.payload,
          Buffer.byteLength(source.payload),
          new Date(this.now()).toISOString(),
        )
      }
      return db.query<Task, [string]>("SELECT * FROM heartbeat_tasks WHERE id=?").get(taskID)!
    })
  }
  private capacity(db: Database, taskID: string, bytes: number) {
    const row = db
      .query<{ count: number; bytes: number }, [string]>(
        `SELECT COUNT(*) count, COALESCE(SUM(bytes),0) bytes
      FROM heartbeat_task_sources WHERE task_id=? AND state != 'acknowledged'`,
      )
      .get(taskID)!
    if (row.count >= LIMITS.sources || row.bytes + bytes > LIMITS.bytes)
      throw fail("busy", "task completion backlog is full")
  }
  reserve(taskID: string, id: string, operationID: string, attempt: number) {
    return this.existing(
      false,
      this.run((db) => {
        if (!db.query("SELECT 1 FROM heartbeat_tasks WHERE id=?").get(taskID)) return false
        if (db.query("SELECT 1 FROM heartbeat_task_sources WHERE task_id=? AND id=?").get(taskID, id)) return true
        this.capacity(db, taskID, LIMITS.payload)
        db.prepare(
          `INSERT INTO heartbeat_task_sources(task_id,id,operation_id,attempt,state,bytes)
        VALUES(?,?,?,?,'reserved',?)`,
        ).run(taskID, id, operationID, attempt, LIMITS.payload)
        return true
      }),
    )
  }
  releaseReservations(taskID: string, admitted: readonly string[]) {
    return this.existing(
      undefined,
      this.run((db) => {
        const rows = db
          .query<{ id: string }, [string]>("SELECT id FROM heartbeat_task_sources WHERE task_id=? AND state='reserved'")
          .all(taskID)
        for (const row of rows)
          if (!admitted.includes(row.id))
            db.prepare("DELETE FROM heartbeat_task_sources WHERE task_id=? AND id=? AND state='reserved'").run(
              taskID,
              row.id,
            )
      }),
    )
  }
  publish(taskID: string, input: Publication) {
    return this.run((db) => {
      const row = db
        .query<Source, [string, string]>("SELECT * FROM heartbeat_task_sources WHERE task_id=? AND id=?")
        .get(taskID, input.id)
      if (!row) throw fail("conflict", "completion reservation missing")
      if (row.operation_id !== input.operationID || row.attempt !== input.attempt)
        throw fail("conflict", "completion identity changed")
      if (row.state !== "reserved") return
      const bytes = Buffer.byteLength(input.payload)
      if (bytes > LIMITS.payload) throw fail("invalid-input", "completion payload exceeds reservation")
      db.prepare(
        `UPDATE heartbeat_task_sources SET state='published',payload=?,bytes=?,published_at=?,
        sequence=(SELECT COALESCE(MAX(sequence),0)+1 FROM heartbeat_task_sources)
        WHERE task_id=? AND id=? AND state='reserved'`,
      ).run(input.payload, bytes, new Date(this.now()).toISOString(), taskID, input.id)
    })
  }
  sources(taskID: string, input: { afterSequence?: number; limit: number; due?: boolean }) {
    return this.existing(
      [],
      this.run((db) => {
        if (!Number.isSafeInteger(input.limit) || input.limit < 1 || input.limit > 100)
          throw fail("invalid-input", "batch limit must be 1..100")
        const order = input.due ? "dispatch_order,sequence,id" : "sequence,id"
        return db
          .query<Source, [string, number, number, number]>(
            `SELECT * FROM heartbeat_task_sources WHERE task_id=?
        AND state='published' AND sequence>? AND next_check_at<=? ORDER BY ${order} LIMIT ?`,
          )
          .all(taskID, input.afterSequence ?? 0, input.due ? this.now() : Number.MAX_SAFE_INTEGER, input.limit)
      }),
    )
  }
  acknowledge(taskID: string, sourceID: string, destinations: number) {
    return this.run((db) => {
      const jobs = db
        .query<Job, [string, string]>("SELECT * FROM heartbeat_task_jobs WHERE task_id=? AND source_id=?")
        .all(taskID, sourceID)
      if (
        !jobs.length ||
        jobs.length !== destinations ||
        jobs.some((job) => !["committed", "skipped"].includes(job.state))
      )
        throw fail("conflict", "completion still has outstanding destinations")
      db.prepare(
        "UPDATE heartbeat_task_sources SET state='acknowledged',payload=NULL,bytes=0 WHERE task_id=? AND id=? AND state='published'",
      ).run(taskID, sourceID)
    })
  }
  defer(taskID: string, sourceID: string, until: number) {
    return this.run((db) => {
      db.prepare("UPDATE heartbeat_task_sources SET next_check_at=?, dispatch_order=(SELECT COALESCE(MAX(dispatch_order),0)+1 FROM heartbeat_task_sources WHERE task_id=?) WHERE task_id=? AND id=?").run(
        until,
        taskID,
        taskID,
        sourceID,
      )
    })
  }
  claimTask(taskID: string) {
    return this.existing(
      undefined,
      this.run((db) => {
        const task = db.query<Task, [string]>("SELECT * FROM heartbeat_tasks WHERE id=?").get(taskID)
        if (!task?.enabled || task.next_due_at > this.now() || (task.token && alive(task.pid, task.host)))
          return undefined
        const token = crypto.randomUUID()
        db.prepare("UPDATE heartbeat_tasks SET token=?,pid=?,host=? WHERE id=?").run(
          token,
          process.pid,
          hostname(),
          taskID,
        )
        return { ...task, token }
      }),
    )
  }
  releaseTask(taskID: string, token: string, nextDueAt: number, revision?: number) {
    return this.run((db) => {
      db.prepare(
        "UPDATE heartbeat_tasks SET token=NULL,pid=NULL,host=NULL,next_due_at=CASE WHEN revision=COALESCE(?,revision) THEN ? ELSE next_due_at END WHERE id=? AND token=?",
      ).run(revision ?? null, nextDueAt, taskID, token)
    })
  }
  validTask(task: Task) {
    return this.run((db) => { this.requireTask(db, task); return true })
      .pipe(Effect.catch(() => Effect.succeed(false)))
  }
  report(task: Task, destination: string, report: string) {
    return this.run((db) => {
      this.requireTask(db, task)
      if (Buffer.byteLength(report) > 256 * 1024 || destination.length > 256)
        throw fail("invalid-input", "task report exceeds budget")
      db.prepare(`INSERT INTO heartbeat_task_reports VALUES(?,?,?,?,?,?)
        ON CONFLICT(task_id,destination) DO UPDATE SET revision=excluded.revision,
        due_at=excluded.due_at,finished_at=excluded.finished_at,report=excluded.report`)
        .run(task.id, destination, task.revision, task.next_due_at, this.now(), report)
    })
  }
  reports(taskID: string) {
    return this.existing([], this.run((db) => db.query<{
      destination: string; revision: number; due_at: number; finished_at: number; report: string
    }, [string]>("SELECT destination,revision,due_at,finished_at,report FROM heartbeat_task_reports WHERE task_id=? ORDER BY destination LIMIT 128").all(taskID)))
  }
  claimJob(
    task: Task & { token: string },
    input: { sourceID: string; sourceKey: string; destination: string; principalID: string },
  ) {
    return this.run((db) => {
      this.requireTask(db, task)
      db.prepare(
        `INSERT OR IGNORE INTO heartbeat_task_jobs(task_id,source_id,source_key,destination,principal_id,state)
        VALUES(?,?,?,?,?,'pending')`,
      ).run(task.id, input.sourceID, input.sourceKey, input.destination, input.principalID)
      const job = db
        .query<
          Job,
          [string, string, string]
        >("SELECT * FROM heartbeat_task_jobs WHERE task_id=? AND source_id=? AND destination=?")
        .get(task.id, input.sourceID, input.destination)!
      if (job.principal_id !== input.principalID) throw fail("forbidden", "job principal cannot be reassigned")
      if (["committed", "skipped"].includes(job.state)) return job
      if (job.state === "claimed" && alive(job.pid, job.host)) return undefined
      const token = crypto.randomUUID()
      db.prepare(
        `UPDATE heartbeat_task_jobs SET state='claimed',token=?,pid=?,host=? WHERE task_id=? AND source_id=? AND destination=?`,
      ).run(token, process.pid, hostname(), task.id, input.sourceID, input.destination)
      return { ...job, state: "claimed" as const, token, pid: process.pid, host: hostname() }
    })
  }
  private requireTask(db: Database, task: Task) {
    const row = db.query<Task, [string]>("SELECT * FROM heartbeat_tasks WHERE id=?").get(task.id)
    if (!row?.enabled || row.revision !== task.revision || !task.token || row.token !== task.token)
      throw fail("forbidden", "task claim or delegation changed")
  }
  private requireJob(db: Database, task: Task, job: Job) {
    this.requireTask(db, task)
    const row = db
      .query<
        Job,
        [string, string, string]
      >("SELECT * FROM heartbeat_task_jobs WHERE task_id=? AND source_id=? AND destination=?")
      .get(job.task_id, job.source_id, job.destination)
    if (!job.token || row?.state !== "claimed" || row.token !== job.token || row.principal_id !== job.principal_id)
      throw fail("forbidden", "job claim changed")
  }
  valid(task: Task, job: Job) {
    return this.run((db) => {
      this.requireJob(db, task, job)
      return true
    }).pipe(Effect.catch(() => Effect.succeed(false)))
  }
  prepare(task: Task, job: Job, requestID: string, draft: string) {
    return this.run((db) => {
      this.requireJob(db, task, job)
      if (job.request_id && job.request_id !== requestID) throw fail("conflict", "job request changed")
      db.prepare(
        `UPDATE heartbeat_task_jobs SET request_id=COALESCE(request_id,?),draft=COALESCE(draft,?)
        WHERE task_id=? AND source_id=? AND destination=?`,
      ).run(requestID, draft, job.task_id, job.source_id, job.destination)
    })
  }
  complete(task: Task, job: Job, state: "committed" | "skipped" | "suspended", reason: string, noteID?: string) {
    return this.run((db) => {
      // Revocation can suspend an owned job; it cannot authorize a commit or skip.
      if (state !== "suspended") this.requireJob(db, task, job)
      const changed = db
        .prepare(
          `UPDATE heartbeat_task_jobs SET state=?,reason=?,note_id=?,
        suspension_reason=CASE WHEN ?='suspended' THEN COALESCE(suspension_reason,?) ELSE suspension_reason END,
        token=NULL,pid=NULL,host=NULL
        WHERE task_id=? AND source_id=? AND destination=? AND token=?`,
        )
        .run(state, reason, noteID ?? null, state, reason, job.task_id, job.source_id, job.destination, job.token)
      if (changed.changes !== 1) throw fail("conflict", "stale job completion")
      if (state === "suspended") return
      const source = db
        .query<
          { sequence: number },
          [string, string]
        >("SELECT sequence FROM heartbeat_task_sources WHERE task_id=? AND id=?")
        .get(task.id, job.source_id)!
      db.prepare(
        `INSERT INTO heartbeat_task_checkpoints(task_id,source_key,destination,sequence,source_id,state,note_id)
        VALUES(?,?,?,?,?,?,?) ON CONFLICT(task_id,source_key,destination) DO UPDATE SET
        sequence=excluded.sequence,source_id=excluded.source_id,state=excluded.state,note_id=excluded.note_id
        WHERE excluded.sequence>heartbeat_task_checkpoints.sequence`,
      ).run(task.id, job.source_key, job.destination, source.sequence, job.source_id, state, noteID ?? null)
    })
  }
  jobs(taskID: string, sourceID: string) {
    return this.run((db) =>
      db
        .query<
          Job,
          [string, string]
        >("SELECT * FROM heartbeat_task_jobs WHERE task_id=? AND source_id=? ORDER BY destination")
        .all(taskID, sourceID),
    )
  }
  status(taskID: string) {
    return this.existing(
      { task: null, backlog: [], jobs: [], diagnostics: [] },
      this.run((db) => ({
        task: db.query<Task, [string]>("SELECT * FROM heartbeat_tasks WHERE id=?").get(taskID),
        backlog: db
          .query<
            { state: string; count: number; bytes: number },
            [string]
          >("SELECT state,COUNT(*) count,COALESCE(SUM(bytes),0) bytes FROM heartbeat_task_sources WHERE task_id=? GROUP BY state")
          .all(taskID),
        jobs: db
          .query<
            { state: string; count: number },
            [string]
          >("SELECT state,COUNT(*) count FROM heartbeat_task_jobs WHERE task_id=? GROUP BY state")
          .all(taskID),
        diagnostics: db.query<Diagnostic,[string]>(`SELECT j.source_id completionID,j.source_key sourceSessionID,
          j.destination,j.reason,j.suspension_reason suspensionReason FROM heartbeat_task_jobs j
          JOIN heartbeat_task_sources s ON s.task_id=j.task_id AND s.id=j.source_id
          WHERE j.task_id=? AND j.state='suspended' ORDER BY s.sequence,j.destination LIMIT 50`).all(taskID),
      })),
    )
  }
}
export * as HeartbeatTasks from "./task-store"
