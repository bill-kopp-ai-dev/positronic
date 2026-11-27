import { mkdirSync } from "node:fs"
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises"
import { appendFileSync } from "node:fs"
import { basename, dirname, join } from "node:path"
import { Database } from "bun:sqlite"
import { Effect, Schema } from "effect"
import { AuditEvent } from "@positronic/policy-hierarchy/schema"
import { nextCronAt, validateCron } from "./cron"
import { authorizationFingerprint, authorizationState } from "./authorization"
import type { AuthorizationState } from "./authorization"
import * as Paths from "./paths"
import { AuthorizationGrant, Schedule, ScheduleError, ScheduleReceipt, SCHEDULE_SCHEMA_VERSION } from "./schema"
import type { CreateInput, RunReasonCode, RunStatus, ScheduleKind, ScheduleReceiptStage, ScheduleRun, TriggerKind } from "./schema"

export interface ScheduleWithNextRun {
  readonly schedule: Schedule
  readonly nextRunAt?: number
  readonly authorization: AuthorizationState
  readonly authorizationInvalidated?: boolean
}

export interface ScheduleAudit {
  readonly scheduleID: string
  readonly name: string
  readonly updatedAt: number
  readonly authorization: AuthorizationState
  readonly grants: readonly { permission: string; pattern: string }[]
  readonly shell?: {
    readonly command: string
    readonly shell: string
    readonly projectKey: string
    readonly projectPath: string
    readonly location: string
    readonly directory: string
    readonly deadlineMs: number
    readonly directoryIdentity?: string
  }
  readonly fingerprintPresent: boolean
  readonly fingerprintMatch: boolean
  readonly definitionHashIndexed?: string
  readonly definitionHashCurrent: string
  readonly indexMatches: boolean
  readonly scheduleRulesThatWouldBePassed: readonly { permission: string; pattern: string; action: "allow" }[]
}

export interface ScheduleStoreOptions {
  readonly home: string
  readonly now?: () => number
}

const definitionLocks = new Map<string, Promise<void>>()

async function acquireDefinition(key: string): Promise<() => void> {
  const previous = definitionLocks.get(key) ?? Promise.resolve()
  let release = () => {}
  const current = new Promise<void>((resolve) => {
    release = resolve
  })
  definitionLocks.set(key, current)
  await previous
  return () => {
    if (definitionLocks.get(key) === current) definitionLocks.delete(key)
    release()
  }
}

export class ScheduleStore {
  private readonly home: string
  private readonly now: () => number

  constructor(options: ScheduleStoreOptions) {
    this.home = Paths.assertScheduleHome(options.home)
    this.now = options.now ?? (() => Date.now())
  }

  create(input: CreateInput): Effect.Effect<ScheduleWithNextRun, ScheduleError> {
    const self = this
    return self.withDefinition(input.name, Effect.gen(function* () {
      const path = yield* self.pathFor(input.name)
      const exists = yield* self.exists(path)
      if (exists) return yield* new ScheduleError({ reason: "already-exists", path, message: `schedule ${input.name} already exists` })
      const schedule = yield* Effect.try({
          try: () => buildSchedule(input, self.now()),
          catch: (cause) =>
            cause instanceof ScheduleError
              ? cause
              : new ScheduleError({ reason: "invalid-input", message: message(cause) }),
        })
        const indexed = yield* self.upsert(schedule).pipe(
        Effect.mapError((cause) =>
          cause.reason === "io" && cause.message?.includes("UNIQUE constraint failed: schedules.name")
            ? new ScheduleError({ reason: "already-exists", path, message: `schedule ${input.name} already exists` })
            : cause,
        ),
      )
      yield* self.write(path, schedule).pipe(
        Effect.catch((cause) => self.removeIndex(schedule.id).pipe(Effect.andThen(Effect.fail(cause)))),
      )
      return indexed
    }))
  }

  get(name: string): Effect.Effect<ScheduleWithNextRun, ScheduleError> {
    const self = this
    return self.withDefinition(name, Effect.gen(function* () {
      const path = yield* self.pathFor(name)
      const exists = yield* self.exists(path)
      if (!exists) return yield* new ScheduleError({ reason: "missing", path, message: `schedule ${name} does not exist` })
      const schedule = yield* self.read(path)
      return yield* self.upsert(schedule)
    }))
  }

  audit(name: string): Effect.Effect<ScheduleAudit, ScheduleError> {
    const self = this
    return self.withDefinition(name, Effect.gen(function* () {
      const path = yield* self.pathFor(name)
      if (!(yield* self.exists(path))) return yield* new ScheduleError({ reason: "missing", path, message: `schedule ${name} does not exist` })
      const schedule = yield* self.read(path)
      const indexedHash = yield* Effect.try({
        try: () => {
          const db = self.open()
          try {
            return db.query<{ definition_hash: string }, [string]>(
              "SELECT definition_hash FROM schedules WHERE id = ?",
            ).get(schedule.id)?.definition_hash
          } finally {
            db.close()
          }
        },
        catch: (cause) => io(Paths.scheduleDbPathForHome(self.home), cause),
      })
      const authorization = authorizationState(schedule)
      const currentHash = fingerprint(schedule)
      return {
        scheduleID: schedule.id,
        name: schedule.name,
        updatedAt: schedule.updatedAt,
        authorization,
        grants: schedule.grants ?? [],
        ...(schedule.action === "shell"
          ? {
              shell: {
                command: schedule.command!,
                shell: schedule.shell!,
                projectKey: schedule.projectKey!,
                projectPath: schedule.projectPath!,
                location: schedule.location!,
                directory: schedule.directory!,
                deadlineMs: schedule.deadlineMs!,
                ...(schedule.directoryIdentity === undefined ? {} : { directoryIdentity: schedule.directoryIdentity }),
              },
            }
          : {}),
        fingerprintPresent: Boolean(schedule.approvalFingerprint),
        fingerprintMatch: Boolean(schedule.approvalFingerprint && schedule.approvalFingerprint === authorizationFingerprint(schedule)),
        ...(indexedHash ? { definitionHashIndexed: indexedHash } : {}),
        definitionHashCurrent: currentHash,
        indexMatches: indexedHash === currentHash,
        scheduleRulesThatWouldBePassed: authorization === "current"
          ? [
              ...(schedule.grants ?? []).map((grant) => ({ ...grant, action: "allow" as const })),
              { permission: `schedule.trigger.${schedule.trigger}`, pattern: schedule.name, action: "allow" as const },
            ]
          : [],
      }
    }))
  }

  updatePrompt(name: string, prompt: string, expected: Schedule, confirmAuthorizationInvalidation = false): Effect.Effect<ScheduleWithNextRun, ScheduleError> {
    const self = this
    return self.withDefinition(
      name,
      Effect.gen(function* () {
        const path = yield* self.pathFor(name)
        if (expected.name !== name || !prompt.trim() || expected.action === "shell") {
          return yield* new ScheduleError({
            reason: "invalid-input",
            path,
            message: expected.action === "shell"
              ? "fixed shell definitions have no prompt"
              : "name must match and prompt must not be empty",
          })
        }
        if (!(yield* self.exists(path))) return yield* new ScheduleError({ reason: "missing", path })
        const current = yield* self.read(path)
        if (fingerprint(current) !== fingerprint(expected)) {
          return yield* new ScheduleError({ reason: "stale-definition", path, message: "schedule definition changed" })
        }
        if (prompt.trim() !== current.prompt && authorizationState(current) === "current" && !confirmAuthorizationInvalidation) {
          return yield* new ScheduleError({
            reason: "authorization-confirmation-required",
            path,
            message: "editing this prompt invalidates its current approval; confirm the invalidation, then reapprove grants",
          })
        }
        const updated = { ...current, prompt: prompt.trim(), updatedAt: Math.max(self.now(), current.updatedAt + 1) }
        yield* self.write(path, updated)
        const indexed = yield* self.upsert(updated, true)
        return {
          ...indexed,
          ...(authorizationState(current) === "current" && authorizationState(updated) !== "current"
            ? { authorizationInvalidated: true }
            : {}),
        }
      }),
    )
  }

  updateTarget(name: string, target: Schedule["target"], expected: Schedule): Effect.Effect<ScheduleWithNextRun, ScheduleError> {
    const self = this
    return self.withDefinition(name, Effect.gen(function* () {
      const path = yield* self.pathFor(name)
      if (expected.name !== name || expected.action === "shell") {
        return yield* new ScheduleError({
          reason: "invalid-input",
          path,
          message: expected.action === "shell" ? "fixed shell definitions have no session target" : "name must match",
        })
      }
      if (!(yield* self.exists(path))) return yield* new ScheduleError({ reason: "missing", path })
      const current = yield* self.read(path)
      if (fingerprint(current) !== fingerprint(expected)) return yield* new ScheduleError({ reason: "stale-definition", path, message: "definition changed; reload before changing target" })
      const updated = { ...current, updatedAt: Math.max(self.now(), current.updatedAt + 1) }
      if (target === undefined) delete updated.target
      else {
        updated.target = target
        if (target.generation === "v2") {
          delete updated.sessionID
          delete updated.projectKey
          delete updated.projectPath
        } else {
          updated.sessionID = target.sessionID
        }
      }
      if (authorizationState(current) === "current" && fingerprint(current) !== fingerprint(updated)) updated.authorizationInvalidatedAt = updated.updatedAt
      yield* self.write(path, updated)
      const indexed = yield* self.upsert(updated, true)
      return { ...indexed, ...(authorizationState(current) === "current" && authorizationState(updated) !== "current" ? { authorizationInvalidated: true } : {}) }
    }))
  }

