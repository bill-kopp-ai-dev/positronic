import { createHmac, randomBytes, timingSafeEqual } from "node:crypto"
import { lstat, mkdir, open, readFile, readdir, rename, statfs, unlink } from "node:fs/promises"
import { dirname, join, relative, resolve, sep } from "node:path"
import { Effect, Schema, Semaphore } from "effect"
import { FileLock } from "@positronic/platform/file-lock"
import { Note } from "./note"
import { Okf } from "./okf"
import { NoteIndex } from "./note-index"
import { Maintenance } from "./maintenance"
import { JournalQuality } from "./quality"
import { JournalDisk } from "./disk"
import { Paths } from "./paths"
import { JournalSource } from "./source"
import { JournalPause } from "./pause"
import { fingerprint } from "./schema"

interface Record {
  noteId: string
  path: string
  revision: string
  sessionID: string
  principalID: string
  protected: boolean
  archived: boolean
  createdAt: number
  version: number
  maintenance?: Maintenance.Operational
}
interface Operation {
  id: string
  requestId: string
  fingerprint: string
  principalID: string
  expiresAt: number
  kind: "append" | "update" | "archive" | "maintenance" | "restore"
  before?: Record
  after: Record
  document?: string
  maintenanceOnly?: boolean
  maintenanceEvent?: Maintenance.Event
  reason: string
  reservedBytes: number
  result: Note.Mutation
}
interface State {
  version: 1
  bundleId: string
  key: string
  createdAt: number
  lastEntryAt: number
  generation: number
  notes: Record[]
  operations: Operation[]
  maintenanceEvents?: Maintenance.Event[]
  maintenanceEventSummaries?: Maintenance.EventSummary[]
}
export interface Options {
  readonly home: string
  readonly diskPolicy?: Partial<JournalDisk.Policy>
  readonly enabled?: () => boolean
  readonly now?: () => number
  readonly fault?: (point: "intent" | "publish" | "state" | "index") => void
}
const missing = (cause: unknown) => !!cause && typeof cause === "object" && "code" in cause && cause.code === "ENOENT"
const status = { index: "pending", memory: "pending" } as const
function sixMonthCutoff(now: number): number {
  const cutoff = new Date(now)
  const day = cutoff.getUTCDate()
  cutoff.setUTCDate(1)
  cutoff.setUTCMonth(cutoff.getUTCMonth() - 6)
  const finalDay = new Date(Date.UTC(cutoff.getUTCFullYear(), cutoff.getUTCMonth() + 1, 0)).getUTCDate()
  cutoff.setUTCDate(Math.min(day, finalDay))
  return cutoff.getTime()
}
const StoredRecord = Schema.Struct({
  noteId: Note.ID,
  path: Schema.String,
  revision: Note.Revision,
  sessionID: Note.Text,
  principalID: Note.Text,
  protected: Schema.Boolean,
  archived: Schema.Boolean,
  createdAt: Schema.Number,
  version: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(1)),
  maintenance: Schema.optional(Maintenance.Operational),
})
const StoredOperation = Schema.Struct({
  id: Note.ID,
  requestId: Note.RequestID,
  fingerprint: Note.Revision,
  principalID: Note.Text,
  expiresAt: Schema.Number,
  kind: Schema.Literals(["append", "update", "archive", "maintenance", "restore"]),
  before: Schema.optional(StoredRecord),
  after: StoredRecord,
  document: Schema.optional(Schema.String),
  maintenanceOnly: Schema.optional(Schema.Boolean),
  maintenanceEvent: Schema.optional(Maintenance.Event),
  reason: Note.Text,
  reservedBytes: Schema.Number.check(
    Schema.isGreaterThanOrEqualTo(0),
    Schema.isLessThanOrEqualTo(Note.LIMITS.totalBytes),
  ),
  result: Note.Mutation,
})
const StoredState = Schema.Struct({
  version: Schema.Literal(Note.STATE_VERSION),
  bundleId: Note.Text,
  key: Note.Key,
  createdAt: Schema.Number,
  lastEntryAt: Schema.Number,
  generation: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0)),
  notes: Schema.Array(StoredRecord).check(Schema.isMaxLength(Note.LIMITS.notes)),
  operations: Schema.Array(StoredOperation).check(Schema.isMaxLength(Note.LIMITS.operations)),
  maintenanceEvents: Schema.optional(Schema.Array(Maintenance.Event).check(Schema.isMaxLength(Maintenance.EVENT_LIMIT))),
  maintenanceEventSummaries: Schema.optional(
    Schema.Array(Maintenance.EventSummary).check(Schema.isMaxLength(Maintenance.EVENT_SUMMARY_LIMIT)),
  ),
})

function validateMaintenanceDates(state: {
  notes: readonly { maintenance?: Maintenance.Operational }[]
  maintenanceEvents?: readonly Maintenance.Event[]
  maintenanceEventSummaries?: readonly Maintenance.EventSummary[]
}): void {
  for (const record of state.notes)
    for (const at of [record.maintenance?.last_used_at, record.maintenance?.last_reinforced_at])
      if (at !== undefined && !Okf.validDate(at)) throw Note.fail("corrupt", "state-maintenance-date")
  for (const event of state.maintenanceEvents ?? [])
    if (!Okf.validDate(event.at)) throw Note.fail("corrupt", "state-maintenance-date")
  for (const summary of state.maintenanceEventSummaries ?? [])
    if (!Okf.validDate(summary.first_at) || !Okf.validDate(summary.last_event.at))
      throw Note.fail("corrupt", "state-maintenance-date")
}

async function optional(path: string): Promise<Buffer | undefined> {
  return readFile(path).catch((cause: unknown) => {
    if (missing(cause)) return undefined
    throw cause
  })
}

// No symlink component is accepted, including parent directories of configured HOME.
async function confined(path: string, directory = false): Promise<void> {
  const absolute = resolve(path)
  const parts = absolute.split(sep).filter(Boolean)
  for (let i = 0; i < parts.length; i++) {
    const current = sep + parts.slice(0, i + 1).join(sep)
    const info = await lstat(current).catch((cause: unknown) => {
      if (missing(cause)) return undefined
      throw cause
    })
    if (info?.isSymbolicLink() || (info && i < parts.length - 1 && !info.isDirectory()))
      throw Note.fail("conflict", "unsafe-path")
    if (!info && (i < parts.length - 1 || directory))
      await mkdir(current, { mode: 0o700 }).catch(async (cause: unknown) => {
        if (
          !(
            cause &&
            typeof cause === "object" &&
            "code" in cause &&
            cause.code === "EEXIST" &&
            (await lstat(current)).isDirectory()
          )
        )
          throw cause
      })
    if (info && i === parts.length - 1 && directory && !info.isDirectory()) throw Note.fail("conflict", "unsafe-path")
  }
}

async function syncDirectory(path: string): Promise<void> {
  const file = await open(path, "r")
  await file.sync().finally(() => file.close())
}

async function atomic(
  path: string,
  contents: string,
  token: string = crypto.randomUUID(),
  published?: () => void,
  authorize?: () => Promise<void>,
): Promise<void> {
  await confined(dirname(path), true)
  await confined(path)
  const temporary = `${path}.${token}.tmp`
  const file = await open(temporary, "wx", 0o600)
  await file
    .writeFile(contents, "utf8")
    .then(() => file.sync())
    .finally(() => file.close())
  await authorize?.()
  await rename(temporary, path)
  published?.()
  await syncDirectory(dirname(path))
}

async function bytes(path: string, budget = { remaining: 16384 }): Promise<number> {
  if (--budget.remaining < 0) throw Note.fail("journal-full", "inventory-limit")
  const info = await lstat(path).catch((cause: unknown) => {
    if (missing(cause)) return undefined
    throw cause
  })
  if (!info) return 0
  if (info.isSymbolicLink()) throw Note.fail("conflict", "unsafe-path")
  if (!info.isDirectory()) return info.size
  const sizes = []
  for (const name of await readdir(path)) sizes.push(await bytes(join(path, name), budget))
  return sizes.reduce((a, b) => a + b, 0)
}

export class BundleJournalStore {
  private readonly semaphore = Semaphore.makeUnsafe(1)
  private readonly now: () => number
  readonly home: string
  private readonly diskPolicy: JournalDisk.Policy
  constructor(private readonly options: Options) {
    this.diskPolicy = JournalDisk.policy(options.diskPolicy)
    this.home = resolve(options.home)
    this.now = options.now ?? Date.now
  }

  private run<A>(work: () => Promise<A>, principal?: Note.Principal): Effect.Effect<A, Note.Error> {
    if (!(this.options.enabled?.() ?? process.env.POSITRONIC_JOURNAL_OKF === "1"))
      return Effect.fail(Note.fail("disabled", "journal-disabled"))
    return this.semaphore.withPermits(1)(
      Effect.tryPromise({
        try: () => confined(join(this.home, "journal-state"), true),
        catch: () => Note.fail("io"),
      }).pipe(
        Effect.andThen(
          Effect.tryPromise({
            try: async () => {
              const info = await lstat(join(this.home, "journal-state"))
              if ((info.mode & 0o077) !== 0 || info.uid !== process.getuid?.())
                throw Note.fail("corrupt", "state-ownership")
            },
            catch: (cause) => (cause instanceof Note.Error ? cause : Note.fail("io")),
          }),
        ),
        Effect.andThen(
          FileLock.withLock(
            join(this.home, "journal-state"),
            ".write-lock",
            // Promise filesystem work continues after HTTP cancellation. Keep the
            // lock until it settles so another writer cannot race its publication.
            Effect.tryPromise({
              try: async () => {
                if (principal) await this.revalidate(principal)
                const result = await work()
                if (principal) await this.revalidate(principal)
                return result
              },
              catch: (cause) =>
                cause instanceof Note.Error
                  ? cause
                  : cause && typeof cause === "object" && "_tag" in cause && cause._tag === "SchemaError"
                    ? Note.fail("invalid-input")
                    : Note.fail("io"),
            }).pipe(Effect.uninterruptible),
          ),
        ),
        Effect.mapError((cause) =>
          cause instanceof Note.Error
            ? cause
            : cause.reason === "busy"
              ? Note.fail("conflict", "journal-busy")
              : Note.fail("io", "storage-lock-unavailable"),
        ),
      ),
    )
  }

