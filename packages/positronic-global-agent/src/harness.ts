import { constants } from "node:fs"
import { lstat, mkdir, open, realpath, rename, rm, writeFile } from "node:fs/promises"
import { dirname, join, relative, resolve, sep } from "node:path"
import { createHash, randomBytes } from "node:crypto"
import { Effect, Schema } from "effect"
import { FileLock } from "@positronic/platform/file-lock"
import { agentsPath, soulPath, soulVersionsPath, userPath } from "./paths"

export const DocumentId = Schema.Literals(["agents", "soul", "user"])
export type DocumentId = typeof DocumentId.Type
export const Revision = Schema.NullOr(Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)))
export const WriteInput = Schema.Struct({ content: Schema.String, expectedRevision: Revision })
export type WriteInput = typeof WriteInput.Type
export const Document = Schema.Struct({
  id: DocumentId,
  filename: Schema.String,
  path: Schema.String,
  exists: Schema.Boolean,
  content: Schema.String,
  revision: Revision,
  runtimeLimit: Schema.Number,
  writeLimit: Schema.Number,
})
export type Document = typeof Document.Type
export const MAX_BYTES = 1024 * 1024
export const LOCK = ".agent-harness.lock"
export class Error extends Schema.TaggedErrorClass<Error>()("PositronicHarnessError", {
  reason: Schema.Literals(["invalid-input", "encoding", "write-limit", "too-large", "revision", "path", "busy", "io"]),
  message: Schema.String,
}) {}

const definitions = {
  agents: { filename: "AGENTS.md", path: agentsPath, limit: 8_000 },
  soul: { filename: "SOUL.md", path: soulPath, limit: 6_000 },
  user: { filename: "USER.md", path: userPath, limit: 6_000 },
} as const
const fail = (reason: Error["reason"], message: string) => new Error({ reason, message })
const io = (cause: unknown) => (cause instanceof Error ? cause : fail("io", "Harness storage operation failed"))
const attempt = <A>(run: () => Promise<A>) => Effect.tryPromise({ try: run, catch: io })
const hash = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex")
const stat = (path: string) =>
  lstat(path).catch((cause: NodeJS.ErrnoException) => {
    if (cause.code === "ENOENT") return undefined
    throw cause
  })

function definition(id: DocumentId) {
  if (!Object.hasOwn(definitions, id)) throw fail("invalid-input", "Unknown harness document")
  return definitions[id]
}

// Canonicalize the configured host root, including a not-yet-created suffix.
// Symlinks at/above that boundary are trusted; every component below is checked.
async function physicalRoot(home: string): Promise<string> {
  const parent = dirname(home)
  return realpath(home).catch(async (cause: NodeJS.ErrnoException) => {
    if (cause.code !== "ENOENT" || parent === home) throw cause
    return join(await physicalRoot(parent), relative(parent, home))
  })
}

async function check(root: string, path: string, kind: "file" | "directory") {
  const parts = relative(root, path).split(sep).filter(Boolean)
  if (parts.includes("..")) throw fail("path", "Harness path is outside the configured root")
  for (const [index, part] of parts.entries()) {
    const entry = await stat(join(root, ...parts.slice(0, index), part))
    if (!entry) continue
    if (
      entry.isSymbolicLink() ||
      (index === parts.length - 1 && kind === "file" ? !entry.isFile() : !entry.isDirectory())
    ) {
      throw fail("path", "Harness path must use regular files and directories without symlinks")
    }
  }
}

async function checkPaths(root: string, id: DocumentId) {
  await check(root, definitions[id].path(root), "file")
  await check(root, soulVersionsPath(root), "directory")
  await check(root, join(root, LOCK), "directory")
  await check(root, join(root, LOCK, "owner.json"), "file")
  await check(root, join(root, `${LOCK}.recovery`), "directory")
}