  setGrants(name: string, grants: readonly { permission: string; pattern: string }[], expected: Schedule): Effect.Effect<ScheduleWithNextRun, ScheduleError> {
    const self = this
    return self.withDefinition(name, Effect.gen(function* () {
      const path = yield* self.pathFor(name)
      if (expected.name !== name) return yield* new ScheduleError({ reason: "invalid-input", path, message: "name must match" })
      if (!(yield* self.exists(path))) return yield* new ScheduleError({ reason: "missing", path })
      const current = yield* self.read(path)
      if (fingerprint(current) !== fingerprint(expected)) {
        return yield* new ScheduleError({ reason: "stale-definition", path, message: "definition changed; reload before approving grants" })
      }
      const validated = yield* Effect.try({
        try: () => validateGrants(Schema.decodeUnknownSync(Schema.Array(AuthorizationGrant))(grants)),
        catch: (cause) => new ScheduleError({ reason: "invalid-input", path, message: message(cause) }),
      })
      const updated = { ...current, updatedAt: Math.max(self.now(), current.updatedAt + 1) }
      if (validated.length) {
        updated.grants = validated
        delete updated.authorizationInvalidatedAt
        updated.approvalFingerprint = authorizationFingerprint(updated)
      } else {
        delete updated.grants
        delete updated.approvalFingerprint
        delete updated.directoryIdentity
      }
      yield* self.write(path, updated)
      return yield* self.upsert(updated, true)
    }))
  }

  approveShell(name: string, expected: Schedule): Effect.Effect<ScheduleWithNextRun, ScheduleError> {
    const self = this
    return self.withDefinition(name, Effect.gen(function* () {
      const path = yield* self.pathFor(name)
      if (expected.name !== name) return yield* new ScheduleError({ reason: "invalid-input", path, message: "name must match" })
      if (!(yield* self.exists(path))) return yield* new ScheduleError({ reason: "missing", path })
      const current = yield* self.read(path)
      if (current.action !== "shell") {
        return yield* new ScheduleError({ reason: "invalid-input", path, message: "only a fixed shell can be approved without session grants" })
      }
      if (fingerprint(current) !== fingerprint(expected)) {
        return yield* new ScheduleError({ reason: "stale-definition", path, message: "definition changed; reload before approving the shell" })
      }
      const directoryIdentity = yield* Effect.tryPromise({
        try: () => observeDirectory(current.directory!),
        catch: (cause) => new ScheduleError({
          reason: "invalid-input",
          path,
          message: cause instanceof ScheduleError ? cause.message : `directory identity could not be observed: ${message(cause)}`,
        }),
      })
      const updated = {
        ...current,
        directoryIdentity,
        updatedAt: Math.max(self.now(), current.updatedAt + 1),
      }
      updated.approvalFingerprint = authorizationFingerprint(updated)
      yield* self.write(path, updated)
      return yield* self.upsert(updated, true)
    }))
  }

  updateShell(
    name: string,
    revision: ShellRevision,
    expected: Schedule,
    confirmAuthorizationInvalidation = false,
  ): Effect.Effect<ScheduleWithNextRun, ScheduleError> {
    const self = this
    return self.withDefinition(name, Effect.gen(function* () {
      const path = yield* self.pathFor(name)
      if (expected.name !== name) return yield* new ScheduleError({ reason: "invalid-input", path, message: "name must match" })
      if (!(yield* self.exists(path))) return yield* new ScheduleError({ reason: "missing", path })
      const current = yield* self.read(path)
      if (current.action !== "shell") return yield* new ScheduleError({ reason: "invalid-input", path, message: "shell revision requires a fixed shell schedule" })
      if (fingerprint(current) !== fingerprint(expected)) {
        return yield* new ScheduleError({ reason: "stale-definition", path, message: "definition changed; reload before revising the shell" })
      }
      const revised: Schedule = {
        schemaVersion: current.schemaVersion,
        id: current.id,
        name: current.name,
        enabled: current.enabled,
        kind: current.kind,
        trigger: current.trigger,
        prompt: current.prompt,
        action: current.action,
        command: revision.command,
        shell: revision.shell,
        projectKey: revision.projectKey,
        projectPath: revision.projectPath,
        location: revision.location,
        directory: revision.directory,
        deadlineMs: revision.deadlineMs,
        ...(current.cron === undefined ? {} : { cron: current.cron }),
        ...(current.intervalMs === undefined ? {} : { intervalMs: current.intervalMs }),
        ...(current.runAt === undefined ? {} : { runAt: current.runAt }),
        ...(current.grants === undefined ? {} : { grants: current.grants }),
        ...(current.approvalFingerprint === undefined ? {} : { approvalFingerprint: current.approvalFingerprint }),
        createdAt: current.createdAt,
        updatedAt: Math.max(self.now(), current.updatedAt + 1),
      }
      validateSchedule(revised)
      const changed = authorizationFingerprint(current) !== authorizationFingerprint(revised)
      if (changed && authorizationState(current) === "current" && !confirmAuthorizationInvalidation) {
        return yield* new ScheduleError({
          reason: "authorization-confirmation-required",
          path,
          message: "editing this shell invalidates its current approval; confirm the invalidation, then approve the shell again",
        })
      }
      yield* self.write(path, revised)
      const indexed = yield* self.upsert(revised, true)
      return {
        ...indexed,
        ...(authorizationState(current) === "current" && authorizationState(revised) !== "current"
          ? { authorizationInvalidated: true }
          : {}),
      }
    }))
  }

  list(): Effect.Effect<readonly ScheduleWithNextRun[], ScheduleError> {
    const self = this
    return Effect.gen(function* () {
      const root = Paths.schedulesRootForHome(self.home)
      const entries = yield* Effect.tryPromise({
        try: async () => {
          await mkdir(root, { recursive: true, mode: 0o700 })
          return readdir(root, { withFileTypes: true })
        },
        catch: (cause) => io(root, cause),
      })
      const paths = entries
        .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
        .map((entry) => join(root, entry.name))
        .toSorted()
      return yield* Effect.forEach(paths, (path) =>
        self.withDefinition(basename(path, ".md"), Effect.gen(function* () {
          const schedule = yield* self.read(path)
          return yield* self.upsert(schedule)
        })),
      )
    })
  }

  pause(name: string): Effect.Effect<ScheduleWithNextRun, ScheduleError> {
    return this.setEnabled(name, false)
  }

  resume(name: string): Effect.Effect<ScheduleWithNextRun, ScheduleError> {
    return this.setEnabled(name, true)
  }

  delete(name: string): Effect.Effect<boolean, ScheduleError> {
    const self = this
    return self.withDefinition(name, Effect.gen(function* () {
      const path = yield* self.pathFor(name)
      const exists = yield* self.exists(path)
      if (!exists) return false
      const schedule = yield* self.read(path)
      yield* Effect.tryPromise({ try: () => rm(path), catch: (cause) => io(path, cause) })
      yield* self.removeIndex(schedule.id)
      return true
    }))
  }

  due(now = this.now()): Effect.Effect<readonly Schedule[], ScheduleError> {
    const self = this
    return Effect.gen(function* () {
      const schedules = yield* self.list()
      const due = yield* self.dueIDs(now)
      return schedules.filter((item) => due.has(item.schedule.id)).map((item) => item.schedule)
    })
  }

  claimDue(scheduleID: string, now = this.now()): Effect.Effect<ScheduleRun | undefined, ScheduleError> {
    return this.claimDueWithSchedule(scheduleID, now).pipe(Effect.map((claimed) => claimed?.run))
  }

  claimDueWithSchedule(scheduleID: string, now = this.now()): Effect.Effect<{ schedule: Schedule; run: ScheduleRun } | undefined, ScheduleError> {
    const self = this
    return Effect.gen(function* () {
      const schedules = yield* self.list()
      const item = schedules.find((entry) => entry.schedule.id === scheduleID)
      if (!item) return yield* new ScheduleError({ reason: "missing", message: `schedule ${scheduleID} does not exist` })
      if (!item.nextRunAt || item.nextRunAt > now) return undefined
      const run = yield* self.claim(item.schedule, now)
      return run ? { schedule: item.schedule, run } : undefined
    })
  }

  running(): Effect.Effect<readonly { schedule: Schedule; run: ScheduleRun }[], ScheduleError> {
    const self = this
    return Effect.gen(function* () {
      const schedules = yield* self.list()
      const byID = new Map(schedules.map(({ schedule }) => [schedule.id, schedule]))
      const runs = yield* Effect.try({
        try: () => {
          const db = self.open()
          try {
            return db.query<{ id: string; schedule_id: string; started_at: number; attempts: number }, []>(
              "SELECT id, schedule_id, started_at, attempts FROM schedule_runs WHERE status = 'running' ORDER BY started_at",
            ).all()
          } finally {
            db.close()
          }
        },
        catch: (cause) => io(Paths.scheduleDbPathForHome(self.home), cause),
      })
      return runs.flatMap((row) => {
        const schedule = byID.get(row.schedule_id)
        return schedule ? [{ schedule, run: { id: row.id, scheduleID: row.schedule_id, startedAt: row.started_at, status: "running" as const, attempts: row.attempts } }] : []
      })
    })
  }

