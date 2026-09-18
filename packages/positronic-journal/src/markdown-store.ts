import { mkdir, rename, rm, stat, writeFile } from "node:fs/promises"
import { basename, dirname, join } from "node:path"
import { Effect, Schema, Semaphore } from "effect"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { Projects } from "@positronic/projects"
import {
  AppendInput,
  JournalEntry,
  JournalError,
  JournalFilter,
  JournalHeader,
  JournalSummary,
  JOURNAL_SCHEMA_VERSION,
  decodeMetadata,
  encodeMetadata,
  fingerprint,
  matchesFilter,
  previewOf,
} from "./schema"
import * as JournalPaths from "./paths"
import * as IndexSqlite from "./index-sqlite"

const HEADER_PREFIX = "<!-- positronic-journal: "
const HEADER_SUFFIX = " -->"
const ENTRY_PREFIX = "<!-- positronic-entry: "
const DEFAULT_ENTRY_BYTES = 8 * 1024
const DEFAULT_JOURNAL_BYTES = 16 * 1024 * 1024
const LOCK_STALE_MS = 60_000
const LOCK_RETRIES = 500

export interface ResolvedProject {
  readonly projectRoot: string
  readonly displayName: string
  readonly projectKey: string
}

export type JournalRequirements = FSUtil.Service | Projects.Service

export type ProjectResolver = (
  projectKeyOrName: string,
) => Effect.Effect<ResolvedProject, JournalError, FSUtil.Service | Projects.Service>

export interface MarkdownJournalStoreOptions {
  readonly paths: Projects.Paths.PositronicPaths
  readonly maxEntryBytes?: number
  readonly maxJournalBytes?: number
  readonly now?: () => number
  readonly projectResolver: ProjectResolver
}

function asMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

export class MarkdownJournalStore {
  private readonly paths: Projects.Paths.PositronicPaths
  private readonly projectResolver: ProjectResolver
  private readonly maxEntryBytes: number
  private readonly maxJournalBytes: number
  private readonly now: () => number
  private readonly semaphores = new Map<string, Semaphore.Semaphore>()

  constructor(options: MarkdownJournalStoreOptions) {
    this.paths = options.paths
    this.projectResolver = options.projectResolver
    this.maxEntryBytes = options.maxEntryBytes ?? DEFAULT_ENTRY_BYTES
    this.maxJournalBytes = options.maxJournalBytes ?? DEFAULT_JOURNAL_BYTES
    this.now = options.now ?? (() => Date.now())
  }

  read(
    projectKeyOrName: string,
    filter?: JournalFilter,
  ): Effect.Effect<readonly JournalEntry[], JournalError, JournalRequirements> {
    const self = this
    return Effect.gen(function* () {
      const resolved = yield* self.projectResolver(projectKeyOrName)
      const document = yield* self.loadDocument(resolved)
      return document.entries.filter((entry) => matchesFilter(entry, filter))
    })
  }