  private async revalidate(principal: Note.Principal): Promise<void> {
    if (principal.invoker === "runtime" && (!principal.delegation || !principal.revalidate))
      throw Note.fail("forbidden", "delegation-required")
    if (principal.delegation && principal.invoker !== "runtime") throw Note.fail("forbidden", "runtime-delegation-only")
    if (principal.revalidate && !(await principal.revalidate())) throw Note.fail("forbidden", "authorization-changed")
  }

  private async reserved(): Promise<number> {
    const root = join(this.home, "journal-state")
    let total = 0
    for (const entry of await readdir(root, { withFileTypes: true })) {
      if (!entry.isDirectory() || !/^[A-Za-z0-9_-]{1,128}$/.test(entry.name)) continue
      const path = join(root, entry.name, "state.json")
      await confined(path)
      const info = await lstat(path).catch((cause: unknown) => {
        if (!missing(cause)) throw cause
      })
      if (!info) continue
      if (
        !info.isFile() ||
        info.size > Note.LIMITS.bundleBytes ||
        (info.mode & 0o077) !== 0 ||
        info.uid !== process.getuid?.()
      )
        throw Note.fail("corrupt", "state-ownership")
      const state = await Promise.resolve()
        .then(async () => Schema.decodeUnknownSync(StoredState)(JSON.parse(await readFile(path, "utf8"))))
        .catch(() => {
          throw Note.fail("corrupt", "state-invalid")
        })
      if (state.key !== entry.name) throw Note.fail("corrupt", "state-invalid")
      validateMaintenanceDates(state)
      total += state.operations.reduce((sum, operation) => sum + operation.reservedBytes, 0)
    }
    return total
  }

  private statePath(target: Note.Target) {
    return join(Paths.operationalPath(this.home, target.key), "state.json")
  }
  private indexPath(target: Note.Target) {
    return Paths.noteIndexPath(this.home, target.key, target.projectRoot)
  }
  private file(target: Note.Target, path: string) {
    const root = Paths.bundlePath(this.home, target.key)
    const result = resolve(root, path)
    if (
      relative(root, result).startsWith("..") ||
      !/^(?:notes|_archive\/\d{6})\/[A-Za-z0-9][A-Za-z0-9_-]{0,127}\.md$/.test(path)
    )
      throw Note.fail("corrupt", "note-mapping")
    const noteId = path.slice(path.lastIndexOf("/") + 1, -3)
    return path.startsWith("notes/")
      ? Paths.notePath(this.home, target.key, noteId)
      : Paths.archivePath(this.home, target.key, noteId, path.split("/")[1])
  }
  private async persist(target: Note.Target, state: State) {
    await atomic(this.statePath(target), JSON.stringify(state))
  }
  private async load(target: Note.Target): Promise<State> {
    Schema.decodeUnknownSync(Note.Key)(target.key)
    await confined(Paths.bundlePath(this.home, target.key), true)
    await confined(this.statePath(target))
    const legacyPath = join(Paths.bundlePath(this.home, target.key), "JOURNAL.md")
    await confined(legacyPath)
    if (await optional(legacyPath)) throw Note.fail("legacy-journal", "legacy-conversion-required")
    const metadata = await lstat(this.statePath(target)).catch((cause: unknown) => {
      if (!missing(cause)) throw cause
    })
    if (
      metadata &&
      (!metadata.isFile() ||
        metadata.size > Note.LIMITS.bundleBytes ||
        (metadata.mode & 0o077) !== 0 ||
        metadata.uid !== process.getuid?.())
    )
      throw Note.fail("corrupt", "state-ownership")
    const raw = await optional(this.statePath(target))
    if (!raw) {
      // Files without a server-owned registry never become implicitly readable.
      const children = await readdir(Paths.bundlePath(this.home, target.key))
      if (children.length) throw Note.fail("conflict", "unregistered-bundle")
      return {
        version: Note.STATE_VERSION,
        bundleId: "",
        key: target.key,
        createdAt: 0,
        lastEntryAt: 0,
        generation: 0,
        notes: [],
        operations: [],
      }
    }
    const decoded = await Promise.resolve()
      .then(() => Schema.decodeUnknownSync(StoredState)(JSON.parse(raw.toString("utf8"))))
      .catch(() => {
        throw Note.fail("corrupt", "state-invalid")
      })
    const state = structuredClone(decoded) as State
    validateMaintenanceDates(state)
    if (state.key !== target.key || new Set(state.notes.map((note) => note.noteId)).size !== state.notes.length)
      throw Note.fail("corrupt", "state-invalid")
    for (const record of state.notes) this.file(target, record.path)
    let recovered = false
    for (const operation of state.operations.filter((item) => item.result.state === "prepared")) {
      const current = await this.document(target, operation.after.path).catch((cause: unknown) => {
        if (cause instanceof Note.Error && cause.reason === "not-found") return undefined
        throw cause
      })
      const published =
        !operation.maintenanceOnly &&
        current !== undefined &&
        fingerprint(current) === operation.after.revision &&
        ((operation.kind !== "archive" && operation.kind !== "restore") ||
          !(await optional(this.file(target, operation.before!.path))))
      if (operation.kind === "archive" && current !== undefined && !published)
        throw Note.fail("conflict", "recovery-divergence")
      if (published) {
        state.notes = [...state.notes.filter((item) => item.noteId !== operation.after.noteId), operation.after]
        if (operation.maintenanceEvent) {
          const accumulated = Maintenance.appendEvent(
            state.maintenanceEvents,
            state.maintenanceEventSummaries,
            operation.maintenanceEvent,
          )
          state.maintenanceEvents = accumulated.events
          state.maintenanceEventSummaries = accumulated.summaries
        }
        state.generation++
        if (operation.kind === "append") {
          const metadata = Okf.parse(current!).metadata
          const at = (metadata.generated as Okf.Metadata | undefined)?.at
          const lastEntryAt = typeof at === "string" ? Date.parse(at) : Number.NaN
          state.lastEntryAt = Number.isFinite(lastEntryAt) ? lastEntryAt : 0
        }
        operation.result = {
          ...operation.result,
          committed: true,
          state: "committed",
          operationalRevision: operation.after.version,
        }
      } else {
        if (current !== undefined && (!operation.before || fingerprint(current) !== operation.before.revision))
          throw Note.fail("conflict", "recovery-divergence")
        operation.result = { ...operation.result, state: "interrupted", committed: false }
        operation.reservedBytes = 0
      }
      delete operation.document
      const temporary = `${this.file(target, operation.after.path)}.${operation.id}.tmp`
      await confined(temporary)
      await unlink(temporary).catch((cause: unknown) => {
        if (!missing(cause)) throw cause
      })
      recovered = true
    }
    if (recovered) await this.persist(target, state)
    await confined(this.indexPath(target))
    const projection = await Promise.resolve()
      .then(() => NoteIndex.read(this.indexPath(target), state.bundleId))
      .catch(() => undefined)
    const stale =
      !projection ||
      projection.length !== state.notes.length ||
      state.notes.some(
        (record) =>
          !projection.some(
            (item) =>
              item.noteId === record.noteId &&
              item.revision === record.revision &&
              item.document &&
              fingerprint(item.document) === record.revision &&
              item.content === Okf.parse(item.document).body &&
              item.conceptId === record.path.slice(0, -3),
          ),
      )
    if (
      stale ||
      state.operations.some(
        (operation) => operation.result.committed && operation.result.projectionStatus.index === "pending",
      )
    )
      await this.reindex(target, state)
        .then(async () => {
          for (const operation of state.operations)
            if (operation.result.committed) {
              operation.result = { ...operation.result, projectionStatus: { index: "current", memory: "pending" } }
              operation.reservedBytes = 0
            }
          await this.persist(target, state)
        })
        .catch(() => undefined)
    return state
  }