async function read(root: string, home: string, id: DocumentId): Promise<Document> {
  const def = definition(id)
  await checkPaths(root, id)
  const handle = await open(def.path(root), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK).catch(
    (cause: NodeJS.ErrnoException) => {
      if (cause.code === "ENOENT") return undefined
      if (cause.code === "ELOOP") throw fail("path", "Harness document cannot be a symlink")
      throw cause
    },
  )
  const base = { id, filename: def.filename, path: def.path(home), runtimeLimit: def.limit, writeLimit: def.limit }
  if (!handle) return { ...base, exists: false, content: "", revision: null }
  return Promise.resolve()
    .then(async () => {
      const info = await handle.stat()
      if (!info.isFile()) throw fail("path", "Harness document must be a regular file")
      if (info.size > MAX_BYTES) throw fail("too-large", "Harness document exceeds the 1 MiB read limit")
      const bytes = Buffer.alloc(MAX_BYTES + 1)
      let length = 0
      while (length < bytes.length) {
        const chunk = await handle.read(bytes, length, bytes.length - length, null)
        if (!chunk.bytesRead) break
        length += chunk.bytesRead
      }
      if (length > MAX_BYTES) throw fail("too-large", "Harness document exceeds the 1 MiB read limit")
      const content = await Promise.resolve()
        .then(() => new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes.subarray(0, length)))
        .catch(() => {
          throw fail("encoding", "Harness document must contain valid UTF-8")
        })
      return { ...base, exists: true, content, revision: hash(bytes.subarray(0, length)) }
    })
    .finally(() => handle.close())
}

export function readDocument(home: string, id: DocumentId): Effect.Effect<Document, Error> {
  return attempt(async () => {
    definition(id)
    return read(await physicalRoot(resolve(home)), home, id)
  })
}

// Legacy writes omit CAS, but use precisely the same lock and publication path.
export function writeDocument(
  home: string,
  id: DocumentId,
  input: WriteInput,
  legacy = false,
): Effect.Effect<Document, Error> {
  return Effect.gen(function* () {
    const def = yield* Effect.try({
      try: () => definition(id),
      catch: io,
    })
    if (
      !input ||
      typeof input.content !== "string" ||
      (!legacy &&
        input.expectedRevision !== null &&
        (typeof input.expectedRevision !== "string" || !/^[a-f0-9]{64}$/.test(input.expectedRevision)))
    ) {
      return yield* fail("invalid-input", "Content and expectedRevision are required")
    }
    if (!input.content.isWellFormed())
      return yield* fail("encoding", "Content must not contain isolated UTF-16 surrogates")
    if (input.content.length > def.limit)
      return yield* fail("write-limit", `${def.filename} exceeds its ${def.limit} UTF-16 unit write limit`)
    if (Buffer.byteLength(input.content) > MAX_BYTES) return yield* fail("too-large", "Harness document exceeds 1 MiB")
    const root = yield* attempt(async () => {
      const root = await physicalRoot(resolve(home))
      await checkPaths(root, id)
      return root
    })
    const publish = attempt(async () => {
      const previous = await read(root, home, id)
      if (!legacy && previous.revision !== input.expectedRevision)
        throw fail("revision", "Harness document changed; retain the draft and reconcile manually")
      if (previous.exists && previous.content === input.content) return previous
      await checkPaths(root, id)
      await mkdir(dirname(def.path(root)), { recursive: true, mode: 0o700 })
      if (previous.exists) {
        await mkdir(soulVersionsPath(root), { recursive: true, mode: 0o700 })
        await checkPaths(root, id)
        await writeFile(
          join(
            soulVersionsPath(root),
            `${def.filename.slice(0, -3)}-${new Date().toISOString().replaceAll(/[:.]/g, "-")}-${randomBytes(6).toString("hex")}.md`,
          ),
          previous.content,
          { flag: "wx", mode: 0o600 },
        )
      }
      const temporary = `${def.path(root)}.${randomBytes(12).toString("hex")}.tmp`
      return Promise.resolve()
        .then(async () => {
          await writeFile(temporary, input.content, { flag: "wx", mode: 0o600 })
          const latest = await read(root, home, id)
          if (latest.revision !== previous.revision)
            throw fail("revision", "Harness document changed before publication")
          await checkPaths(root, id)
          await rename(temporary, def.path(root))
          return { ...previous, exists: true, content: input.content, revision: hash(Buffer.from(input.content)) }
        })
        .finally(() => rm(temporary, { force: true }))
    })
    // A Promise may finish after fiber cancellation. Keep publication and lock
    // ownership together until all filesystem work and cleanup have finished.
    return yield* FileLock.withLock(root, LOCK, Effect.uninterruptible(publish)).pipe(
      Effect.mapError((cause) =>
        cause instanceof Error
          ? cause
          : fail(cause.reason === "busy" ? "busy" : "io", "Harness storage lock unavailable"),
      ),
    )
  })
}

export * as Harness from "./harness"