  acquireDispatcherLease(owner: string, now = this.now(), durationMs = 15_000): Effect.Effect<boolean, ScheduleError> {
    const self = this
    return Effect.try({
      try: () => {
        const db = self.open()
        try {
          return db.prepare(
            `INSERT INTO schedule_dispatcher_lease (id, owner, expires_at) VALUES (1, ?, ?)
             ON CONFLICT(id) DO UPDATE SET owner = excluded.owner, expires_at = excluded.expires_at
             WHERE schedule_dispatcher_lease.expires_at <= ? OR schedule_dispatcher_lease.owner = ?`,
          ).run(owner, now + durationMs, now, owner).changes === 1
        } finally {
          db.close()
        }
      },
      catch: (cause) => io(Paths.scheduleDbPathForHome(self.home), cause),
    })
  }

  completeRun(runID: string, status: Exclude<RunStatus, "running">, detail?: string, reasonCode?: RunReasonCode): Effect.Effect<ScheduleRun, ScheduleError> {
    const self = this
    return Effect.try({
      try: () => {
        const db = self.open()
        try {
          return db.transaction(() => {
            const existing = db
              .query<{ schedule_id: string; started_at: number; status: RunStatus; attempts: number }, [string]>(
                "SELECT schedule_id, started_at, status, attempts FROM schedule_runs WHERE id = ?",
              )
              .get(runID)
            if (!existing) throw new ScheduleError({ reason: "missing", message: `run ${runID} does not exist` })
            if (existing.status !== "running") {
              throw new ScheduleError({ reason: "invalid-input", message: `run ${runID} is already finalized` })
            }
            const latestEventAt = db.query<{ at: number }, [string]>(
              "SELECT MAX(at) AS at FROM schedule_run_events WHERE run_id = ?",
            ).get(runID)?.at ?? existing.started_at
            const finishedAt = Math.max(self.now(), latestEventAt + 1)
            const update = db.prepare("UPDATE schedule_runs SET finished_at = ?, status = ?, detail = ?, reason_code = ? WHERE id = ? AND status = 'running'").run(
              finishedAt,
              status,
              detail ?? null,
              reasonCode ?? null,
              runID,
            )
            if (update.changes !== 1) throw new ScheduleError({ reason: "invalid-input", message: `run ${runID} is already finalized` })
            db.prepare("INSERT INTO schedule_run_events (id, run_id, at, status, attempt, detail, reason_code) VALUES (?, ?, ?, ?, ?, ?, ?)")
              .run(crypto.randomUUID(), runID, finishedAt, status, existing.attempts, detail ?? null, reasonCode ?? null)
            return {
              id: runID,
              scheduleID: existing.schedule_id,
              startedAt: existing.started_at,
              finishedAt,
              status,
              attempts: existing.attempts,
              ...(detail ? { detail } : {}),
              ...(reasonCode ? { reasonCode } : {}),
            }
          })()
        } finally {
          db.close()
        }
      },
      catch: (cause) => (cause instanceof ScheduleError ? cause : io(Paths.scheduleDbPathForHome(self.home), cause)),
    })
  }

  recordV2Intent(input: {
    readonly receipt: Omit<ScheduleReceipt, "payloadHash" | "updatedAt" | "stage"> & { readonly stage?: "intent-recorded" }
    readonly payload: string
  }): Effect.Effect<ScheduleReceipt, ScheduleError> {
    const self = this
    return Effect.try({
      try: () => {
        if (!input.payload.trim()) throw new ScheduleError({ reason: "invalid-input", message: "V2 intent payload must not be empty" })
        const payloadHash = new Bun.CryptoHasher("sha256").update(input.payload).digest("hex")
        const result = Schema.decodeUnknownSync(ScheduleReceipt)({
          ...input.receipt,
          stage: "intent-recorded",
          payloadHash,
          updatedAt: self.now(),
        })
        const now = result.updatedAt
        const db = self.open()
        try {
          db.transaction(() => {
            const run = db.query<{ schedule_id: string; started_at: number; status: RunStatus }, [string]>(
              "SELECT schedule_id, started_at, status FROM schedule_runs WHERE id = ?",
            ).get(result.runID)
            if (!run) throw new ScheduleError({ reason: "missing", message: `run ${result.runID} does not exist` })
            if (run.schedule_id !== result.scheduleID || result.authorizationScope !== run.schedule_id || result.occurrenceAt !== run.started_at) {
              throw new ScheduleError({ reason: "invalid-input", message: "receipt schedule, occurrence, and authorization scope must match the claimed run" })
            }
            const existing = db.query<{ receipt_json: string; payload: string }, [string]>(
              "SELECT receipt_json, payload FROM schedule_v2_receipts WHERE run_id = ?",
            ).get(result.runID)
            if (existing) {
              const previous = Schema.decodeUnknownSync(ScheduleReceipt)(JSON.parse(existing.receipt_json))
              if (existing.payload !== input.payload || !sameReceiptIdentity(previous, result)) {
                throw new ScheduleError({ reason: "invalid-input", message: "run already has a different V2 intent" })
              }
              return
            }
            if (run.status !== "running") {
              throw new ScheduleError({ reason: "invalid-input", message: "a new V2 intent requires an open claimed run" })
            }
            db.prepare("INSERT INTO schedule_v2_receipts (run_id, receipt_json, payload, updated_at) VALUES (?, ?, ?, ?)")
              .run(result.runID, JSON.stringify(result), input.payload, now)
            db.prepare("INSERT INTO schedule_v2_receipt_events (run_id, stage, at, receipt_json) VALUES (?, ?, ?, ?)")
              .run(result.runID, result.stage, now, JSON.stringify(result))
          })()
          const persisted = db.query<{ receipt_json: string }, [string]>(
            "SELECT receipt_json FROM schedule_v2_receipts WHERE run_id = ?",
          ).get(result.runID)
          if (!persisted) throw new ScheduleError({ reason: "io", message: "V2 intent transaction completed without a receipt" })
          return Schema.decodeUnknownSync(ScheduleReceipt)(JSON.parse(persisted.receipt_json))
        } finally {
          db.close()
        }
      },
      catch: (cause) => cause instanceof ScheduleError ? cause : io(Paths.scheduleDbPathForHome(self.home), cause),
    })
  }

  transitionV2Receipt(
    runID: string,
    expectedStage: ScheduleReceiptStage,
    stage: ScheduleReceiptStage,
    admissionSequence?: number,
  ): Effect.Effect<ScheduleReceipt, ScheduleError> {
    const self = this
    return Effect.try({
      try: () => {
        const db = self.open()
        try {
          return db.transaction(() => {
            const row = db.query<{ receipt_json: string }, [string]>(
              "SELECT receipt_json FROM schedule_v2_receipts WHERE run_id = ?",
            ).get(runID)
            if (!row) throw new ScheduleError({ reason: "missing", message: `V2 intent for run ${runID} does not exist` })
            const current = Schema.decodeUnknownSync(ScheduleReceipt)(JSON.parse(row.receipt_json))
            if (current.stage !== expectedStage) {
              if (current.stage === stage && current.admissionSequence === admissionSequence) return current
              throw new ScheduleError({ reason: "stale-definition", message: `V2 receipt is ${current.stage}, expected ${expectedStage}` })
            }
            if (!validReceiptTransition(expectedStage, stage)) {
              throw new ScheduleError({ reason: "invalid-input", message: `invalid V2 receipt transition ${expectedStage} -> ${stage}` })
            }
            if (stage === "admitted" && admissionSequence === undefined) {
              throw new ScheduleError({ reason: "invalid-input", message: "admitted receipt requires an admission sequence" })
            }
            const next = Schema.decodeUnknownSync(ScheduleReceipt)({
              ...current,
              stage,
              ...(admissionSequence === undefined ? {} : { admissionSequence }),
              updatedAt: Math.max(self.now(), current.updatedAt + 1),
            })
            const update = db.prepare(
              "UPDATE schedule_v2_receipts SET receipt_json = ?, updated_at = ? WHERE run_id = ? AND receipt_json = ?",
            ).run(JSON.stringify(next), next.updatedAt, runID, row.receipt_json)
            if (update.changes !== 1) throw new ScheduleError({ reason: "stale-definition", message: "V2 receipt changed concurrently" })
            db.prepare("INSERT INTO schedule_v2_receipt_events (run_id, stage, at, receipt_json) VALUES (?, ?, ?, ?)")
              .run(runID, stage, next.updatedAt, JSON.stringify(next))
            return next
          })()
        } finally {
          db.close()
        }
      },
      catch: (cause) => cause instanceof ScheduleError ? cause : io(Paths.scheduleDbPathForHome(self.home), cause),
    })
  }