  append(
    projectKeyOrName: string,
    input: AppendInput,
  ): Effect.Effect<JournalHeader, JournalError, JournalRequirements> {
    const self = this
    return Effect.gen(function* () {
      const parsed = yield* Schema.decodeUnknownEffect(AppendInput)(input).pipe(
        Effect.mapError(
          (cause) => new JournalError({ reason: "invalid-input", message: asMessage(cause) }),
        ),
      )
      const resolved = yield* self.projectResolver(projectKeyOrName)

      const entry: JournalEntry = {
        timestamp: parsed.timestamp ?? self.now(),
        author: parsed.author,
        body: parsed.body,
        ...(parsed.references !== undefined ? { references: parsed.references } : {}),
      }
      const entryBytes = Buffer.byteLength(JSON.stringify(entry), "utf8")
      if (entryBytes > self.maxEntryBytes) {
        return yield* new JournalError({
          reason: "entry-too-large",
          path: self.pathFor(resolved),
          message: `entry is ${entryBytes} bytes; max ${self.maxEntryBytes}`,
        })
      }

      const sem = self.semaphoreFor(resolved.projectKey)
      return yield* sem.withPermits(1)(
        Effect.gen(function* () {
          yield* self.acquireAppendLock(resolved)
          return yield* Effect.ensuring(
            Effect.gen(function* () {
              const document = yield* self.loadDocument(resolved)
              const header: JournalHeader = {
                ...document.header,
                lastEntryAt: entry.timestamp,
              }
              const nextDocument: JournalDocument = {
                header,
                entries: [...document.entries, entry],
              }
              const contents = renderDocument(nextDocument)
              const totalBytes = Buffer.byteLength(contents, "utf8")
              if (totalBytes > self.maxJournalBytes) {
                return yield* new JournalError({
                  reason: "journal-full",
                  path: self.pathFor(resolved),
                  message: `journal is ${totalBytes} bytes; max ${self.maxJournalBytes}`,
                })
              }
              yield* self.writePending(resolved)
              yield* self.writeAtomic(self.pathFor(resolved), contents)
              const indexed = yield* Effect.try({
                try: () =>
                  IndexSqlite.rebuildIndex(
                    JournalPaths.journalIndexPathForProject(resolved.projectRoot),
                    nextDocument.entries,
                    fingerprint(contents),
                  ),
                catch: (cause) =>
                  new JournalError({
                    reason: "io",
                    path: JournalPaths.journalIndexPathForProject(resolved.projectRoot),
                    message: asMessage(cause),
                  }),
              }).pipe(Effect.as(true), Effect.catch(() => Effect.succeed(false)))
              if (indexed) yield* self.clearPending(resolved)
              return header
            }),
            self.releaseAppendLock(resolved),
          )
        }),
      )
    })
  }

  header(
    projectKeyOrName: string,
  ): Effect.Effect<JournalHeader, JournalError, JournalRequirements> {
    const self = this
    return Effect.gen(function* () {
      const resolved = yield* self.projectResolver(projectKeyOrName)
      const document = yield* self.loadDocument(resolved)
      return document.header
    })
  }

  markdown(
    projectKeyOrName: string,
  ): Effect.Effect<string, JournalError, JournalRequirements> {
    const self = this
    return Effect.gen(function* () {
      const resolved = yield* self.projectResolver(projectKeyOrName)
      const path = self.pathFor(resolved)
      const fs = yield* FSUtil.Service
      const existing = yield* fs.readFileStringSafe(path).pipe(
        Effect.mapError(
          (cause) => new JournalError({ reason: "io", path, message: asMessage(cause) }),
        ),
      )
      if (existing !== undefined) return existing
      const document = yield* self.loadDocument(resolved)
      return renderDocument(document)
    })
  }

  list(
    projectKeyOrName: string,
  ): Effect.Effect<readonly JournalSummary[], JournalError, JournalRequirements> {
    const self = this
    return Effect.gen(function* () {
      const entries = yield* self.read(projectKeyOrName)
      return entries.map((entry) => ({
        timestamp: entry.timestamp,
        author: entry.author,
        preview: previewOf(entry.body),
      }))
    })
  }

  private semaphoreFor(projectKey: string): Semaphore.Semaphore {
    let sem = this.semaphores.get(projectKey)
    if (!sem) {
      sem = Semaphore.makeUnsafe(1)
      this.semaphores.set(projectKey, sem)
    }
    return sem
  }

  private pathFor(resolved: ResolvedProject): string {
    return JournalPaths.journalPathForProject(this.paths.home, resolved.projectRoot)
  }

  private pendingMarkerPath(resolved: ResolvedProject): string {
    return JournalPaths.pendingMarkerPathFor(this.pathFor(resolved))
  }

  private appendLockPath(resolved: ResolvedProject): string {
    return join(dirname(this.pathFor(resolved)), ".append.lock")
  }

