import { lstat, readdir, readFile, statfs } from "node:fs/promises"
import { join, parse, resolve } from "node:path"
import { Note } from "./note"
import { Effect } from "effect"
import { FileLock } from "@positronic/platform/file-lock"

export interface Policy {
  readonly warnBytes: number
  readonly criticalBytes: number
  readonly hardBytes: number
  readonly totalBytes: number
  readonly recoveryBytes: number
}
export const defaults: Policy = {
  warnBytes: 12 * 1024 * 1024,
  criticalBytes: 14 * 1024 * 1024,
  hardBytes: Note.LIMITS.bundleBytes,
  totalBytes: Note.LIMITS.totalBytes,
  recoveryBytes: Note.LIMITS.recoveryBytes,
}

/** Overrides may reduce the approved ceilings. Raising them requires a policy decision. */
export function policy(input: Partial<Policy> = {}): Policy {
  const value = { ...defaults, ...input }
  if (Object.keys(input).some((key) => !(key in defaults)) ||
    Object.values(value).some((n) => !Number.isSafeInteger(n) || n <= 0) ||
    value.warnBytes >= value.criticalBytes || value.criticalBytes > value.hardBytes ||
    value.hardBytes > Note.LIMITS.bundleBytes || value.totalBytes > Note.LIMITS.totalBytes ||
    value.totalBytes < value.hardBytes || value.recoveryBytes < Note.LIMITS.recoveryBytes ||
    value.recoveryBytes >= value.hardBytes)
    throw Note.fail("invalid-input", "journal-disk-policy")
  return value
}

export interface Usage { apparentBytes: number; allocatedBytes: number; files: number }
export interface Category extends Usage { category: string; enforcement: "journal" | "observed" }

export async function assertPath(path: string) {
  const absolute = resolve(path)
  let current = parse(absolute).root
  for (const part of absolute.slice(current.length).split("/").filter(Boolean)) {
    current = join(current, part)
    const info = await lstat(current).catch((cause: NodeJS.ErrnoException) => {
      if (cause.code === "ENOENT") return undefined
      throw cause
    })
    if (!info) return
    if (info.isSymbolicLink()) throw Note.fail("conflict", "unsafe-path")
  }
}

/** No symlink traversal. Shared files/hardlinks are counted once across categories. */
export async function inventory(roots: readonly { path: string; category: string; enforcement: Category["enforcement"] }[]) {
  const seen = new Set<string>()
  const categories = new Map<string, Category>()
  let remaining = 32_768
  const walk = async (path: string, category: string, enforcement: Category["enforcement"]): Promise<void> => {
    if (--remaining < 0) throw Note.fail("journal-full", "inventory-limit")
    const info = await lstat(path).catch((cause: NodeJS.ErrnoException) => {
      if (cause.code === "ENOENT") return undefined
      throw cause
    })
    if (!info) return
    if (info.isSymbolicLink()) throw Note.fail("conflict", "unsafe-path")
    const identity = `${info.dev}:${info.ino}`
    if (seen.has(identity)) return
    seen.add(identity)
    if (info.isDirectory()) {
      for (const name of (await readdir(path)).sort()) {
        const childCategory = name === "_archive" ? "archive" : name === ".git" ? "git" : category
        await walk(join(path, name), childCategory, enforcement)
      }
      return
    }
    if (!info.isFile()) throw Note.fail("conflict", "unsafe-path")
    const key = `${enforcement}:${category}`
    const usage = categories.get(key) ?? { category, enforcement, apparentBytes: 0, allocatedBytes: 0, files: 0 }
    usage.apparentBytes += info.size
    usage.allocatedBytes += info.blocks * 512
    usage.files++
    categories.set(key, usage)
  }
  for (const root of roots) {
    await assertPath(root.path)
    await walk(root.path, root.category, root.enforcement)
  }
  return [...categories.values()]
}