  cancelV2Run(runID: string, detail = "V2 run cancelled during schedule deactivation"): Effect.Effect<ScheduleRun, ScheduleError> {
    const self = this
    return Effect.try({
      try: () => {
        const db = self.open()
        try {
          return db.transaction(() => {
            const run = db.query<{ schedule_id: string; started_at: number; status: RunStatus; attempts: number }, [string]>(
              "SELECT schedule_id, started_at, status, attempts FROM schedule_runs WHERE id = ?",
            ).get(runID)
            if (!run) throw new ScheduleError({ reason: "missing", message: `run ${runID} does not exist` })
            if (run.status !== "running") {
              throw new ScheduleError({ reason: "invalid-input", message: `run ${runID} is already finalized` })
            }
            const receiptRow = db.query<{ receipt_json: string }, [string]>(
              "SELECT receipt_json FROM schedule_v2_receipts WHERE run_id = ?",
            ).get(runID)
            if (!receiptRow) throw new ScheduleError({ reason: "invalid-input", message: `run ${runID} is not a V2 run` })
            const receipt = Schema.decodeUnknownSync(ScheduleReceipt)(JSON.parse(receiptRow.receipt_json))
            const updatedAt = Math.max(self.now(), run.started_at + 1, receipt.updatedAt + 1)
            const nextReceipt = Schema.decodeUnknownSync(ScheduleReceipt)({
              ...receipt,
              stage: "cancelled",
              updatedAt,
            })
            const receiptUpdate = db.prepare(
              "UPDATE schedule_v2_receipts SET receipt_json = ?, updated_at = ? WHERE run_id = ? AND receipt_json = ?",
            ).run(JSON.stringify(nextReceipt), updatedAt, runID, receiptRow.receipt_json)
            if (receiptUpdate.changes !== 1) throw new ScheduleError({ reason: "stale-definition", message: "V2 receipt changed concurrently" })
            db.prepare("INSERT INTO schedule_v2_receipt_events (run_id, stage, at, receipt_json) VALUES (?, ?, ?, ?)")
              .run(runID, "cancelled", updatedAt, JSON.stringify(nextReceipt))
            const update = db.prepare(
              "UPDATE schedule_runs SET finished_at = ?, status = 'skipped', detail = ?, reason_code = NULL WHERE id = ? AND status = 'running'",
            ).run(updatedAt, detail, runID)
            if (update.changes !== 1) throw new ScheduleError({ reason: "stale-definition", message: "V2 run changed concurrently" })
            db.prepare("INSERT INTO schedule_run_events (id, run_id, at, status, attempt, detail) VALUES (?, ?, ?, ?, ?, ?)")
              .run(crypto.randomUUID(), runID, updatedAt, "skipped", run.attempts, detail)
            return {
              id: runID,
              scheduleID: run.schedule_id,
              startedAt: run.started_at,
              finishedAt: updatedAt,
              status: "skipped" as const,
              attempts: run.attempts,
              detail,
            }
          })()
        } finally {
          db.close()
        }
      },
      catch: (cause) => cause instanceof ScheduleError ? cause : io(Paths.scheduleDbPathForHome(self.home), cause),
    })
  }

  v2Intent(runID: string): Effect.Effect<{ readonly receipt: ScheduleReceipt; readonly payload: string } | undefined, ScheduleError> {
    const self = this
    return Effect.try({
      try: () => {
        const db = self.open()
        try {
          const row = db.query<{ receipt_json: string; payload: string }, [string]>(
            "SELECT receipt_json, payload FROM schedule_v2_receipts WHERE run_id = ?",
          ).get(runID)
          return row ? { receipt: Schema.decodeUnknownSync(ScheduleReceipt)(JSON.parse(row.receipt_json)), payload: row.payload } : undefined
        } finally {
          db.close()
        }
      },
      catch: (cause) => cause instanceof ScheduleError ? cause : io(Paths.scheduleDbPathForHome(self.home), cause),
    })
  }

  retryRun(runID: string): Effect.Effect<ScheduleRun, ScheduleError> {
    return this.retryRunWithAcknowledgement(runID, false)
  }

  retryRunWithAcknowledgement(
    runID: string,
    confirmPossibleDuplicate = false,
    expectedScheduleID?: string,
    acknowledgedBy?: string,
  ): Effect.Effect<ScheduleRun, ScheduleError> {
    const self = this
    return Effect.try({
      try: () => {
        const db = self.open()
        let isUncertainAcknowledgement = false
        let run: ScheduleRun = { id: runID, scheduleID: "", startedAt: 0, status: "running", attempts: 0 }
        try {
          run = db.transaction(() => {
            const existing = db.query<{ schedule_id: string; started_at: number; status: RunStatus; attempts: number }, [string]>(
              "SELECT schedule_id, started_at, status, attempts FROM schedule_runs WHERE id = ?",
            ).get(runID)
            if (!existing) throw new ScheduleError({ reason: "missing", message: `run ${runID} does not exist` })
            if (expectedScheduleID && existing.schedule_id !== expectedScheduleID) {
              throw new ScheduleError({ reason: "missing", message: `run ${runID} does not belong to this schedule` })
            }
            const v2Receipt = db.query<{ run_id: string }, [string]>(
              "SELECT run_id FROM schedule_v2_receipts WHERE run_id = ?",
            ).get(runID)
            if (v2Receipt) {
              throw new ScheduleError({ reason: "invalid-input", message: `V2 run ${runID} requires identity-based recovery, not generic retry` })
            }
            const isUncertainDuplicative = existing.status === "uncertain" && confirmPossibleDuplicate
            if (existing.status !== "blocked" && !isUncertainDuplicative) {
              throw new ScheduleError({ reason: "invalid-input", message: `run ${runID} is not retryable without duplicate acknowledgement` })
            }
            const latestEventAt = db.query<{ at: number }, [string]>(
              "SELECT MAX(at) AS at FROM schedule_run_events WHERE run_id = ?",
            ).get(runID)?.at ?? existing.started_at
            const now = Math.max(self.now(), latestEventAt + 1)
            const attempts = existing.attempts + 1
            const result = db.prepare(
              "UPDATE schedule_runs SET status = 'running', finished_at = NULL, detail = NULL, reason_code = NULL, attempts = ? WHERE id = ? AND status = ?",
            ).run(attempts, runID, existing.status)
            if (result.changes !== 1) throw new ScheduleError({ reason: "invalid-input", message: `run ${runID} is no longer retryable` })
            db.prepare("INSERT INTO schedule_run_events (id, run_id, at, status, attempt, detail) VALUES (?, ?, ?, ?, ?, ?)")
              .run(crypto.randomUUID(), runID, now, "running", attempts, isUncertainDuplicative ? "operator retry acknowledged possible duplicate" : "operator retry")
            isUncertainAcknowledgement = isUncertainDuplicative
            return { id: runID, scheduleID: existing.schedule_id, startedAt: existing.started_at, status: "running" as const, attempts }
          })()
        } finally {
          db.close()
        }
        // Gravar o acknowledgment no audit apenas quando o operador
        // confirmou possível duplicação. A identidade vem do caller
        // confiável; a borda HTTP a deriva do principal autenticado.
        if (isUncertainAcknowledgement) {
          self.appendRetryAcknowledgedAudit({ scheduleID: run.scheduleID, runID, acknowledgedBy })
        }
        return run
      },
      catch: (cause) => (cause instanceof ScheduleError ? cause : io(Paths.scheduleDbPathForHome(self.home), cause)),
    })
  }

  private appendRetryAcknowledgedAudit(payload: { scheduleID: string; runID: string; acknowledgedBy?: string }): void {
    const path = Paths.systemAuditLogPathForHome(this.home)
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
    const line = Schema.decodeUnknownSync(AuditEvent)({
      ts: new Date().toISOString(),
      level: "info",
      permission: "schedule.retry-acknowledged",
      pattern: payload.scheduleID,
      action: "allow",
      scope: "schedule",
      scheduleID: payload.scheduleID,
      scheduleRunID: payload.runID,
      acknowledgedBy: payload.acknowledgedBy ?? "operator:tui",
    })
    appendFileSync(path, JSON.stringify(line) + "\n", { encoding: "utf8", mode: 0o600 })
  }

  markRunningUncertain(): Effect.Effect<number, ScheduleError> {
    const self = this
    return Effect.try({
      try: () => {
        const db = self.open()
        try {
          return db.transaction(() => {
            const rows = db.query<{ id: string; attempts: number }, []>(
              `SELECT schedule_runs.id, schedule_runs.attempts FROM schedule_runs
               LEFT JOIN schedule_v2_receipts ON schedule_v2_receipts.run_id = schedule_runs.id
               LEFT JOIN schedule_shell_intents ON schedule_shell_intents.run_id = schedule_runs.id
               WHERE schedule_runs.status = 'running' AND schedule_v2_receipts.run_id IS NULL AND schedule_shell_intents.run_id IS NULL`,
            ).all()
            const now = self.now()
            const update = db.prepare(
              "UPDATE schedule_runs SET status = 'uncertain', finished_at = ?, detail = ? WHERE id = ? AND status = 'running'",
            )
            const event = db.prepare(
              "INSERT INTO schedule_run_events (id, run_id, at, status, attempt, detail) VALUES (?, ?, ?, ?, ?, ?)",
            )
            for (const row of rows) {
              const detail = "dispatcher restarted during execution; external outcome requires operator review"
              update.run(now, detail, row.id)
              event.run(crypto.randomUUID(), row.id, now, "uncertain", row.attempts, detail)
            }
            return rows.length
          })()
        } finally {
          db.close()
        }
      },
      catch: (cause) => (cause instanceof ScheduleError ? cause : io(Paths.scheduleDbPathForHome(self.home), cause)),
    })
  }