  private acquireAppendLock(resolved: ResolvedProject): Effect.Effect<void, JournalError> {
    const path = this.appendLockPath(resolved)
    return Effect.tryPromise({
      try: async () => {
        await mkdir(dirname(path), { recursive: true, mode: 0o700 })
        for (let attempt = 0; attempt < LOCK_RETRIES; attempt += 1) {
          try {
            await writeFile(path, `${process.pid}\n`, { encoding: "utf8", mode: 0o600, flag: "wx" })
            return
          } catch (cause) {
            if (!isAlreadyExists(cause)) throw cause
          }
          const details = await stat(path).catch(() => undefined)
          if (details && Date.now() - details.mtimeMs > LOCK_STALE_MS) await rm(path, { force: true })
          await Bun.sleep(10)
        }
        throw new Error("timed out waiting for journal append lock")
      },
      catch: (cause) => new JournalError({ reason: "io", path, message: asMessage(cause) }),
    })
  }

  private releaseAppendLock(resolved: ResolvedProject): Effect.Effect<void, never> {
    return Effect.promise(() => rm(this.appendLockPath(resolved), { force: true })).pipe(Effect.catch(() => Effect.void))
  }

  private writePending(resolved: ResolvedProject): Effect.Effect<void, JournalError, never> {
    const path = this.pendingMarkerPath(resolved)
    return Effect.tryPromise({
      try: async () => {
        await mkdir(dirname(path), { recursive: true, mode: 0o700 })
        await writeFile(path, "pending\n", { mode: 0o600 })
      },
      catch: (cause) => new JournalError({ reason: "io", path, message: asMessage(cause) }),
    })
  }

  private clearPending(resolved: ResolvedProject): Effect.Effect<void, never, never> {
    const path = this.pendingMarkerPath(resolved)
    return Effect.promise(() => rm(path, { force: true })).pipe(Effect.catch(() => Effect.void))
  }

  private writeAtomic(path: string, contents: string): Effect.Effect<void, JournalError, never> {
    return Effect.tryPromise({
      try: async () => {
        const dir = dirname(path)
        await mkdir(dir, { recursive: true, mode: 0o700 })
        const temporary = join(dir, `.${basename(path)}.${crypto.randomUUID()}.tmp`)
        await writeFile(temporary, contents, { mode: 0o600 })
        await rename(temporary, path)
      },
      catch: (cause) => new JournalError({ reason: "io", path, message: asMessage(cause) }),
    }).pipe(Effect.asVoid)
  }

  private loadDocument(
    resolved: ResolvedProject,
  ): Effect.Effect<JournalDocument, JournalError, JournalRequirements> {
    const self = this
    return Effect.gen(function* () {
      const fs = yield* FSUtil.Service
      const path = self.pathFor(resolved)
      const raw = yield* fs.readFileStringSafe(path).pipe(
        Effect.mapError(
          (cause) => new JournalError({ reason: "io", path, message: asMessage(cause) }),
        ),
      )
      if (raw === undefined) {
        const now = self.now()
        return {
          header: {
            schemaVersion: JOURNAL_SCHEMA_VERSION,
            projectKey: resolved.projectKey,
            journalPointer: path,
            projectPath: resolved.projectRoot,
            displayName: resolved.displayName,
            createdAt: now,
            lastEntryAt: now,
          },
          entries: [],
        } satisfies JournalDocument
      }
      const document = parseDocument(raw)
      self.assertHeader(resolved, document.header)
      yield* self.reconcileIndex(resolved, document.entries, raw)
      return document
    })
  }