/** Outstanding canonical intents remain reserved while the outbox admits growth under the same lock. */
export async function reserved(home: string) {
  const root = join(home, "journal-state")
  await assertPath(root)
  const entries = await readdir(root, { withFileTypes: true }).catch((cause: NodeJS.ErrnoException) => {
    if (cause.code === "ENOENT") return []
    throw cause
  })
  let total = 0
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const path = join(root, entry.name, "state.json")
    await assertPath(path)
    const info = await lstat(path).catch((cause: NodeJS.ErrnoException) => {
      if (cause.code === "ENOENT") return undefined
      throw cause
    })
    if (!info) continue
    if (!info.isFile() || info.size > Note.LIMITS.bundleBytes) throw Note.fail("corrupt", "state-invalid")
    const value: unknown = JSON.parse(await readFile(path, "utf8"))
    if (!value || typeof value !== "object" || !("operations" in value) || !Array.isArray(value.operations))
      throw Note.fail("corrupt", "state-invalid")
    for (const operation of value.operations) {
      if (!operation || typeof operation !== "object" || !("reservedBytes" in operation) ||
        typeof operation.reservedBytes !== "number" || !Number.isSafeInteger(operation.reservedBytes) || operation.reservedBytes < 0)
        throw Note.fail("corrupt", "state-invalid")
      total += operation.reservedBytes
    }
  }
  return total
}

export async function usage(home: string, sharedIndex?: string) {
  const categories = await inventory([
    { path: join(home, "journals"), category: "notes-and-index", enforcement: "journal" },
    { path: join(home, "journal-state"), category: "state-and-outbox", enforcement: "journal" },
    { path: join(home, "journal-backups"), category: "backups", enforcement: "journal" },
    { path: join(home, "memory"), category: "memory-generations-and-state", enforcement: "observed" },
    { path: join(home, "heartbeats"), category: "heartbeat-state", enforcement: "observed" },
    ...(sharedIndex ? ["", "-wal", "-shm"].map((suffix) => ({ path: sharedIndex + suffix, category: "shared-project-index", enforcement: "observed" as const })) : []),
  ])
  const disk = await statfs(home)
  return {
    categories,
    journalBytes: categories.filter((item) => item.enforcement === "journal").reduce((n, item) => n + item.apparentBytes, 0),
    observedBytes: categories.filter((item) => item.enforcement === "observed").reduce((n, item) => n + item.apparentBytes, 0),
    allocatedBytes: categories.reduce((n, item) => n + item.allocatedBytes, 0),
    availableBytes: disk.bavail * disk.bsize,
    coverage: "partial" as const,
    memoryQuotaEnforced: false as const,
    retention: "retain-all-until-policy" as const,
  }
}

export function admit(input: { local: number; total: number; reserved: number; growth: number; available: number }, limits = defaults) {
  policy(limits)
  if (Object.values(input).some((value) => !Number.isSafeInteger(value) || value < 0))
    throw Note.fail("invalid-input", "journal-reservation")
  if (input.local + input.growth + limits.recoveryBytes > limits.hardBytes ||
    input.total + input.reserved + input.growth + limits.recoveryBytes > limits.totalBytes ||
    input.available < input.reserved + input.growth + limits.recoveryBytes)
    throw Note.fail("journal-full", "journal-disk-capacity")
}

/** Managed backup/export growth participates in the same admission lock as notes and outbox. */
export async function withAdmission<A>(home: string, growth: number, work: () => Promise<A>): Promise<A> {
  await assertPath(join(home, "journal-state"))
  return Effect.runPromise(FileLock.withLock(join(home, "journal-state"), ".write-lock", Effect.tryPromise({
    try: async () => {
      const categories = await inventory([
        { path: join(home, "journals"), category: "journal", enforcement: "journal" },
        { path: join(home, "journal-state"), category: "state", enforcement: "journal" },
        { path: join(home, "journal-backups"), category: "backups", enforcement: "journal" },
      ])
      const disk = await statfs(home)
      admit({ local: 0, total: categories.reduce((n, item) => n + item.apparentBytes, 0),
        reserved: await reserved(home), growth, available: disk.bavail * disk.bsize })
      return work()
    },
    catch: (cause) => cause instanceof Note.Error ? cause : Note.fail("io", "journal-backup-admission"),
  }).pipe(Effect.uninterruptible)).pipe(Effect.mapError((cause) => cause instanceof Note.Error ? cause : Note.fail("io", "journal-busy"))))
}

export * as JournalDisk from "./disk"