  recordShellIntent(input: {
    readonly runID: string
    readonly scheduleID: string
    readonly jobID: string
    readonly command: string
    readonly location: string
    readonly receiptDirectory: string
  }): Effect.Effect<void, ScheduleError> {
    const self = this
    return Effect.try({
      try: () => {
        const db = self.open()
        try {
          const existing = db.query<{
            schedule_id: string
            job_id: string
            command: string
            location: string
            receipt_directory: string
          }, [string]>("SELECT schedule_id, job_id, command, location, receipt_directory FROM schedule_shell_intents WHERE run_id = ?").get(input.runID)
          if (existing) {
            const same = existing.schedule_id === input.scheduleID && existing.job_id === input.jobID && existing.command === input.command && existing.location === input.location && existing.receipt_directory === input.receiptDirectory
            if (!same) throw new ScheduleError({ reason: "invalid-input", message: `shell intent ${input.runID} conflicts with a different command, owner, or location` })
            return
          }
          db.prepare(
            "INSERT INTO schedule_shell_intents (run_id, schedule_id, job_id, command, location, receipt_directory) VALUES (?, ?, ?, ?, ?, ?)",
          ).run(input.runID, input.scheduleID, input.jobID, input.command, input.location, input.receiptDirectory)
        } finally {
          db.close()
        }
      },
      catch: (cause) => (cause instanceof ScheduleError ? cause : io(Paths.scheduleDbPathForHome(self.home), cause)),
    })
  }

  shellIntent(runID: string): Effect.Effect<{ readonly scheduleID: string; readonly jobID: string; readonly receiptDirectory: string; readonly reconciledAt?: number } | undefined, ScheduleError> {
    const self = this
    return Effect.try({
      try: () => {
        const db = self.open()
        try {
          const row = db.query<{ schedule_id: string; job_id: string; receipt_directory: string; reconciled_at: number | null }, [string]>(
            "SELECT schedule_id, job_id, receipt_directory, reconciled_at FROM schedule_shell_intents WHERE run_id = ?",
          ).get(runID)
          return row
            ? { scheduleID: row.schedule_id, jobID: row.job_id, receiptDirectory: row.receipt_directory, ...(row.reconciled_at === null ? {} : { reconciledAt: row.reconciled_at }) }
            : undefined
        } finally {
          db.close()
        }
      },
      catch: (cause) => (cause instanceof ScheduleError ? cause : io(Paths.scheduleDbPathForHome(self.home), cause)),
    })
  }

  /** Records that this uncertain shell run and job were reconciled. Does not launch again. */
  reconcileShell(runID: string, jobID: string): Effect.Effect<void, ScheduleError> {
    const self = this
    return Effect.try({
      try: () => {
        const db = self.open()
        try {
          const run = db.query<{ status: string }, [string]>("SELECT status FROM schedule_runs WHERE id = ?").get(runID)
          const intent = db.query<{ job_id: string }, [string]>("SELECT job_id FROM schedule_shell_intents WHERE run_id = ?").get(runID)
          if (!run || !intent) throw new ScheduleError({ reason: "missing", message: `shell run ${runID} does not exist` })
          if (intent.job_id !== jobID) throw new ScheduleError({ reason: "invalid-input", message: `shell run ${runID} does not match job ${jobID}` })
          if (run.status !== "uncertain") throw new ScheduleError({ reason: "invalid-input", message: `shell run ${runID} is not uncertain` })
          db.prepare("UPDATE schedule_shell_intents SET reconciled_at = ? WHERE run_id = ? AND job_id = ?").run(self.now(), runID, jobID)
        } finally {
          db.close()
        }
      },
      catch: (cause) => (cause instanceof ScheduleError ? cause : io(Paths.scheduleDbPathForHome(self.home), cause)),
    })
  }