  private async document(target: Note.Target, path: string): Promise<string> {
    const file = this.file(target, path)
    await confined(file)
    const info = await lstat(file).catch((cause: unknown) => {
      if (!missing(cause)) throw cause
    })
    if (!info) throw Note.fail("not-found")
    if (!info.isFile() || info.size > Note.LIMITS.documentBytes) throw Note.fail("conflict", "external-divergence")
    return new TextDecoder("utf-8", { fatal: true }).decode(await readFile(file))
  }
  private permits(record: Record, principal: Note.Principal) {
    return (
      principal.read &&
      principal.provenance &&
      (principal.invoker === "operator" || record.sessionID === principal.sessionID)
    )
  }
  private async accepted(target: Note.Target, record: Record) {
    const document = await this.document(target, record.path)
    if (fingerprint(document) !== record.revision) throw Note.fail("conflict", "external-divergence")
    const parsed = Okf.parse(document)
    const metadata = parsed.metadata
    const summary: Note.Summary = {
      noteId: record.noteId,
      conceptId: record.path.slice(0, -3),
      documentRevision: record.revision,
      type: String(metadata.type),
      title: String(metadata.title ?? record.noteId),
      description: String(metadata.description ?? ""),
      tags: (metadata.tags ?? []) as string[],
      generatedAt: String((metadata.generated as Okf.Metadata | undefined)?.at ?? ""),
      status: (metadata.status ?? "stable") as Note.Summary["status"],
      lifecycle: (metadata.lifecycle ?? "active") as Note.Summary["lifecycle"],
      protected: record.protected,
      archived: record.archived,
      pendingReview:
        Array.isArray(metadata.review) &&
        metadata.review.some(
          (item) =>
            item &&
            typeof item === "object" &&
            !Array.isArray(item) &&
            Maintenance.blocksRecall(Schema.decodeUnknownSync(Maintenance.Review)(item)),
        ),
    }
    return { document, body: parsed.body, metadata, summary }
  }
  private record(state: State, noteId: string, principal: Note.Principal): Record {
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(noteId)) throw Note.fail("invalid-input", "note-id")
    const record = state.notes.find((item) => item.noteId === noteId)
    if (!record || !this.permits(record, principal)) throw Note.fail("not-found")
    return record
  }

  request(target: Note.Target, principal: Note.Principal) {
    return this.run(async () => {
      if (
        !principal.append &&
        !principal.update &&
        !principal.archive &&
        !principal.setProtected &&
        !principal.setLifecycle &&
        !principal.review &&
        !principal.reinforce &&
        !principal.compact &&
        !principal.restore
      )
        throw Note.fail("forbidden")
      const at = this.now()
      const value = Buffer.from(
        JSON.stringify(
          principal.delegation
            ? { key: target.key, principal: principal.id, taskKey: principal.delegation.key }
            : { key: target.key, principal: principal.id, at, nonce: crypto.randomUUID() },
        ),
      ).toString("base64url")
      return {
        requestId: `${value}.${createHmac("sha256", await this.secret())
          .update(value)
          .digest("base64url")}`,
        expiresAt: principal.delegation ? Number.MAX_SAFE_INTEGER : at + Note.LIMITS.requestLifetimeMs,
      }
    }, principal)
  }
  private async secret(): Promise<Buffer> {
    const path = join(this.home, "journal-state", "requests.key")
    await confined(path)
    const previous = await optional(path)
    if (previous) {
      const info = await lstat(path)
      if (previous.length !== 32 || (info.mode & 0o077) !== 0 || info.uid !== process.getuid?.())
        throw Note.fail("corrupt", "credential-ownership")
      return previous
    }
    const key = randomBytes(32)
    const file = await open(path, "wx", 0o600)
    await file
      .writeFile(key)
      .then(() => file.sync())
      .finally(() => file.close())
    await syncDirectory(dirname(path))
    return key
  }
  private async validateRequest(requestId: string, target: Note.Target, principal: Note.Principal): Promise<number> {
    if (requestId.length > 1024) throw Note.fail("invalid-input", "request-id")
    const parts = requestId.split(".")
    if (parts.length !== 2) throw Note.fail("invalid-input", "request-id")
    const signature = createHmac("sha256", await this.secret())
      .update(parts[0])
      .digest()
    const supplied = Buffer.from(parts[1], "base64url")
    if (signature.length !== supplied.length || !timingSafeEqual(signature, supplied))
      throw Note.fail("invalid-input", "request-id")
    const value = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")) as {
      key: string
      principal: string
      at: number
      taskKey?: string
    }
    if (value.key !== target.key || value.principal !== principal.id) throw Note.fail("forbidden", "request-owner")
    if (value.taskKey !== undefined) {
      if (!principal.delegation || value.taskKey !== principal.delegation.key)
        throw Note.fail("forbidden", "request-delegation")
      return Number.MAX_SAFE_INTEGER
    }
    if (principal.delegation) throw Note.fail("forbidden", "request-delegation")
    if (!Number.isFinite(value.at) || value.at > this.now() || this.now() >= value.at + Note.LIMITS.requestLifetimeMs)
      throw Note.fail("conflict", "request-expired")
    return value.at + Note.LIMITS.requestLifetimeMs
  }

  noteRead(target: Note.Target, noteId: string, principal: Note.Principal) {
    return this.run(async () => {
      const state = await this.load(target)
      const record = this.record(state, noteId, principal)
      const accepted = await this.accepted(target, record)
      await confined(this.indexPath(target))
      const indexed = await Promise.resolve()
        .then(() =>
          NoteIndex.read(this.indexPath(target), state.bundleId).some(
            (item) =>
              item.noteId === record.noteId &&
              item.revision === record.revision &&
              item.content === accepted.body &&
              item.document === accepted.document &&
              item.conceptId === accepted.summary.conceptId,
          ),
        )
        .catch(() => false)
      const rights = {
        setProtected: principal.invoker === "operator" && !!principal.setProtected && !record.archived,
        setLifecycle:
          !!principal.setLifecycle && principal.invoker !== "runtime" && !record.protected && !record.archived,
        flagForReview: !!principal.review && principal.invoker !== "runtime" && !record.archived,
        resolveReview: !!principal.review && principal.invoker === "operator" && !record.archived,
        restore: !!principal.restore && principal.invoker === "operator" && record.archived,
      }
      const operational = Maintenance.operational(record.maintenance)
      const confirmations = (
        Array.isArray(accepted.metadata.verified) ? accepted.metadata.verified : [accepted.metadata.verified]
      )
        .flatMap((item) =>
          item && typeof item === "object" && !Array.isArray(item) && typeof item.at === "string" ? [item.at] : [],
        )
        .toSorted((a, b) => Date.parse(a) - Date.parse(b))
      const suggested: { [action: string]: boolean } = {
        inspect: true,
        read: true,
        protect: rights.setProtected && !record.protected,
        unprotect: rights.setProtected && record.protected,
        cool: rights.setLifecycle && accepted.summary.lifecycle !== "cold",
        activate: rights.setLifecycle && accepted.summary.lifecycle !== "active",
        review: rights.flagForReview,
        resolve: rights.resolveReview,
        archive: principal.archive && !record.protected && !record.archived,
        restore: rights.restore,
      }
      return {
        management: {
          rights,
          operationalRevision: record.version,
          importance: operational.importance,
          useCount: operational.use_count,
          reinforcementCount: operational.reinforcement_count,
          ...(operational.last_used_at ? { lastUsedAt: operational.last_used_at } : {}),
          ...(operational.last_reinforced_at ? { lastReinforcedAt: operational.last_reinforced_at } : {}),
          ...(confirmations.length ? { lastConfirmedAt: confirmations.at(-1)! } : {}),
          policyVersion: operational.policy_version,
          agingReasons: [
            ...Maintenance.diagnostics(accepted.metadata),
            ...(record.protected ? ["protected-spared"] : []),
            ...(record.archived
              ? ["archived-history"]
              : accepted.summary.lifecycle === "cold"
                ? ["cold"]
                : accepted.summary.status === "deprecated"
                  ? ["deprecated"]
                  : []),
          ],
          reviews: (Array.isArray(accepted.metadata.review) ? accepted.metadata.review : []).map((value) => {
            const review = Maintenance.validateReview(value)
            return {
              id: review.id,
              kind: review.kind,
              status: review.status,
              confidence: review.confidence,
              reason: review.reason,
              source: review.source,
              ruleVersion: review.rule_version,
              flaggedAt: review.flagged_at,
              ...(review.resolved_at ? { resolvedAt: review.resolved_at } : {}),
              relatedActions: review.related_actions.filter((action) => suggested[action] === true),
            }
          }),
        },
        summary: accepted.summary,
        document: accepted.document,
        body: accepted.body,
        effectiveRights: {
          read: true,
          update: principal.update && !record.protected && !record.archived,
          archive: principal.archive && !record.protected && !record.archived,
        },
        syncStatus: "pending" as const,
        projectionStatus: { index: indexed ? ("current" as const) : ("pending" as const), memory: "pending" as const },
      }
    }, principal)
  }
  noteHistory(target: Note.Target, noteId: string, raw: Note.HistoryQuery, principal: Note.Principal) {
    return this.run(async () => {
      const query = Schema.decodeUnknownSync(Note.HistoryQuery)(raw)
      const state = await this.load(target)
      const record = this.record(state, noteId, principal)
      await this.accepted(target, record)
      const entries = [
        ...(state.maintenanceEventSummaries ?? [])
          .filter((summary) => summary.note_id === noteId)
          .map((summary) => ({ event: summary.last_event, count: summary.count })),
        ...(state.maintenanceEvents ?? [])
          .filter((event) => event.note_id === noteId)
          .map((event) => ({ event, count: 1 })),
      ]
        .toReversed()
        .toSorted((a, b) => b.event.at.localeCompare(a.event.at))
      const generation = fingerprint(
        JSON.stringify([
          target.key,
          noteId,
          principal.id,
          principal.authorizationRevision,
          state.generation,
          record.version,
        ]),
      )
      const cursor = query.cursor
        ? Schema.decodeUnknownSync(Schema.Struct({ generation: Note.Revision, offset: Schema.Number }))(
            Schema.decodeUnknownSync(Schema.UnknownFromJsonString)(
              Buffer.from(query.cursor, "base64url").toString("utf8"),
            ),
          )
        : undefined
      if (
        cursor &&
        (cursor.generation !== generation ||
          !Number.isSafeInteger(cursor.offset) ||
          cursor.offset < 0 ||
          cursor.offset > entries.length)
      )
        throw Note.fail("conflict", "cursor-stale")
      const offset = cursor?.offset ?? 0
      const items = entries.slice(offset, offset + (query.limit ?? 20)).map(({ event, count }) => {
        const operation = state.operations.find((item) => item.maintenanceEvent?.id === event.id)
        return {
          id: event.id,
          kind: event.kind,
          actor: event.actor,
          at: event.at,
          ...(event.reason ? { reason: event.reason } : {}),
          ...(event.before !== undefined ? { before: event.before } : {}),
          after: event.after,
          ...(operation?.before ? { revisionBefore: operation.before.revision } : {}),
          ...(operation ? { revisionAfter: operation.after.revision } : {}),
          aggregatedCount: count,
        }
      })
      return {
        items,
        total: entries.length,
        generation,
        ...(offset + items.length < entries.length
          ? {
              nextCursor: Buffer.from(JSON.stringify({ generation, offset: offset + items.length })).toString(
                "base64url",
              ),
            }
          : {}),
      }
    }, principal)
  }
  /** Authorized graph identity for lifecycle diagnostics; never publishes a source. */
  noteIdentity(target: Note.Target, noteId: string, principal: Note.Principal) {
    return this.run(async () => {
      const state = await this.load(target)
      const record = this.record(state, noteId, principal)
      await this.accepted(target, record)
      return { bundleId: state.bundleId, noteId, sourceId: JournalSource.stableSourceID(state.bundleId, noteId),
        ...(target.projectKey ? { projectKey: target.projectKey } : {}),
        ...(record.sessionID === "operator" ? {} : { sessionID: record.sessionID }) }
    }, principal)
  }
  noteSource(target: Note.Target, noteId: string, principal: Note.Principal) {
    return this.run(async () => {
      const state = await this.load(target)
      const record = this.record(state, noteId, principal)
      const accepted = await this.accepted(target, record)
      return JournalSource.describeSource({
        bundleId: state.bundleId,
        projectKey: target.projectKey,
        ...(record.sessionID === "operator" ? {} : { sessionID: record.sessionID }),
        detail: {
          summary: accepted.summary,
          document: accepted.document,
          body: accepted.body,
          effectiveRights: { read: true, update: false, archive: false },
          syncStatus: "pending",
          projectionStatus: { index: "current", memory: "pending" },
        },
        observedAt: accepted.summary.generatedAt,
      })
    }, principal)
  }
  noteList(target: Note.Target, filter: Note.Filter, principal: Note.Principal) {
    return this.run(
      async () =>
        this.page(target, await this.load(target), Schema.decodeUnknownSync(Note.Filter)(filter), principal, false),
      principal,
    )
  }
  noteSearch(target: Note.Target, filter: Note.Filter, principal: Note.Principal) {
    return this.run(
      async () =>
        this.page(target, await this.load(target), Schema.decodeUnknownSync(Note.Filter)(filter), principal, true),
      principal,
    )
  }
  private async page(
    target: Note.Target,
    state: State,
    filter: Note.Filter,
    principal: Note.Principal,
    search: boolean,
  ): Promise<Note.Page> {
    let index = true
    const indexed = await confined(this.indexPath(target))
      .then(() => NoteIndex.read(this.indexPath(target), state.bundleId))
      .catch((cause: unknown) => {
        if (cause instanceof Note.Error) throw cause
        return []
      })
    const items: Note.Summary[] = []
    const revisions: unknown[] = []
    const visibleDates: number[] = []
    for (const record of state.notes
      .filter((item) => this.permits(item, principal))
      .toSorted((a, b) => a.noteId.localeCompare(b.noteId))) {
      const accepted = await this.accepted(target, record).catch((cause: unknown) => {
        if (cause instanceof Note.Error && ["conflict", "not-found", "invalid-input"].includes(cause.reason))
          return undefined
        throw cause
      })
      if (!accepted) {
        index = false
        continue
      }
      revisions.push([record.noteId, record.path, record.revision, record.protected, record.createdAt])
      visibleDates.push(record.createdAt)
      const projection = indexed.find(
        (item) =>
          item.noteId === record.noteId &&
          item.revision === record.revision &&
          item.content === accepted.body &&
          item.document === accepted.document &&
          item.conceptId === accepted.summary.conceptId,
      )
      if (!projection) index = false
      const summary = accepted.summary
      if (
        summary.archived !== (filter.archive ?? false) ||
        (filter.lifecycle !== undefined && summary.lifecycle !== filter.lifecycle) ||
        (filter.protected !== undefined && summary.protected !== filter.protected) ||
        (filter.reviewStatus !== undefined &&
          !(
            Array.isArray(accepted.metadata.review) &&
            accepted.metadata.review.some(
              (item) => item && typeof item === "object" && !Array.isArray(item) && item.status === filter.reviewStatus,
            )
          ))
      )
        continue
      if (search && !projection) continue
      const text = JSON.stringify([
        summary.title,
        summary.description,
        summary.tags,
        search ? projection?.content : accepted.body,
      ]).toLocaleLowerCase()
      if (filter.text !== undefined && !text.includes(filter.text.toLocaleLowerCase())) continue
      items.push(summary)
    }
    const generation = fingerprint(
      JSON.stringify([
        visibleDates.length ? state.bundleId : target.key,
        principal.id,
        principal.authorizationRevision,
        revisions,
        { ...filter, cursor: undefined },
        search,
      ]),
    )
    const cursor = filter.cursor
      ? await Promise.resolve()
          .then(
            () =>
              JSON.parse(Buffer.from(filter.cursor!, "base64url").toString("utf8")) as {
                generation: string
                offset: number
              },
          )
          .catch(() => {
            throw Note.fail("invalid-input", "cursor-invalid")
          })
      : undefined
    if (
      filter.cursor &&
      (!cursor || typeof cursor !== "object" || Array.isArray(cursor) || typeof cursor.generation !== "string")
    )
      throw Note.fail("invalid-input", "cursor-invalid")
    if (
      cursor &&
      (cursor.generation !== generation ||
        !Number.isInteger(cursor.offset) ||
        cursor.offset < 0 ||
        cursor.offset > items.length)
    )
      throw Note.fail("conflict", "cursor-stale")
    const offset = cursor?.offset ?? 0
    const page = items.slice(offset, offset + (filter.limit ?? 20))
    const next = offset + page.length
    return {
      bundle: {
        id: visibleDates.length ? state.bundleId : null,
        createdAt: visibleDates.length ? Math.min(...visibleDates) : 0,
        lastEntryAt: visibleDates.length ? Math.max(...visibleDates) : 0,
      },
      items: page,
      total: items.length,
      generation,
      ...(next < items.length
        ? { nextCursor: Buffer.from(JSON.stringify({ generation, offset: next })).toString("base64url") }
        : {}),
      projectionStatus: { index: index ? "current" : "pending", memory: "pending" },
    }
  }
  noteIndex(target: Note.Target, filter: Note.Filter, principal: Note.Principal) {
    return this.noteList(target, filter, principal).pipe(
      Effect.flatMap((page) =>
        Effect.try({
          try: () => {
            const markdown = `# Journal\n\n${page.items.map((item) => `- [${item.title.replace(/[\[\]\\\r\n]/g, " ")}](${item.conceptId}.md): ${item.description.replace(/[\r\n]/g, " ")}`).join("\n")}\n`
            if (Buffer.byteLength(markdown) > Note.LIMITS.responseBytes)
              throw Note.fail("conflict", "index-response-limit")
            return {
              markdown,
              total: page.total,
              generation: page.generation,
              ...(page.nextCursor ? { nextCursor: page.nextCursor } : {}),
              projectionStatus: page.projectionStatus,
            }
          },
          catch: (cause) => (cause instanceof Note.Error ? cause : Note.fail("io")),
        }),
      ),
    )
  }

  storageStats(target: Note.Target, principal: Note.Principal) {
    return this.run(async () => {
      if (principal.invoker !== "operator" || !principal.stats || !principal.maintenance || !principal.read || !principal.provenance)
        throw Note.fail("forbidden", "journal-stats-admin-only")
      const state = await this.load(target)
      const records = state.notes.filter((record) => this.permits(record, principal))
      let pendingReview = 0
      let protectedCount = 0
      let archived = 0
      let active = 0
      let cold = 0
      for (const record of records) {
        const note = await this.accepted(target, record)
        if (record.protected) protectedCount++
        if (record.archived) archived++
        else if (note.summary.lifecycle === "active") active++
        else cold++
        if (Array.isArray(note.metadata.review) && note.metadata.review.some((review) => Maintenance.validateReview(review).status === "pending")) pendingReview++
      }
      const index = await Promise.resolve()
        .then(() => NoteIndex.read(this.indexPath(target), state.bundleId))
        .catch(() => [])
      const indexCoverage = records.length
        ? records.filter((record) => index.some((entry) => entry.noteId === record.noteId && entry.revision === record.revision)).length / records.length
        : 1
      const localBytes = (await bytes(Paths.bundlePath(this.home, target.key))) + (await bytes(Paths.operationalPath(this.home, target.key)))
      const disk = await statfs(this.home)
      const footprint = await JournalDisk.usage(this.home, target.projectRoot ? this.indexPath(target) : undefined)
      const reservedBytes = await this.reserved()
      return {
        target: target.key,
        notes: records.length - archived,
        active,
        cold,
        sampledAt: new Date(this.now()).toISOString(),
        countsCoverage: "exact" as const,
        graphSync: { pending: 0, synced: 0, unavailable: records.length, coverage: "unavailable" as const },
        archived,
        protected: protectedCount,
        pendingReview,
        bytes: localBytes,
        limitBytes: this.diskPolicy.hardBytes,
        availableBytes: disk.bavail * disk.bsize,
        indexCoverage,
        disk: {
          ...footprint,
          reservedBytes,
          policy: this.diskPolicy,
          pressure: footprint.journalBytes + reservedBytes >= this.diskPolicy.totalBytes || localBytes >= this.diskPolicy.hardBytes || footprint.availableBytes <= reservedBytes + this.diskPolicy.recoveryBytes
            ? "hard" as const
            : Math.max(localBytes / this.diskPolicy.hardBytes, footprint.journalBytes / this.diskPolicy.totalBytes) >= this.diskPolicy.criticalBytes / this.diskPolicy.hardBytes
              ? "critical" as const
              : Math.max(localBytes / this.diskPolicy.hardBytes, footprint.journalBytes / this.diskPolicy.totalBytes) >= this.diskPolicy.warnBytes / this.diskPolicy.hardBytes ? "warn" as const : "normal" as const,
        },
      }
    }, principal)
  }

  repoMaintenance(target: Note.Target, raw: Note.RepoMaintenanceRequest, principal: Note.Principal) {
    return this.run(async () => {
      if (principal.invoker !== "operator" || !principal.maintenance) throw Note.fail("forbidden", "journal-maintenance-operator-only")
      const input = Schema.decodeUnknownSync(Note.RepoMaintenanceRequest)(raw)
      const state = await this.load(target)
      const path = Paths.bundlePath(this.home, target.key)
      const bytesBefore = await bytes(path)
      const disk = await statfs(this.home)
      const action: Note.RepoMaintenanceResult["action"] = input.action ?? "inspect"
      if (input.dryRun === false && action === "rebuild-index") await this.reindex(target, state)
      const dryRun = input.dryRun !== false
      return {
        target: target.key,
        dryRun,
        action,
        performed: !dryRun && action === "rebuild-index",
        bytesBefore,
        bytesAfter: await bytes(path),
        limitBytes: this.diskPolicy.hardBytes,
        availableBytes: disk.bavail * disk.bsize,
        purgeEnabled: false as const,
        policyStatus: "retention-policy-required" as const,
        projectionStatus: { index: "current" as const, memory: "pending" as const },
      }
    }, principal)
  }

  agingCandidates(target: Note.Target, principal: Note.Principal) {
    return this.run(async () => {
      if (!principal.read || !principal.provenance) throw Note.fail("forbidden")
      const state = await this.load(target)
      const items: Note.AgingCandidate[] = []
      const protectedSpared: { noteId: string; documentRevision: string }[] = []
      for (const record of state.notes.filter((entry) => this.permits(entry, principal) && !entry.archived)) {
        const note = await this.accepted(target, record)
        if (record.protected) {
          protectedSpared.push({ noteId: record.noteId, documentRevision: record.revision })
          continue
        }
        if (note.summary.lifecycle === "cold")
          items.push({ noteId: record.noteId, documentRevision: record.revision, lifecycle: "cold", protected: false, reason: "cold" })
        else if (note.summary.status === "deprecated")
          items.push({ noteId: record.noteId, documentRevision: record.revision, lifecycle: note.summary.lifecycle, protected: false, reason: "deprecated" })
      }
      return { items, protectedSpared, policyVersion: "aging-diagnostic-v1" }
    }, principal)
  }

  noteAppend(target: Note.Target, input: Note.Append, principal: Note.Principal) {
    return this.mutate(target, undefined, "append", input, principal)
  }
  /** Internal import primitive: preserves the validated identity assigned by an inventory manifest. */
  noteAppendAtId(target: Note.Target, noteId: string, input: Note.Append, principal: Note.Principal) {
    if (principal.invoker !== "operator" || !principal.reconcile || !principal.append)
      return Effect.fail(Note.fail("forbidden", "journal-import-grant-required"))
    const id = Schema.decodeUnknownSync(Note.ID)(noteId)
    return this.mutate(target, undefined, "append", input, principal, undefined, id, true)
  }
  noteUpdate(target: Note.Target, noteId: string, input: Note.Update, principal: Note.Principal) {
    return this.mutate(target, noteId, "update", input, principal)
  }
  noteDelete(target: Note.Target, noteId: string, input: Note.Archive, principal: Note.Principal) {
    return this.mutate(target, noteId, "archive", input, principal)
  }
  compact(
    target: Note.Target,
    raw: Note.CompactRequest,
    graphConnections: Readonly<{ [noteId: string]: number | undefined }>,
    principal: Note.Principal,
  ) {
    const input = Schema.decodeUnknownSync(Note.CompactRequest)(raw)
    if (principal.invoker !== "agent" || !principal.compact) return Effect.fail(Note.fail("forbidden", "agent-compact-only"))
    if (input.dryRun) return Effect.fail(Note.fail("invalid-input", "compact-preview-is-read-only"))
    if (new Set(input.sources.map((source) => source.noteId)).size !== input.sources.length)
      return Effect.fail(Note.fail("invalid-input", "compact-source-duplicate"))
    return this.mutate(
      target,
      undefined,
      "append",
      { requestId: input.requestId, ifAbsent: true, input: input.synthesis },
      principal,
      { sources: input.sources, graphConnections },
    )
  }
  setProtected(target: Note.Target, noteId: string, input: Note.SetProtected, principal: Note.Principal) {
    return this.maintain(target, noteId, "protection", input, principal)
  }
  setLifecycle(target: Note.Target, noteId: string, input: Note.SetLifecycle, principal: Note.Principal) {
    return this.maintain(target, noteId, "lifecycle", input, principal)
  }
  flagForReview(target: Note.Target, noteId: string, input: Note.FlagReview, principal: Note.Principal) {
    return this.maintain(target, noteId, "review-flag", input, principal)
  }
  resolveReview(target: Note.Target, noteId: string, input: Note.ResolveReview, principal: Note.Principal) {
    return this.maintain(target, noteId, "review-resolve", input, principal)
  }
  reinforce(target: Note.Target, noteId: string, input: Note.Reinforce, principal: Note.Principal) {
    return this.maintain(target, noteId, "reinforcement", input, principal)
  }
  restore(target: Note.Target, noteId: string, raw: Note.Restore, principal: Note.Principal) {
    return this.run(async () => {
      if (principal.invoker !== "operator" || !principal.restore) throw Note.fail("forbidden", "operator-restore-only")
      const input = Schema.decodeUnknownSync(Note.Restore)(raw)
      await this.revalidate(principal)
      const expiresAt = await this.validateRequest(input.requestId, target, principal)
      const state = await this.load(target)
      const hash = fingerprint(JSON.stringify(["restore", noteId, input]))
      const previous = state.operations.find((item) => item.requestId === input.requestId && item.principalID === principal.id)
      if (previous) {
        if (previous.fingerprint !== hash) throw Note.fail("conflict", "idempotency-conflict")
        if (previous.result.committed) return previous.result
        if (previous.result.state === "prepared") throw Note.fail("conflict", "operation-in-progress")
      }
      const before = this.record(state, noteId, principal)
      if (!before.archived) throw Note.fail("conflict", "note-not-archived")
      if (before.revision !== input.expectedRevision) throw Note.fail("conflict", "revision-changed")
      const accepted = await this.accepted(target, before)
      const after: Record = {
        ...before,
        path: `notes/${noteId}.md`,
        archived: false,
        version: before.version + 1,
      }
      if (await optional(this.file(target, after.path))) throw Note.fail("conflict", "restore-collision")
      const at = new Date(this.now()).toISOString()
      const event = {
        note_id: noteId,
        kind: "restore" as const,
        before: "archived",
        after: "active",
        actor: principal.id,
        at,
        reason: input.reason,
      }
      const maintenanceEvent = { ...event, id: Maintenance.eventId(event) }
      const operation: Operation = {
        id: previous?.id ?? `op-${crypto.randomUUID()}`,
        requestId: input.requestId,
        fingerprint: hash,
        principalID: principal.id,
        expiresAt,
        kind: "restore",
        before,
        after,
        document: accepted.document,
        maintenanceEvent,
        reason: input.reason,
        reservedBytes: Buffer.byteLength(JSON.stringify(state)) * 2 + Note.LIMITS.documentBytes + 96 * 1024 +
          (state.notes.length + 1) * (Note.LIMITS.documentBytes + 2048) * 2,
        result: {
          operationId: "",
          noteId,
          committed: false,
          state: "prepared",
          documentRevision: after.revision,
          operationalRevision: after.version,
          syncStatus: "pending",
          projectionStatus: status,
        },
      }
      operation.result = { ...operation.result, operationId: operation.id }
      const totalReserved = await this.reserved()
      const local = (await bytes(Paths.bundlePath(this.home, target.key))) + (await bytes(Paths.operationalPath(this.home, target.key)))
      const total =
        (await bytes(join(this.home, "journals"))) +
        (await bytes(join(this.home, "journal-state"))) +
        (await bytes(join(this.home, "journal-backups")))
      const disk = await statfs(this.home)
      if (
        local + state.operations.reduce((sum, op) => sum + op.reservedBytes, 0) + operation.reservedBytes + this.diskPolicy.recoveryBytes > this.diskPolicy.hardBytes ||
        total + totalReserved + operation.reservedBytes + this.diskPolicy.recoveryBytes > this.diskPolicy.totalBytes ||
        disk.bavail * disk.bsize < totalReserved + operation.reservedBytes + this.diskPolicy.recoveryBytes
      )
        throw Note.fail("journal-full")
      state.operations = state.operations.filter(
        (item) => item.id !== previous?.id && (item.result.state === "prepared" || item.expiresAt > this.now()),
      )
      if (state.operations.length >= Note.LIMITS.operations) throw Note.fail("journal-full")
      state.operations.push(operation)
      await this.persist(target, state)
      this.options.fault?.("intent")
      await this.revalidate(principal)
      if (fingerprint(await this.document(target, before.path)) !== before.revision)
        throw Note.fail("conflict", "external-divergence")
      if (await optional(this.file(target, after.path))) throw Note.fail("conflict", "restore-collision")
      await confined(dirname(this.file(target, after.path)), true)
      await rename(this.file(target, before.path), this.file(target, after.path))
      this.options.fault?.("publish")
      await syncDirectory(dirname(this.file(target, before.path)))
      await syncDirectory(dirname(this.file(target, after.path)))
      state.notes = state.notes.map((item) => (item.noteId === noteId ? after : item))
      const events = Maintenance.appendEvent(state.maintenanceEvents, state.maintenanceEventSummaries, maintenanceEvent)
      state.maintenanceEvents = events.events
      state.maintenanceEventSummaries = events.summaries
      state.generation++
      operation.result = { ...operation.result, committed: true, state: "committed" }
      delete operation.document
      await this.persist(target, state)
      this.options.fault?.("state")
      await this.reindex(target, state)
      this.options.fault?.("index")
      operation.reservedBytes = 0
      operation.result = { ...operation.result, projectionStatus: { index: "current", memory: "pending" } }
      await this.persist(target, state)
      return operation.result
    }, principal)
  }
  private maintain(
    target: Note.Target,
    noteId: string,
    kind: "protection" | "lifecycle" | "review-flag" | "review-resolve" | "reinforcement",
    raw: Note.SetProtected | Note.SetLifecycle | Note.FlagReview | Note.ResolveReview | Note.Reinforce,
    principal: Note.Principal,
  ) {
    return this.run(async () => {
      if (JournalPause.isPausedSync(this.home) && principal.invoker !== "operator")
        throw Note.fail("disabled", "journal-paused")
      const allowed =
        kind === "protection"
          ? principal.setProtected && principal.invoker === "operator"
          : kind === "lifecycle"
            ? principal.setLifecycle && (principal.invoker === "operator" || principal.invoker === "agent" ||
              (principal.delegation?.task === "memory-maintenance" && principal.delegation.action === "cool" && principal.delegation.noteId === noteId && principal.delegation.revision === raw.expectedRevision))
            : kind === "review-resolve"
              ? principal.review && principal.invoker === "operator"
              : kind === "reinforcement"
                ? principal.reinforce && principal.invoker === "agent"
                : principal.review && principal.invoker !== "runtime"
      if (!allowed) throw Note.fail("forbidden", "journal-maintenance-invoker")
      await this.revalidate(principal)
      const input =
        kind === "protection"
          ? Schema.decodeUnknownSync(Note.SetProtected)(raw)
          : kind === "lifecycle"
            ? Schema.decodeUnknownSync(Note.SetLifecycle)(raw)
            : kind === "review-flag"
              ? Schema.decodeUnknownSync(Note.FlagReview)(raw)
              : kind === "review-resolve"
                ? Schema.decodeUnknownSync(Note.ResolveReview)(raw)
                : Schema.decodeUnknownSync(Note.Reinforce)(raw)
      if (principal.delegation?.task === "memory-maintenance" && (kind !== "lifecycle" || (input as Note.SetLifecycle).lifecycle !== "cold"))
        throw Note.fail("forbidden", "maintenance-action-not-delegated")
      const expiresAt = await this.validateRequest(input.requestId, target, principal)
      const state = await this.load(target)
      const hash = fingerprint(JSON.stringify([kind, noteId, input]))
      const previous = state.operations.find(
        (item) => item.requestId === input.requestId && item.principalID === principal.id,
      )
      if (previous) {
        if (previous.fingerprint !== hash) throw Note.fail("conflict", "idempotency-conflict")
        if (previous.result.committed) return previous.result
        if (previous.result.state === "prepared") throw Note.fail("conflict", "operation-in-progress")
      }
      const before = this.record(state, noteId, principal)
      if (before.archived) throw Note.fail("conflict", "note-archived")
      if (before.revision !== input.expectedRevision) throw Note.fail("conflict", "revision-changed")
      const accepted = await this.accepted(target, before)
      const metadata = { ...accepted.metadata }
      const at = new Date(this.now()).toISOString()
      let eventKind: Maintenance.Event["kind"]
      let eventBefore: string | undefined
      let eventAfter: string
      let afterProtected = before.protected
      let operational = Maintenance.operational(before.maintenance)
      if (kind === "protection") {
        const request = input as Note.SetProtected
        if (request.confirmation !== (request.protected ? "PROTECT JOURNAL NOTE" : "UNPROTECT JOURNAL NOTE"))
          throw Note.fail("invalid-input", "protection-confirmation")
        if (before.protected === request.protected) throw Note.fail("conflict", "protection-unchanged")
        afterProtected = request.protected
        metadata.protected = request.protected
        eventKind = "protection"
        eventBefore = String(before.protected)
        eventAfter = String(request.protected)
      } else if (kind === "lifecycle") {
        const request = input as Note.SetLifecycle
        if (before.protected) throw Note.fail("conflict", "note-protected")
        if (String(metadata.lifecycle ?? "active") === request.lifecycle)
          throw Note.fail("conflict", "lifecycle-unchanged")
        Object.assign(metadata, Maintenance.transitionLifecycle(metadata, request.lifecycle, at))
        eventKind = "lifecycle"
        eventBefore = String(accepted.summary.lifecycle)
        eventAfter = request.lifecycle
      } else if (kind === "review-flag") {
        const request = input as Note.FlagReview
        const reviews = Array.isArray(metadata.review) ? metadata.review.map(Maintenance.validateReview) : []
        const review = Maintenance.createReview(
          {
            kind: request.kind,
            status: "pending",
            confidence: request.confidence,
            reason: request.reason,
            source: request.source,
            rule_version: request.ruleVersion,
            flagged_at: at,
            related_actions: request.relatedActions,
          },
          noteId,
        )
        metadata.review = Maintenance.upsertReview(reviews, review) as unknown as Okf.Value
        eventKind = "review"
        eventBefore = "unchanged"
        eventAfter = `pending:${request.kind}`
      } else if (kind === "review-resolve") {
        const request = input as Note.ResolveReview
        const reviews = Array.isArray(metadata.review) ? metadata.review.map(Maintenance.validateReview) : []
        const index = reviews.findIndex((item) => item.id === request.reviewId)
        if (index < 0) throw Note.fail("not-found", "review-not-found")
        const current = Maintenance.validateReview(reviews[index])
        const withoutResolution = { ...current }
        delete withoutResolution.resolved_at
        const next =
          request.status === "pending"
            ? Maintenance.reopenReview(current, at)
            : Maintenance.validateReview(
                request.status === "resolved"
                  ? { ...current, status: request.status, resolved_at: at }
                  : { ...withoutResolution, status: request.status },
              )
        reviews[index] = next
        metadata.review = reviews as unknown as Okf.Value
        eventKind = "review"
        eventBefore = current.status
        eventAfter = next.status
      } else {
        const request = input as Note.Reinforce
        const reinforcementKey = fingerprint(JSON.stringify([noteId, before.revision, request.source, request.evidence, request.ruleVersion]))
        if (operational.reinforcement_keys?.includes(reinforcementKey))
          throw Note.fail("conflict", "reinforcement-evidence-duplicate")
        operational = Maintenance.operational({
          ...operational,
          reinforcement_count: Math.min(Maintenance.REINFORCEMENT_COUNT_LIMIT, operational.reinforcement_count + 1),
          last_reinforced_at: at,
          reinforcement_keys: [...(operational.reinforcement_keys ?? []).slice(-(Maintenance.REINFORCEMENT_KEY_LIMIT - 1)), reinforcementKey],
          policy_version: request.ruleVersion,
        })
        eventKind = "reinforcement"
        eventBefore = String(operational.reinforcement_count - 1)
        eventAfter = String(operational.reinforcement_count)
      }
      const document = kind === "reinforcement" ? accepted.document : Okf.serialize(metadata, accepted.body)
      const after: Record = {
        ...before,
        revision: fingerprint(document),
        protected: afterProtected,
        version: before.version + 1,
        maintenance: operational,
      }
      const event = {
        note_id: noteId,
        kind: eventKind!,
        ...(eventBefore !== undefined ? { before: eventBefore } : {}),
        after: eventAfter!,
        actor: principal.id,
        at,
        ...(kind === "reinforcement"
          ? { source: (input as Note.Reinforce).source, evidence: (input as Note.Reinforce).evidence }
          : {}),
        ...("reason" in input ? { reason: input.reason } : {}),
      }
      const withId = { ...event, id: Maintenance.eventId(event) } as Maintenance.Event
      const operation: Operation = {
        id: previous?.id ?? `op-${crypto.randomUUID()}`,
        requestId: input.requestId,
        fingerprint: hash,
        principalID: principal.id,
        expiresAt,
        kind: "maintenance",
        before,
        after,
        document,
        ...(kind === "reinforcement" ? { maintenanceOnly: true } : {}),
        maintenanceEvent: withId,
        reason: kind,
        reservedBytes: Buffer.byteLength(document) * 4 + Buffer.byteLength(JSON.stringify(state)) * 2 + 96 * 1024 +
          (state.notes.length + 1) * (Note.LIMITS.documentBytes + 2048) * 2,
        result: {
          operationId: "",
          noteId,
          committed: false,
          state: "prepared",
          documentRevision: after.revision,
          operationalRevision: after.version,
          syncStatus: "pending",
          projectionStatus: status,
        },
      }
      operation.result = { ...operation.result, operationId: operation.id }
      const totalReserved = await this.reserved()
      const local = (await bytes(Paths.bundlePath(this.home, target.key))) + (await bytes(Paths.operationalPath(this.home, target.key)))
      const total =
        (await bytes(join(this.home, "journals"))) +
        (await bytes(join(this.home, "journal-state"))) +
        (await bytes(join(this.home, "journal-backups")))
      const disk = await statfs(this.home)
      if (
        local + state.operations.reduce((sum, op) => sum + op.reservedBytes, 0) + operation.reservedBytes + this.diskPolicy.recoveryBytes > this.diskPolicy.hardBytes ||
        total + totalReserved + operation.reservedBytes + this.diskPolicy.recoveryBytes > this.diskPolicy.totalBytes ||
        disk.bavail * disk.bsize < totalReserved + operation.reservedBytes + this.diskPolicy.recoveryBytes
      )
        throw Note.fail("journal-full")
      state.operations = state.operations.filter(
        (item) => item.id !== previous?.id && (item.result.state === "prepared" || item.expiresAt > this.now()),
      )
      if (state.operations.length >= Note.LIMITS.operations) throw Note.fail("journal-full")
      state.operations.push(operation)
      await this.persist(target, state)
      this.options.fault?.("intent")
      const authorize = async () => {
        await this.revalidate(principal)
        const current = await this.document(target, before.path)
        if (fingerprint(current) !== before.revision) throw Note.fail("conflict", "external-divergence")
      }
      await atomic(this.file(target, after.path), document, operation.id, undefined, authorize)
      this.options.fault?.("publish")
      state.notes = state.notes.map((item) => (item.noteId === noteId ? after : item))
      const accumulated = Maintenance.appendEvent(state.maintenanceEvents, state.maintenanceEventSummaries, withId)
      state.maintenanceEvents = accumulated.events
      state.maintenanceEventSummaries = accumulated.summaries
      state.generation++
      operation.result = { ...operation.result, committed: true, state: "committed" }
      delete operation.document
      await this.persist(target, state)
      this.options.fault?.("state")
      await this.reindex(target, state)
      this.options.fault?.("index")
      operation.reservedBytes = 0
      operation.result = { ...operation.result, projectionStatus: { index: "current", memory: "pending" } }
      await this.persist(target, state)
      return operation.result
    }, principal)
  }
  private mutate(
    target: Note.Target,
    noteId: string | undefined,
    kind: "append" | "update" | "archive",
    raw: Note.Append | Note.Update | Note.Archive,
    principal: Note.Principal,
    compaction?: {
      readonly sources: readonly Note.CompactSource[]
      readonly graphConnections: Readonly<{ [noteId: string]: number | undefined }>
    },
    requestedNoteId?: string,
    internalImport = false,
  ) {
    return this.run(async () => {
      if (principal.invoker === "operator" && kind !== "archive" && !internalImport) throw Note.fail("forbidden", "agent-content-only")
      if (JournalPause.isPausedSync(this.home) && principal.invoker !== "operator")
        throw Note.fail("disabled", "journal-paused")
      const dreamAppend = principal.delegation?.task === "journalize-dream" && kind === "append" && "input" in raw && raw.input.type === "JournalEntry:DreamSystem"
      const placementAppend = principal.delegation?.task === "session-placement" && kind === "append" && "input" in raw &&
        raw.input.type === "JournalEntry:SessionPlacement"
      const delegatedCompactArchive = principal.delegation?.task === "journal-compact" && kind === "archive" &&
        !!noteId && principal.delegation.sourceNotes?.some((source) => source.noteId === noteId && "expectedRevision" in raw && source.revision === raw.expectedRevision)
      const maintenanceArchive = principal.delegation?.task === "memory-maintenance" && kind === "archive" &&
        principal.delegation.action === "archive" && principal.delegation.noteId === noteId &&
        "expectedRevision" in raw && principal.delegation.revision === raw.expectedRevision
      if (principal.delegation && !dreamAppend && !placementAppend && !delegatedCompactArchive && !maintenanceArchive)
        throw Note.fail("forbidden", "delegation-append-only")
      if (!(kind === "append" ? principal.append : kind === "update" ? principal.update : principal.archive))
        throw Note.fail("forbidden")
      if (compaction && (kind !== "append" || principal.invoker !== "agent" || !principal.compact))
        throw Note.fail("forbidden", "agent-compact-only")
      await this.revalidate(principal)
      if (kind !== "archive" && !principal.sessionID && !internalImport) throw Note.fail("forbidden", "session-required")
      const input =
        kind === "append"
          ? Schema.decodeUnknownSync(Note.Append)(raw)
          : kind === "update"
            ? Schema.decodeUnknownSync(Note.Update)(raw)
            : Schema.decodeUnknownSync(Note.Archive)(raw)
      const expiresAt = await this.validateRequest(input.requestId, target, principal)
      const state = await this.load(target)
      if (!state.bundleId) {
        state.bundleId = crypto.randomUUID()
        state.createdAt = this.now()
      }
      const hash = fingerprint(JSON.stringify(
        requestedNoteId === undefined
          ? [kind, noteId, input, compaction?.sources]
          : [kind, noteId, requestedNoteId, input, compaction?.sources],
      ))
      const previous = state.operations.find(
        (item) => item.requestId === input.requestId && item.principalID === principal.id,
      )
      if (previous) {
        if (previous.fingerprint !== hash) throw Note.fail("conflict", "idempotency-conflict")
        if (previous.result.committed) this.record(state, previous.after.noteId, principal)
        if (!principal.delegation || previous.result.state !== "interrupted") return previous.result
        // A fresh, revalidated task claim may retry a proven non-commit. Loading
        // state itself never replays content; the same request, draft and note ID
        // still pass quota, collision and pre-publication authorization barriers.
        state.operations = state.operations.filter((operation) => operation.id !== previous.id)
      }
      state.operations = state.operations.filter(
        (item) => item.result.state === "prepared" || item.expiresAt > this.now(),
      )
      if (
        state.operations.length >= Note.LIMITS.operations ||
        (kind === "append" && state.notes.length >= Note.LIMITS.notes)
      )
        throw Note.fail("journal-full")
      const before = noteId ? this.record(state, noteId, principal) : undefined
      if (
        before &&
        (before.protected || before.archived || before.revision !== (input as Note.Update).expectedRevision)
      )
        throw Note.fail(
          "conflict",
          before.protected ? "note-protected" : before.archived ? "note-archived" : "revision-changed",
        )
      const accepted = before ? await this.accepted(target, before) : undefined
      const compactionSources = await Promise.all(compaction?.sources.map(async (source) => {
        const record = this.record(state, source.noteId, principal)
        if (record.protected || record.archived || record.revision !== source.expectedRevision)
          throw Note.fail("conflict", record.protected ? "note-protected" : record.archived ? "note-archived" : "revision-changed")
        if (compaction.graphConnections[source.noteId] === undefined)
          throw Note.fail("conflict", "compact-graph-unknown")
        if (compaction.graphConnections[source.noteId] !== 0)
          throw Note.fail("conflict", "compact-source-connected")
        const note = await this.accepted(target, record)
        const updatedAt = Date.parse(note.summary.generatedAt)
        if (!Number.isFinite(updatedAt) || updatedAt >= sixMonthCutoff(this.now()))
          throw Note.fail("conflict", "compact-source-too-recent")
        if (note.summary.pendingReview || note.summary.status === "deprecated")
          throw Note.fail("conflict", "compact-source-in-review")
        if (compaction.graphConnections[source.noteId] !== 0)
          throw Note.fail("conflict", "compact-source-connected")
        return { record, source, note }
      }) ?? [])
      const at = new Date(this.now()).toISOString()
      const content = "input" in input ? input.input : undefined
      const slug =
        (content?.title ?? content?.type ?? "note")
          .normalize("NFKD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .slice(0, 40)
          .replace(/^-+|-+$/g, "") || "note"
      const id =
        noteId ??
        previous?.after.noteId ??
        requestedNoteId ??
        `${at.slice(0, 10).replace(/-/g, "")}-${at.slice(11, 19).replace(/:/g, "")}-${slug}-${crypto.randomUUID().slice(0, 12)}`
      if (content?.occurred_at && !Okf.validDate(content.occurred_at)) throw Note.fail("invalid-input", "journal-date")
      const suspicious = content && !internalImport ? JournalQuality.suspiciousFields(content) : []
      const review = suspicious.length
        ? Maintenance.createReview(
            {
              kind: "unsupported",
              status: "pending",
              confidence: 0.5,
              reason: `Isolated Han text in predominantly Latin prose: ${suspicious.join(", ")}. Limited quality signal; factual correctness not assessed.`,
              source: "positronic/journal-quality",
              rule_version: JournalQuality.RULE_VERSION,
              flagged_at: at,
              related_actions: [],
            },
            id,
          )
        : undefined
      // A new suspicious content revision must reopen this rule even if an
      // operator accepted a previous revision. The intent stores it atomically.
      const reviews = review
        ? [
            ...(Array.isArray(accepted?.metadata.review)
              ? accepted.metadata.review.map(Maintenance.validateReview)
              : []
            ).filter((item) => item.id !== review.id),
            review,
          ]
        : Array.isArray(accepted?.metadata.review)
          ? accepted.metadata.review.map(Maintenance.validateReview)
          : undefined
      if (reviews && reviews.length > Maintenance.REVIEW_LIMIT) throw Note.fail("journal-full", "review-limit")
      const document = content
        ? Okf.serialize(
            {
              ...accepted?.metadata,
              ...(reviews ? { review: reviews as unknown as Okf.Value } : {}),
              ...Object.fromEntries(Object.entries(content).filter(([key]) => key !== "body")),
              generated: {
                by: principal.delegation?.task === "journalize-dream"
                  ? "process:positronic-dream-journal"
                  : compactionSources.length
                    ? "positronic/journal-compaction"
                    : "positronic/journal-v1",
                at,
              },
              sources: compactionSources.length
                ? compactionSources.map(({ source }, index) => ({
                    id: `compaction-source-${index + 1}`,
                    resource: `journal:${state.bundleId}:${source.noteId}:${source.expectedRevision}`,
                  }))
                : principal.delegation?.task === "journalize-dream"
                ? [
                    { id: "dream-completion", resource: `dream-completion:${principal.delegation.completionID}` },
                    { id: "source-session", resource: `session:${principal.sessionID}` },
                  ]
                : (accepted?.metadata.sources ?? [
                    { id: "writer-session", resource: `session:${principal.sessionID}` },
                  ]),
            },
            content.body,
          )
        : accepted!.document

      const after: Record = {
        noteId: id,
        path: kind === "archive" ? `_archive/${at.slice(0, 7).replace("-", "")}/${id}.md` : `notes/${id}.md`,
        revision: fingerprint(document),
        sessionID: before?.sessionID ?? principal.sessionID ?? principal.id,
        principalID: before?.principalID ?? principal.id,
        protected: before?.protected ?? false,
        archived: kind === "archive",
        createdAt: before?.createdAt ?? this.now(),
        version: (before?.version ?? 0) + 1,
        ...(before?.maintenance ? { maintenance: before.maintenance } : {}),
      }
      const archiveEvent =
        kind === "archive"
          ? (() => {
              const event = {
                note_id: id,
                kind: "archive" as const,
                before: "active",
                after: "archived",
                actor: principal.id,
                at,
                reason: (input as Note.Archive).reason,
              }
              return { ...event, id: Maintenance.eventId(event) }
            })()
          : undefined
      if (kind === "append" && (await optional(this.file(target, after.path))))
        throw Note.fail("conflict", "note-collision")
      const operation: Operation = {
        id: previous?.id ?? `op-${crypto.randomUUID()}`,
        requestId: input.requestId,
        fingerprint: hash,
        principalID: principal.id,
        expiresAt,
        kind,
        ...(before ? { before } : {}),
        after,
        document,
        ...(archiveEvent ? { maintenanceEvent: archiveEvent } : {}),
        reason: "reason" in input ? input.reason : "agent-content",
        reservedBytes: 0,
        result: {
          ...(content && !internalImport
            ? {
                contentAssessment: {
                  state: suspicious.length ? ("review-required" as const) : ("no-signal" as const),
                  ruleVersion: JournalQuality.RULE_VERSION,
                  fields: suspicious,
                  factualVerification: "not-assessed" as const,
                },
              }
            : {}),
          operationId: "",
          noteId: id,
          committed: false,
          state: "prepared",
          documentRevision: after.revision,
          operationalRevision: after.version,
          syncStatus: "pending",
          projectionStatus: status,
        },
      }
      operation.result = { ...operation.result, operationId: operation.id }
      state.operations.push(operation)
      const projectionReserve = 64 * 1024 + (state.notes.length + 1) * (Note.LIMITS.documentBytes + 2048) * 2
      const growth =
        Buffer.byteLength(document) * 4 + Buffer.byteLength(JSON.stringify(state)) * 2 + projectionReserve + 32 * 1024
      const localReserved = state.operations.reduce((sum, operation) => sum + operation.reservedBytes, 0)
      const totalReserved = await this.reserved()
      operation.reservedBytes = growth
      const local =
        (await bytes(Paths.bundlePath(this.home, target.key))) +
        (await bytes(Paths.operationalPath(this.home, target.key)))
      const total =
        (await bytes(join(this.home, "journals"))) +
        (await bytes(join(this.home, "journal-state"))) +
        (await bytes(join(this.home, "journal-backups")))
      const disk = await statfs(this.home)
      if (
        local + localReserved + growth + this.diskPolicy.recoveryBytes > this.diskPolicy.hardBytes ||
        total + totalReserved + growth + this.diskPolicy.recoveryBytes > this.diskPolicy.totalBytes ||
        disk.bavail * disk.bsize < totalReserved + growth + this.diskPolicy.recoveryBytes
      )
        throw Note.fail("journal-full")
      await this.persist(target, state)
      this.options.fault?.("intent")
      const authorizePublication = async () => {
        await this.revalidate(principal)
        if (before) {
          const current = await this.document(target, before.path)
          if (fingerprint(current) !== before.revision) throw Note.fail("conflict", "external-divergence")
        } else {
          await confined(this.file(target, after.path))
          if (await optional(this.file(target, after.path))) throw Note.fail("conflict", "note-collision")
        }
      }
      let published = false
      return Promise.resolve()
        .then(async () => {
          if (kind === "archive") {
            await confined(dirname(this.file(target, after.path)), true)
            if (await optional(this.file(target, after.path))) throw Note.fail("conflict", "archive-collision")
            await authorizePublication()
            await rename(this.file(target, before!.path), this.file(target, after.path))
            published = true
            await syncDirectory(dirname(this.file(target, before!.path)))
            await syncDirectory(dirname(this.file(target, after.path)))
          } else {
            await atomic(
              this.file(target, after.path),
              document,
              operation.id,
              () => {
                published = true
              },
              authorizePublication,
            )
          }
          this.options.fault?.("publish")
          state.notes = [...state.notes.filter((item) => item.noteId !== id), after]
          if (archiveEvent) {
            const accumulated = Maintenance.appendEvent(
              state.maintenanceEvents,
              state.maintenanceEventSummaries,
              archiveEvent,
            )
            state.maintenanceEvents = accumulated.events
            state.maintenanceEventSummaries = accumulated.summaries
          }
          state.generation++
          if (kind === "append") state.lastEntryAt = this.now()
          operation.result = {
            ...operation.result,
            state: "committed",
            committed: true,
            operationalRevision: after.version,
          }
          delete operation.document
          await this.persist(target, state)
          this.options.fault?.("state")
          await this.reindex(target, state)
          this.options.fault?.("index")
          operation.result = { ...operation.result, projectionStatus: { index: "current", memory: "pending" } }
          operation.reservedBytes = 0
          await this.persist(target, state)
          return operation.result
        })
        .catch((cause: unknown) => {
          if (published)
            return { ...operation.result, committed: true, state: "committed" as const, projectionStatus: status }
          throw cause
        })
    })
  }
  private async reindex(target: Note.Target, state: State) {
    const required = 64 * 1024 + (state.notes.length + 1) * (Note.LIMITS.documentBytes + 2048) * 2
    const held = state.operations.reduce((sum, operation) => sum + operation.reservedBytes, 0)
    const disk = await statfs(this.home)
    if (disk.bavail * disk.bsize < required + this.diskPolicy.recoveryBytes)
      throw Note.fail("journal-full", "journal-projection-space")
    // Recovery consumes its existing reservation. A read-triggered rebuild with
    // no outstanding intent must admit new temporary/index growth explicitly.
    if (held < required) {
      const total = (await bytes(join(this.home, "journals"))) + (await bytes(join(this.home, "journal-state"))) +
        (await bytes(join(this.home, "journal-backups")))
      JournalDisk.admit({ local: (await bytes(Paths.bundlePath(this.home, target.key))) +
        (await bytes(Paths.operationalPath(this.home, target.key))) + held,
        total, reserved: await this.reserved(), growth: required - held, available: disk.bavail * disk.bsize }, this.diskPolicy)
    }
    const notes = []
    for (const record of state.notes) notes.push(await this.accepted(target, record))
    await confined(dirname(this.indexPath(target)), true)
    await confined(this.indexPath(target))
    const file = await open(this.indexPath(target), "a", 0o600)
    await file.chmod(0o600).finally(() => file.close())
    NoteIndex.replace(this.indexPath(target), state.bundleId, notes)
    // Private, derived export. HTTP builds its own authorized projection instead of serving this file.
    const listing = notes
      .map(
        ({ summary }) =>
          `- [${summary.title.replace(/[\[\]\\\r\n]/g, " ")}](${summary.conceptId}.md) - ${summary.description.replace(/[\r\n]/g, " ")}`,
      )
      .join("\n")
    const index =
      Buffer.byteLength(listing) < Note.LIMITS.responseBytes - 1024
        ? listing
        : "- [Active notes](notes/) - Browse concepts by file.\n- [Archived notes](_archive/) - Browse retained history."
    await atomic(Paths.bundleIndexPath(this.home, target.key), `---\nokf_version: "0.2"\n---\n# Journal\n\n${index}\n`)
  }
  operation(target: Note.Target, query: { operationId?: string; requestId?: string }, principal: Note.Principal) {
    return this.run(async () => {
      const state = await this.load(target)
      const operation = state.operations.find(
        (item) =>
          item.principalID === principal.id &&
          (query.operationId ? item.id === query.operationId : item.requestId === query.requestId),
      )
      if (!operation) throw Note.fail("not-found")
      if (operation.result.committed) this.record(state, operation.after.noteId, principal)
      if (!principal.read || !principal.provenance) throw Note.fail("not-found")
      return operation.result
    }, principal)
  }
}

export * as BundleStore from "./bundle-store"