  private reconcileIndex(
    resolved: ResolvedProject,
    entries: readonly JournalEntry[],
    markdown: string,
  ): Effect.Effect<void, JournalError, never> {
    const self = this
    const indexPath = JournalPaths.journalIndexPathForProject(resolved.projectRoot)
    const fp = fingerprint(markdown)
    return Effect.gen(function* () {
      const pending = yield* Effect.promise(() =>
        Bun.file(self.pendingMarkerPath(resolved)).exists(),
      ).pipe(Effect.catch(() => Effect.succeed(false)))
      const stored = yield* Effect.try({
        try: () => IndexSqlite.readIndexFingerprint(indexPath),
        catch: () => null as string | null,
      }).pipe(Effect.catch(() => Effect.succeed(null as string | null)))
      if (pending || stored === null || stored !== fp) {
        yield* Effect.try({
          try: () => IndexSqlite.rebuildIndex(indexPath, entries, fp),
          catch: (cause) => new JournalError({ reason: "io", path: indexPath, message: asMessage(cause) }),
        })
        if (pending) {
          yield* self.clearPending(resolved)
        }
      }
    })
  }

  private assertHeader(resolved: ResolvedProject, header: JournalHeader): void {
    if (
      header.projectKey !== resolved.projectKey ||
      header.projectPath !== resolved.projectRoot ||
      header.journalPointer !== this.pathFor(resolved)
    ) {
      throw new JournalError({
        reason: "wrong-project",
        path: this.pathFor(resolved),
        message: "journal belongs to a different project",
      })
    }
  }
}

export interface JournalDocument {
  readonly header: JournalHeader
  readonly entries: readonly JournalEntry[]
}

function entryBlock(entry: JournalEntry): string {
  const references = entry.references?.length ? `\n\nReferences: ${entry.references.join(", ")}` : ""
  return `${ENTRY_PREFIX}${encodeMetadata(entry)}${HEADER_SUFFIX}\n## ${new Date(entry.timestamp).toISOString()} | ${entry.author}\n\n${entry.body}${references}\n`
}

function renderDocument(document: JournalDocument): string {
  const blocks = document.entries.map(entryBlock)
  const header = `${HEADER_PREFIX}${encodeMetadata(document.header)}${HEADER_SUFFIX}`
  const title = `# ${document.header.displayName} Journal`
  return blocks.length === 0
    ? `${title}\n\n${header}\n`
    : `${title}\n\n${header}\n\n${blocks.join("\n---\n")}\n`
}

function parseDocument(markdown: string): JournalDocument {
  const headerMatch = new RegExp(
    `^${escapeRegex(HEADER_PREFIX)}(.*?)${escapeRegex(HEADER_SUFFIX)}$`,
    "m",
  ).exec(markdown)
  if (!headerMatch?.[1]) {
    throw new JournalError({
      reason: "missing-header",
      message: "journal header marker not found",
    })
  }
  let header: JournalHeader
  try {
    const decoded = decodeMetadata<JournalHeader>(headerMatch[1])
    header = Schema.decodeUnknownSync(JournalHeader)(decoded)
  } catch (cause) {
    throw new JournalError({
      reason: "corrupt-header",
      message: asMessage(cause),
    })
  }
  const headerEnd = (headerMatch.index ?? 0) + headerMatch[0].length
  const remainder = markdown.slice(headerEnd)
  const blocks = remainder.split(/\n---\n/)
  const entries: JournalEntry[] = []
  for (const block of blocks) {
    const trimmed = block.trim()
    if (!trimmed.startsWith(ENTRY_PREFIX)) continue
    const match = new RegExp(
      `^${escapeRegex(ENTRY_PREFIX)}(.*?)${escapeRegex(HEADER_SUFFIX)}`,
    ).exec(trimmed)
    if (!match?.[1]) continue
    try {
      const decoded = decodeMetadata<JournalEntry>(match[1])
      entries.push(Schema.decodeUnknownSync(JournalEntry)(decoded))
    } catch (cause) {
      throw new JournalError({
        reason: "corrupt-entry",
        message: asMessage(cause),
      })
    }
  }
  return { header, entries }
}

function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function isAlreadyExists(cause: unknown): cause is NodeJS.ErrnoException {
  return cause instanceof Error && "code" in cause && cause.code === "EEXIST"
}

export * as MarkdownStore from "./markdown-store"