  history(scheduleID: string, limit?: number): Effect.Effect<readonly ScheduleRun[], ScheduleError> {
    const self = this
    return Effect.try({
      try: () => {
        if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 1)) {
          throw new ScheduleError({ reason: "invalid-input", message: "limit must be a positive integer" })
        }
        const db = self.open()
        try {
          const sql =
            "SELECT id, schedule_id, started_at, finished_at, status, detail, reason_code, attempts FROM schedule_runs WHERE schedule_id = ? ORDER BY COALESCE((SELECT MAX(at) FROM schedule_run_events WHERE run_id = schedule_runs.id), started_at) DESC"
          const rows =
            limit === undefined
              ? db
                  .query<
                    {
                      id: string
                      schedule_id: string
                      started_at: number
                      finished_at: number | null
                      status: RunStatus
                      detail: string | null
                      reason_code: RunReasonCode | null
                      attempts: number
                    },
                    [string]
                  >(sql)
                  .all(scheduleID)
              : db
                  .query<
                    {
                      id: string
                      schedule_id: string
                      started_at: number
                      finished_at: number | null
                      status: RunStatus
                      detail: string | null
                      reason_code: RunReasonCode | null
                      attempts: number
                    },
                    [string, number]
                  >(`${sql} LIMIT ?`)
                  .all(scheduleID, limit)
          return rows.map((row) => {
            const events = db.query<{ at: number; status: RunStatus; attempt: number; detail: string | null; reason_code: RunReasonCode | null }, [string]>(
              "SELECT at, status, attempt, detail, reason_code FROM schedule_run_events WHERE run_id = ? ORDER BY at, id",
            ).all(row.id)
            return {
              id: row.id,
              scheduleID: row.schedule_id,
              startedAt: row.started_at,
              ...(row.finished_at === null ? {} : { finishedAt: row.finished_at }),
              status: row.status,
              attempts: row.attempts,
              ...(row.detail === null ? {} : { detail: row.detail }),
              ...(row.reason_code === null ? {} : { reasonCode: row.reason_code }),
              ...(() => {
                const receipt = db.query<{ receipt_json: string }, [string]>(
                  "SELECT receipt_json FROM schedule_v2_receipts WHERE run_id = ?",
                ).get(row.id)
                if (!receipt) return {}
                const events = db.query<{ at: number; stage: ScheduleReceiptStage }, [string]>(
                  "SELECT at, stage FROM schedule_v2_receipt_events WHERE run_id = ? ORDER BY id",
                ).all(row.id)
                return {
                  receipt: Schema.decodeUnknownSync(ScheduleReceipt)({
                    ...JSON.parse(receipt.receipt_json),
                    events,
                  }),
                }
              })(),
              events: events.map((event) => ({
                at: event.at,
                status: event.status,
                attempt: event.attempt,
                ...(event.detail === null ? {} : { detail: event.detail }),
                ...(event.reason_code === null ? {} : { reasonCode: event.reason_code }),
              })),
            }
          })
        } finally {
          db.close()
        }
      },
      catch: (cause) => (cause instanceof ScheduleError ? cause : io(Paths.scheduleDbPathForHome(self.home), cause)),
    })
  }

  /**
   * How many runs a schedule has. The history read is bounded, so the
   * consumer of the history says what the bound left out.
   */
  countRuns(scheduleID: string): Effect.Effect<number, ScheduleError> {
    const self = this
    return Effect.try({
      try: () => {
        const db = self.open()
        try {
          const row = db.query<{ total: number }, [string]>(
            "SELECT COUNT(*) AS total FROM schedule_runs WHERE schedule_id = ?",
          ).get(scheduleID)
          return row?.total ?? 0
        } finally {
          db.close()
        }
      },
      catch: (cause) => (cause instanceof ScheduleError ? cause : io(Paths.scheduleDbPathForHome(self.home), cause)),
    })
  }

  private setEnabled(name: string, enabled: boolean): Effect.Effect<ScheduleWithNextRun, ScheduleError> {
    const self = this
    return self.withDefinition(name, Effect.gen(function* () {
      const path = yield* self.pathFor(name)
      if (!(yield* self.exists(path))) return yield* new ScheduleError({ reason: "missing", path })
      const current = yield* self.read(path)
      const schedule = {
        ...current,
        enabled,
        updatedAt: Math.max(self.now(), current.updatedAt + 1),
        ...(current.target?.generation === "v2" && !enabled && current.authorizationInvalidatedAt === undefined
          ? { authorizationInvalidatedAt: Math.max(self.now(), current.updatedAt + 1) }
          : {}),
      }
      yield* self.write(path, schedule)
      return yield* self.upsert(schedule)
    }))
  }

  private upsert(schedule: Schedule, preserveNextRun = false): Effect.Effect<ScheduleWithNextRun, ScheduleError> {
    const self = this
    return Effect.try({
      try: () => {
        const db = self.open()
        try {
          const hash = fingerprint(schedule)
          const existing = db.query<{ definition_hash: string; next_run_at: number | null }, [string]>(
            "SELECT definition_hash, next_run_at FROM schedules WHERE id = ?",
          ).get(schedule.id)
          const nextRunAt = !schedule.enabled
            ? undefined
            : preserveNextRun || existing?.definition_hash === hash
              ? (existing?.next_run_at ?? undefined)
              : nextRun(schedule, self.now())
          db.prepare(
            `INSERT INTO schedules (id, name, definition_hash, enabled, next_run_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               name = excluded.name,
               definition_hash = excluded.definition_hash,
               enabled = excluded.enabled,
               next_run_at = excluded.next_run_at,
               updated_at = excluded.updated_at`,
          ).run(schedule.id, schedule.name, hash, schedule.enabled ? 1 : 0, nextRunAt ?? null, schedule.updatedAt)
          return { schedule, authorization: authorizationState(schedule), ...(nextRunAt === undefined ? {} : { nextRunAt }) }
        } finally {
          db.close()
        }
      },
      catch: (cause) => (cause instanceof ScheduleError ? cause : io(Paths.scheduleDbPathForHome(self.home), cause)),
    })
  }

  private withDefinition<A>(name: string, effect: Effect.Effect<A, ScheduleError>): Effect.Effect<A, ScheduleError> {
    return Effect.acquireUseRelease(
      Effect.promise(() => acquireDefinition(`${this.home}/${name}`)),
      () => effect,
      (release) => Effect.sync(release),
    )
  }

  private claim(schedule: Schedule, now: number): Effect.Effect<ScheduleRun | undefined, ScheduleError> {
    const self = this
    return Effect.try({
      try: () => {
        const db = self.open()
        try {
          const run = db.transaction(() => {
            const current = db.query<{ enabled: number; next_run_at: number | null }, [string]>(
              "SELECT enabled, next_run_at FROM schedules WHERE id = ?",
            ).get(schedule.id)
            if (!current?.enabled || !current.next_run_at || current.next_run_at > now) return undefined
            const active = schedule.action === "shell"
              ? db.query<{ id: string; status: string }, [string]>(
                  `SELECT schedule_runs.id, schedule_runs.status FROM schedule_runs
                   LEFT JOIN schedule_shell_intents ON schedule_shell_intents.run_id = schedule_runs.id
                   WHERE schedule_runs.schedule_id = ? AND (
                     schedule_runs.status = 'running'
                     OR (schedule_runs.status = 'uncertain' AND schedule_shell_intents.run_id IS NOT NULL AND schedule_shell_intents.reconciled_at IS NULL)
                   ) LIMIT 1`,
                ).get(schedule.id)
              : undefined
            if (active) {
              const skipped: ScheduleRun = {
                id: crypto.randomUUID(),
                scheduleID: schedule.id,
                startedAt: now,
                finishedAt: now,
                status: "skipped",
                detail: active.status === "uncertain" ? `uncertain: ${active.id}` : `overlap: ${active.id}`,
                attempts: 1,
              }
              db.prepare(
                "INSERT INTO schedule_runs (id, schedule_id, started_at, finished_at, status, detail, attempts) VALUES (?, ?, ?, ?, ?, ?, ?)",
              ).run(skipped.id, skipped.scheduleID, skipped.startedAt, skipped.finishedAt ?? null, skipped.status, skipped.detail ?? null, skipped.attempts)
              db.prepare("INSERT INTO schedule_run_events (id, run_id, at, status, attempt, detail) VALUES (?, ?, ?, ?, ?, ?)")
                .run(crypto.randomUUID(), skipped.id, now, "skipped", skipped.attempts, skipped.detail ?? null)
              db.prepare("UPDATE schedules SET last_run_at = ?, next_run_at = ? WHERE id = ?").run(
                now,
                nextRun(schedule, now) ?? null,
                schedule.id,
              )
              return skipped
            }
            const result: ScheduleRun = {
              id: crypto.randomUUID(),
              scheduleID: schedule.id,
              startedAt: now,
              status: "running",
              attempts: 1,
            }
            db.prepare("INSERT INTO schedule_runs (id, schedule_id, started_at, status, attempts) VALUES (?, ?, ?, ?, ?)").run(
              result.id,
              result.scheduleID,
              result.startedAt,
              result.status,
              result.attempts,
            )
            db.prepare("INSERT INTO schedule_run_events (id, run_id, at, status, attempt) VALUES (?, ?, ?, ?, ?)")
              .run(crypto.randomUUID(), result.id, now, "running", result.attempts)
            db.prepare("UPDATE schedules SET last_run_at = ?, next_run_at = ? WHERE id = ?").run(
              now,
              nextRun(schedule, now) ?? null,
              schedule.id,
            )
            return result
          })()
          return run
        } finally {
          db.close()
        }
      },
      catch: (cause) => (cause instanceof ScheduleError ? cause : io(Paths.scheduleDbPathForHome(self.home), cause)),
    })
  }

  private dueIDs(now: number): Effect.Effect<ReadonlySet<string>, ScheduleError> {
    const self = this
    return Effect.try({
      try: () => {
        const db = self.open()
        try {
          const rows = db
            .query<{ id: string }, [number]>("SELECT id FROM schedules WHERE enabled = 1 AND next_run_at IS NOT NULL AND next_run_at <= ?")
            .all(now)
          return new Set(rows.map((row) => row.id))
        } finally {
          db.close()
        }
      },
      catch: (cause) => io(Paths.scheduleDbPathForHome(self.home), cause),
    })
  }

  private removeIndex(id: string): Effect.Effect<void, ScheduleError> {
    const self = this
    return Effect.try({
      try: () => {
        const db = self.open()
        try {
          db.prepare("DELETE FROM schedules WHERE id = ?").run(id)
        } finally {
          db.close()
        }
      },
      catch: (cause) => io(Paths.scheduleDbPathForHome(self.home), cause),
    })
  }

  private read(path: string): Effect.Effect<Schedule, ScheduleError> {
    return Effect.tryPromise({
      try: async () => parseSchedule(await readFile(path, "utf8"), path),
      catch: (cause) => (cause instanceof ScheduleError ? cause : io(path, cause)),
    })
  }

  private write(path: string, schedule: Schedule): Effect.Effect<void, ScheduleError> {
    return Effect.tryPromise({
      try: async () => {
        await mkdir(dirname(path), { recursive: true, mode: 0o700 })
        const temporary = join(dirname(path), `.${basename(path)}.${crypto.randomUUID()}.tmp`)
        await writeFile(temporary, formatSchedule(schedule), { mode: 0o600 })
        await rename(temporary, path)
      },
      catch: (cause) => io(path, cause),
    })
  }

  private exists(path: string): Effect.Effect<boolean, ScheduleError> {
    return Effect.tryPromise({ try: () => Bun.file(path).exists(), catch: (cause) => io(path, cause) })
  }

  private pathFor(name: string): Effect.Effect<string, ScheduleError> {
    return Effect.try({
      try: () => Paths.scheduleFilePathFor(this.home, name),
      catch: (cause) => new ScheduleError({ reason: "invalid-input", message: message(cause) }),
    })
  }

  private open(): Database {
    const path = Paths.scheduleDbPathForHome(this.home)
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
    const db = new Database(path, { create: true })
    db.exec("PRAGMA journal_mode = WAL")
    db.exec(`CREATE TABLE IF NOT EXISTS schedules (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      definition_hash TEXT NOT NULL,
      enabled INTEGER NOT NULL,
      next_run_at INTEGER,
      last_run_at INTEGER,
      updated_at INTEGER NOT NULL
    )`)
    db.exec(`CREATE TABLE IF NOT EXISTS schedule_runs (
      id TEXT PRIMARY KEY,
      schedule_id TEXT NOT NULL,
      started_at INTEGER NOT NULL,
      finished_at INTEGER,
      status TEXT NOT NULL,
      detail TEXT,
      reason_code TEXT,
      attempts INTEGER NOT NULL DEFAULT 1
    )`)
    const columns = db.query<{ name: string }, []>("PRAGMA table_info(schedule_runs)").all()
    if (!columns.some((column) => column.name === "attempts")) {
      db.exec("ALTER TABLE schedule_runs ADD COLUMN attempts INTEGER NOT NULL DEFAULT 1")
    }
    if (!columns.some((column) => column.name === "reason_code")) {
      db.exec("ALTER TABLE schedule_runs ADD COLUMN reason_code TEXT")
    }
    db.exec(`CREATE TABLE IF NOT EXISTS schedule_run_events (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL,
      at INTEGER NOT NULL,
      status TEXT NOT NULL,
      attempt INTEGER NOT NULL,
      detail TEXT,
      reason_code TEXT
    )`)
    const eventColumns = db.query<{ name: string }, []>("PRAGMA table_info(schedule_run_events)").all()
    if (!eventColumns.some((column) => column.name === "reason_code")) {
      db.exec("ALTER TABLE schedule_run_events ADD COLUMN reason_code TEXT")
    }
    db.exec(`CREATE TABLE IF NOT EXISTS schedule_shell_intents (
      run_id TEXT PRIMARY KEY REFERENCES schedule_runs(id),
      schedule_id TEXT NOT NULL,
      job_id TEXT NOT NULL UNIQUE,
      command TEXT NOT NULL,
      location TEXT NOT NULL,
      receipt_directory TEXT NOT NULL,
      reconciled_at INTEGER
    )`)
    const intentColumns = db.query<{ name: string }, []>("PRAGMA table_info(schedule_shell_intents)").all()
    if (!intentColumns.some((column) => column.name === "reconciled_at")) {
      db.exec("ALTER TABLE schedule_shell_intents ADD COLUMN reconciled_at INTEGER")
    }
    db.exec(`CREATE TABLE IF NOT EXISTS schedule_v2_receipts (
      run_id TEXT PRIMARY KEY REFERENCES schedule_runs(id),
      receipt_json TEXT NOT NULL,
      payload TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    )`)
    db.exec(`CREATE TABLE IF NOT EXISTS schedule_v2_receipt_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id TEXT NOT NULL REFERENCES schedule_runs(id),
      stage TEXT NOT NULL,
      at INTEGER NOT NULL,
      receipt_json TEXT NOT NULL
    )`)
    db.exec(`CREATE TABLE IF NOT EXISTS schedule_dispatcher_lease (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      owner TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    )`)
    db.exec("CREATE INDEX IF NOT EXISTS schedule_runs_schedule_started ON schedule_runs (schedule_id, started_at DESC)")
    return db
  }
}

function buildSchedule(input: CreateInput, now: number): Schedule {
  const prompt = input.prompt?.trim() ?? ""
  if (input.action !== "shell" && !prompt) throw new ScheduleError({ reason: "invalid-input", message: "prompt must not be empty" })
  Paths.scheduleFilePathFor("/tmp", input.name)
  validateInput(input)
  const schedule: Schedule = {
    schemaVersion: SCHEDULE_SCHEMA_VERSION,
    id: crypto.randomUUID(),
    name: input.name,
    enabled: true,
    kind: input.kind,
    trigger: input.trigger,
    prompt,
    ...(input.cron ? { cron: input.cron } : {}),
    ...(input.intervalMs ? { intervalMs: input.intervalMs } : {}),
    ...(input.runAt !== undefined ? { runAt: input.runAt } : {}),
    ...(input.projectKey ? { projectKey: input.projectKey } : {}),
    ...(input.projectPath ? { projectPath: input.projectPath } : {}),
    ...(input.sessionID ? { sessionID: input.sessionID } : {}),
    ...(input.target ? { target: input.target } : {}),
    ...(input.skill ? { skill: input.skill } : {}),
    ...(input.action === "shell"
      ? {
          action: "shell" as const,
          command: input.command!.trim(),
          shell: input.shell!,
          location: input.location!,
          directory: input.directory!,
          deadlineMs: input.deadlineMs!,
        }
      : {}),
    ...(input.grants?.length ? { grants: [...input.grants] } : {}),
    createdAt: now,
    updatedAt: now,
  }
  if (schedule.grants?.length) return { ...schedule, approvalFingerprint: authorizationFingerprint(schedule) }
  return schedule
}

function parseSchedule(markdown: string, path: string): Schedule {
  const match = markdown.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
  if (!match) throw new ScheduleError({ reason: "corrupt-definition", path, message: "expected YAML frontmatter delimited by ---" })
  const lines = match[1].split("\n")
  const seen = new Set<string>()
  const supportedFields = new Set([
    "schema_version", "id", "name", "enabled", "kind", "trigger", "cron", "interval_ms", "run_at",
    "project_key", "project_path", "session_id", "target", "skill", "grants", "approval_fingerprint",
    "action", "command", "shell", "location", "directory", "deadline_ms", "directory_identity",
    "authorization_invalidated_at", "created_at", "updated_at",
  ])
  const values = Object.fromEntries(
    lines
      .filter(Boolean)
      .map((line) => {
        const separator = line.indexOf(": ")
        if (separator < 1) throw new ScheduleError({ reason: "corrupt-definition", path, message: `invalid frontmatter line: ${line}` })
        const key = line.slice(0, separator)
        if (!supportedFields.has(key)) throw new ScheduleError({ reason: "corrupt-definition", path, message: `unsupported schedule field: ${key}` })
        if (seen.has(key)) throw new ScheduleError({ reason: "corrupt-definition", path, message: `duplicate schedule field: ${key}` })
        seen.add(key)
        const value = line.slice(separator + 2)
        try {
          return [key, JSON.parse(value)]
        } catch (cause) {
          throw new ScheduleError({ reason: "corrupt-definition", path, message: `invalid ${key}: ${message(cause)}` })
        }
      }),
  ) as Record<string, unknown>
  let schedule: Schedule
  try {
    schedule = Schema.decodeUnknownSync(Schedule)({
    schemaVersion: values["schema_version"] as typeof SCHEDULE_SCHEMA_VERSION,
    id: values["id"] as string,
    name: values["name"] as string,
    enabled: values["enabled"] as boolean,
    kind: values["kind"] as ScheduleKind,
    trigger: values["trigger"] as TriggerKind,
    prompt: match[2].trim(),
    ...(values["action"] === undefined ? {} : { action: values["action"] as Schedule["action"] }),
    ...(values["command"] === undefined ? {} : { command: values["command"] as string }),
    ...(values["shell"] === undefined ? {} : { shell: values["shell"] as string }),
    ...(values["location"] === undefined ? {} : { location: values["location"] as string }),
    ...(values["directory"] === undefined ? {} : { directory: values["directory"] as string }),
    ...(values["deadline_ms"] === undefined ? {} : { deadlineMs: values["deadline_ms"] as number }),
    ...(values["directory_identity"] === undefined ? {} : { directoryIdentity: values["directory_identity"] as string }),
    ...(values["cron"] === undefined ? {} : { cron: values["cron"] as string }),
    ...(values["interval_ms"] === undefined ? {} : { intervalMs: values["interval_ms"] as number }),
    ...(values["run_at"] === undefined ? {} : { runAt: values["run_at"] as number }),
    ...(values["project_key"] === undefined ? {} : { projectKey: values["project_key"] as string }),
    ...(values["project_path"] === undefined ? {} : { projectPath: values["project_path"] as string }),
    ...(values["session_id"] === undefined ? {} : { sessionID: values["session_id"] as string }),
    ...(values["target"] === undefined ? {} : { target: values["target"] as Schedule["target"] }),
    ...(values["skill"] === undefined ? {} : { skill: values["skill"] as string }),
    ...(values["grants"] === undefined ? {} : { grants: values["grants"] as Schedule["grants"] }),
    ...(values["approval_fingerprint"] === undefined ? {} : { approvalFingerprint: values["approval_fingerprint"] as string }),
    ...(values["authorization_invalidated_at"] === undefined ? {} : { authorizationInvalidatedAt: values["authorization_invalidated_at"] as number }),
    createdAt: values["created_at"] as number,
    updatedAt: values["updated_at"] as number,
    })
  } catch (cause) {
    throw new ScheduleError({ reason: "corrupt-definition", path, message: message(cause) })
  }
  validateSchedule(schedule, path)
  return schedule
}

function formatSchedule(schedule: Schedule): string {
  const fields = [
    ["schema_version", schedule.schemaVersion],
    ["id", schedule.id],
    ["name", schedule.name],
    ["enabled", schedule.enabled],
    ["kind", schedule.kind],
    ["trigger", schedule.trigger],
    ...(schedule.action === undefined ? [] : [["action", schedule.action]]),
    ...(schedule.command === undefined ? [] : [["command", schedule.command]]),
    ...(schedule.shell === undefined ? [] : [["shell", schedule.shell]]),
    ...(schedule.location === undefined ? [] : [["location", schedule.location]]),
    ...(schedule.directory === undefined ? [] : [["directory", schedule.directory]]),
    ...(schedule.deadlineMs === undefined ? [] : [["deadline_ms", schedule.deadlineMs]]),
    ...(schedule.directoryIdentity === undefined ? [] : [["directory_identity", schedule.directoryIdentity]]),
    ...(schedule.cron === undefined ? [] : [["cron", schedule.cron]]),
    ...(schedule.intervalMs === undefined ? [] : [["interval_ms", schedule.intervalMs]]),
    ...(schedule.runAt === undefined ? [] : [["run_at", schedule.runAt]]),
    ...(schedule.projectKey === undefined ? [] : [["project_key", schedule.projectKey]]),
    ...(schedule.projectPath === undefined ? [] : [["project_path", schedule.projectPath]]),
    ...(schedule.sessionID === undefined ? [] : [["session_id", schedule.sessionID]]),
    ...(schedule.target === undefined ? [] : [["target", schedule.target]]),
    ...(schedule.authorizationInvalidatedAt === undefined ? [] : [["authorization_invalidated_at", schedule.authorizationInvalidatedAt]]),
    ...(schedule.skill === undefined ? [] : [["skill", schedule.skill]]),
    ...(schedule.grants === undefined ? [] : [["grants", schedule.grants]]),
    ...(schedule.approvalFingerprint === undefined ? [] : [["approval_fingerprint", schedule.approvalFingerprint]]),
    ["created_at", schedule.createdAt],
    ["updated_at", schedule.updatedAt],
  ] as const
  return `---\n${fields.map(([key, value]) => `${key}: ${JSON.stringify(value)}`).join("\n")}\n---\n${schedule.prompt}\n`
}

function validateInput(input: CreateInput): void {
  validateSchedule({
    schemaVersion: SCHEDULE_SCHEMA_VERSION,
    id: "validation",
    name: input.name,
    enabled: true,
    kind: input.kind,
    trigger: input.trigger,
    prompt: input.prompt ?? "",
    ...(input.cron === undefined ? {} : { cron: input.cron }),
    ...(input.intervalMs === undefined ? {} : { intervalMs: input.intervalMs }),
    ...(input.runAt === undefined ? {} : { runAt: input.runAt }),
    ...(input.projectKey === undefined ? {} : { projectKey: input.projectKey }),
    ...(input.projectPath === undefined ? {} : { projectPath: input.projectPath }),
    ...(input.sessionID === undefined ? {} : { sessionID: input.sessionID }),
    ...(input.target === undefined ? {} : { target: input.target }),
    ...(input.skill === undefined ? {} : { skill: input.skill }),
    ...(input.action === undefined ? {} : { action: input.action }),
    ...(input.command === undefined ? {} : { command: input.command }),
    ...(input.shell === undefined ? {} : { shell: input.shell }),
    ...(input.location === undefined ? {} : { location: input.location }),
    ...(input.directory === undefined ? {} : { directory: input.directory }),
    ...(input.deadlineMs === undefined ? {} : { deadlineMs: input.deadlineMs }),
    ...(input.grants === undefined ? {} : { grants: input.grants }),
    createdAt: 0,
    updatedAt: 0,
  })
}

function validateSchedule(schedule: Schedule, path?: string): void {
  if (schedule.schemaVersion !== SCHEDULE_SCHEMA_VERSION) invalid(path, "unsupported schema version")
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(schedule.name)) invalid(path, "name must be a lowercase slug up to 63 characters")
  if (!schedule.id) invalid(path, "id must not be empty")
  if (schedule.action === "shell") validateShell(schedule, path)
  if (schedule.action !== "shell" && !schedule.prompt.trim()) invalid(path, "id and prompt must not be empty")
  if (schedule.action !== "shell" && (shellFields(schedule).length || schedule.directoryIdentity !== undefined)) {
    invalid(path, `prompt schedules cannot include ${[...shellFields(schedule), ...(schedule.directoryIdentity === undefined ? [] : ["directory_identity"])].join(", ")}`)
  }
  if (!["cron", "interval", "once"].includes(schedule.kind)) invalid(path, "unknown schedule kind")
  if (!["wake_session", "run_skill", "notify_only", "fixed_shell"].includes(schedule.trigger)) invalid(path, "unknown trigger kind")
  if (schedule.trigger === "fixed_shell" && schedule.action !== "shell") invalid(path, "fixed_shell requires a shell action")
  if (schedule.kind === "cron") {
    if (!schedule.cron) invalid(path, "cron schedules require cron")
    validateCron(schedule.cron)
  }
  if (
    Number(schedule.cron !== undefined) +
      Number(schedule.intervalMs !== undefined) +
      Number(schedule.runAt !== undefined) !==
    1
  ) {
    invalid(path, "exactly one timing field is required")
  }
  if (schedule.kind !== "cron" && schedule.cron !== undefined) invalid(path, "cron is only valid for cron schedules")
  if (schedule.kind !== "interval" && schedule.intervalMs !== undefined)
    invalid(path, "interval_ms is only valid for interval schedules")
  if (schedule.kind !== "once" && schedule.runAt !== undefined) invalid(path, "run_at is only valid for once schedules")
  if (schedule.kind === "interval" && (schedule.intervalMs === undefined || schedule.intervalMs < 60_000)) {
    invalid(path, "interval schedules require interval_ms of at least 60000")
  }
  if (schedule.kind === "once" && (schedule.runAt === undefined || schedule.runAt < 0)) invalid(path, "once schedules require run_at")
  if (schedule.trigger === "wake_session" && !schedule.sessionID && !schedule.target) invalid(path, "wake_session requires a session target")
  if (schedule.target) {
    if (schedule.trigger !== "wake_session") invalid(path, "explicit session targets require wake_session")
    if (schedule.target.generation === "v2") {
      if (schedule.sessionID || schedule.projectKey || schedule.projectPath)
        invalid(path, "V2 target cannot be combined with legacy session or project fields")
      if (!schedule.target.projectPath.startsWith("/")) invalid(path, "V2 target projectPath must be canonical and absolute")
    } else if (!schedule.sessionID || schedule.sessionID !== schedule.target.sessionID) {
      invalid(path, "target session conflicts with legacy session_id")
    }
  }
  if (schedule.trigger === "run_skill" && !schedule.skill) invalid(path, "run_skill requires skill")
  if (schedule.grants) validateGrants(schedule.grants, path)
}

function validateShell(schedule: Schedule, path?: string): void {
  if (schedule.trigger !== "fixed_shell") invalid(path, "shell action requires trigger fixed_shell")
  if ((schedule.prompt ?? "").trim()) invalid(path, "fixed shell cannot include a prompt")
  if (schedule.sessionID || schedule.target || schedule.skill) invalid(path, "fixed shell cannot include a session, target, or skill")
  const command = schedule.command?.trim() ?? ""
  if (!command || command.includes("\0")) invalid(path, "shell command must not be empty")
  if (schedule.command !== command) invalid(path, "shell command must not have surrounding whitespace")
  if (!schedule.shell || !/^\/(?:[^/\s]+\/)*[^/\s]+$/.test(schedule.shell)) invalid(path, "shell must be an absolute path")
  if (!schedule.location?.trim() || /[\r\n]/.test(schedule.location)) invalid(path, "location must be a single line")
  if (!schedule.projectKey || !schedule.projectPath || !canonicalAbsolute(schedule.projectPath)) {
    invalid(path, "shell action requires a project key and a canonical project path")
  }
  if (!schedule.directory || !canonicalAbsolute(schedule.directory)) invalid(path, "directory must be a canonical absolute path")
  if (
    schedule.deadlineMs === undefined ||
    !Number.isInteger(schedule.deadlineMs) ||
    schedule.deadlineMs < 1 ||
    schedule.deadlineMs > 30 * 60 * 1000
  ) {
    invalid(path, "deadline_ms must be from 1 to 1800000")
  }
  if (schedule.directoryIdentity !== undefined && !/^[0-9]+:[0-9]+$/.test(schedule.directoryIdentity)) {
    invalid(path, "directory_identity must be device:inode")
  }
}

function shellFields(schedule: Schedule): string[] {
  return [
    ...(schedule.command === undefined ? [] : ["command"]),
    ...(schedule.shell === undefined ? [] : ["shell"]),
    ...(schedule.location === undefined ? [] : ["location"]),
    ...(schedule.directory === undefined ? [] : ["directory"]),
    ...(schedule.deadlineMs === undefined ? [] : ["deadline_ms"]),
  ]
}

function canonicalAbsolute(value: string): boolean {
  if (!value.startsWith("/") || value.includes("\0")) return false
  if (value.length > 1 && value.endsWith("/")) return false
  return value.split("/").every((part, index) => index === 0 || (part !== "" && part !== "." && part !== ".."))
}

export interface ShellRevision {
  readonly command: string
  readonly shell: string
  readonly projectKey: string
  readonly projectPath: string
  readonly location: string
  readonly directory: string
  readonly deadlineMs: number
}

async function observeDirectory(directory: string): Promise<string> {
  const info = await stat(directory)
  if (!info.isDirectory()) throw new ScheduleError({ reason: "invalid-input", message: "directory must be an existing directory" })
  return `${info.dev}:${info.ino}`
}

function validateGrants(grants: readonly { permission: string; pattern: string }[], path?: string) {
  if (grants.length > 20) invalid(path, "at most 20 schedule grants are allowed")
  if (grants.some((grant) => /[*?]/.test(grant.permission))) {
    invalid(path, "schedule grants require an exact permission name; permission wildcards are not allowed")
  }
  if (grants.some((grant) =>
    grant.permission === "docker.run" ||
    grant.permission === "system.shutdown" ||
    grant.permission === "goal.edit" ||
    grant.permission.startsWith("service.") ||
    grant.permission.startsWith("experimental.positronic.mcp.") ||
    grant.permission.startsWith("experimental.positronic.skill."),
  )) {
    invalid(path, "operator-only capabilities cannot be preapproved by a schedule")
  }
  const keys = new Set<string>()
  for (const grant of grants) {
    const key = `${grant.permission}\0${grant.pattern}`
    if (keys.has(key)) invalid(path, "duplicate schedule grant")
    keys.add(key)
  }
  return grants
}

function nextRun(schedule: Schedule, after: number): number | undefined {
  if (!schedule.enabled) return undefined
  if (schedule.kind === "cron") return nextCronAt(schedule.cron!, after)
  if (schedule.kind === "interval") return after + schedule.intervalMs!
  return schedule.runAt! > after ? schedule.runAt : undefined
}

function fingerprint(schedule: Schedule): string {
  const hash = new Bun.CryptoHasher("sha256")
  hash.update(canonicalJSON(schedule))
  return hash.digest("hex")
}

function canonicalJSON(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJSON).join(",")}]`
  if (value && typeof value === "object") {
    return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${canonicalJSON(item)}`).join(",")}}`
  }
  return JSON.stringify(value) ?? "undefined"
}

function sameReceiptIdentity(left: ScheduleReceipt, right: ScheduleReceipt): boolean {
  return left.scheduleID === right.scheduleID && left.runID === right.runID && left.occurrenceAt === right.occurrenceAt &&
    left.action === right.action && left.generation === right.generation && left.revision === right.revision &&
    left.authorizationScope === right.authorizationScope && left.sessionID === right.sessionID &&
    left.sessionDirectory === right.sessionDirectory &&
    left.projectKey === right.projectKey && left.projectPath === right.projectPath &&
    left.placementRevision === right.placementRevision && left.messageID === right.messageID &&
    left.delivery === right.delivery && left.payloadHash === right.payloadHash
}

function validReceiptTransition(from: ScheduleReceiptStage, to: ScheduleReceiptStage): boolean {
  const terminal = new Set<ScheduleReceiptStage>(["succeeded", "blocked", "skipped", "cancelled", "failed", "uncertain"])
  if (terminal.has(from) || from === to) return false
  if (to === "uncertain") return from === "admitted" || from === "promoted" || from === "running"
  if (to === "blocked" || to === "skipped" || to === "cancelled" || to === "failed") return true
  return (from === "intent-recorded" && to === "admitted") ||
    (from === "admitted" && to === "promoted") ||
    (from === "promoted" && to === "running") ||
    (from === "running" && to === "succeeded")
}

function invalid(path: string | undefined, message: string): never {
  throw new ScheduleError({ reason: path ? "corrupt-definition" : "invalid-input", ...(path ? { path } : {}), message })
}

function io(path: string, cause: unknown): ScheduleError {
  return new ScheduleError({ reason: "io", path, message: message(cause) })
}

function message(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

export * as Store from "./store"
