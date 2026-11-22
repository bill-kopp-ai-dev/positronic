import { constants } from "node:fs"
import { createHash } from "node:crypto"
import { Schema } from "effect"
import { lstat, open, opendir, readFile, realpath } from "node:fs/promises"
import type { FileHandle } from "node:fs/promises"
import { isAbsolute, relative, resolve, sep } from "node:path"
import * as Capsule from "./capsule"
import { GitignoreMatcher, isHardExcluded, isSensitive, isVisibleEntry, loadSensitivePatterns } from "./tree"

export type InventoryReason =
  | "root-invalid"
  | "root-changed"
  | "policy-changed"
  | "gitignore-unavailable"
  | "confinement-unavailable"
  | "mount-boundary"
  | "permission-denied"
  | "io-error"
  | "entry-limit"
  | "depth-limit"
  | "time-limit"
  | "root-overlap"

export interface InventoryResult {
  readonly coverage: "complete" | "partial" | "unavailable"
  readonly logicalBytes: number
  readonly files: number
  readonly directories: number
  readonly entriesVisited: number
  readonly reason?: InventoryReason
}

export interface InventoryTarget {
  readonly projectKey: string
  readonly projectRoot: string
  readonly rootDevice: string
  readonly rootInode: string
  readonly policy: Capsule.ProjectPolicy
  readonly policyRevision: string
}

export interface InventoryOptions {
  readonly maxEntries?: number
  readonly maxDepth?: number
  readonly maxDurationMs?: number
  readonly now?: () => number
  readonly protectedPaths?: readonly string[]
}

const directoryFlags = constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW
// Linux O_PATH is not exposed in Node's constants; it pins an inode for fstat without opening file contents.
const fileFlags = 0x200000 | constants.O_NOFOLLOW
const gitignoreFlags = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
const MAX_GITIGNORE_BYTES = 64 * 1024
const MAX_CAPSULE_FILE_BYTES = 1024 * 1024

export async function readPolicy(projectRoot: string): Promise<Capsule.ProjectPolicy> {
  const root = await open(projectRoot, directoryFlags)
  try {
    const rootMountID = await mountID(root.fd)
    if (!rootMountID) throw new Error("project mount identity is unavailable")
    const capsule = await open(`/proc/self/fd/${root.fd}/.positronic`, directoryFlags)
    try {
      if ((await mountID(capsule.fd)) !== rootMountID) throw new Error("project capsule crosses a mount boundary")
      const config = await readCapsuleFile(capsule.fd, "project.json", rootMountID, false)
      Schema.decodeUnknownSync(Schema.fromJsonString(Capsule.ProjectConfig))(config)
      const policy = await readCapsuleFile(capsule.fd, "policy.json", rootMountID, true)
      const parsedPolicy = policy === undefined
        ? Capsule.DEFAULT_POLICY
        : Schema.decodeUnknownSync(Schema.fromJsonString(Capsule.ProjectPolicy))(policy)
      const invalidSensitivePath = Capsule.validateSensitivePaths(
        parsedPolicy.sensitivePaths ?? Capsule.DEFAULT_SENSITIVE_PATHS,
      )
      if (invalidSensitivePath) throw new Error("project policy contains an invalid sensitive path")
      return parsedPolicy
    } finally {
      await capsule.close().catch(() => undefined)
    }
  } finally {
    await root.close().catch(() => undefined)
  }
}

export async function measure(target: InventoryTarget, options: InventoryOptions = {}): Promise<InventoryResult> {
  if (process.platform !== "linux" || constants.O_DIRECTORY === undefined || constants.O_NOFOLLOW === undefined)
    return unavailable("confinement-unavailable")

  const maxEntries = Number.isFinite(options.maxEntries)
    ? Math.min(50_000, Math.max(1, Math.floor(options.maxEntries!)))
    : 50_000
  const maxDepth = Number.isFinite(options.maxDepth)
    ? Math.min(64, Math.max(1, Math.floor(options.maxDepth!)))
    : 64
  const maxDurationMs = Number.isFinite(options.maxDurationMs)
    ? Math.min(3000, Math.max(1, options.maxDurationMs!))
    : 3000
  const now = options.now ?? (() => performance.now())
  const startedAt = now()
  const counters = { bytes: 0n, files: 0, directories: 0, entriesVisited: 0 }
  let partialReason: InventoryReason | undefined
  const markPartial = (reason: InventoryReason) => {
    partialReason ??= reason
  }

  const rootHandle = await open(target.projectRoot, directoryFlags).catch(() => undefined)
  if (!rootHandle) {
    const current = await lstat(target.projectRoot, { bigint: true }).catch(() => undefined)
    return current && (current.isSymbolicLink() || current.dev.toString() !== target.rootDevice || current.ino.toString() !== target.rootInode)
      ? unavailable("root-changed")
      : unavailable("root-invalid")
  }

  try {
    const rootStat = await rootHandle.stat({ bigint: true }).catch(() => undefined)
    if (!rootStat?.isDirectory() || rootStat.dev.toString() !== target.rootDevice || rootStat.ino.toString() !== target.rootInode)
      return unavailable("root-changed")

    const rootMountID = await mountID(rootHandle.fd)
    if (!rootMountID) return unavailable("confinement-unavailable")
    const rootFDPath = `/proc/self/fd/${rootHandle.fd}`
    const gitignore = await readGitignore(rootFDPath, rootMountID)
    if (gitignore === undefined) return unavailable("gitignore-unavailable")
    const matcher = new GitignoreMatcher(gitignore.lines)
    const sensitive = loadSensitivePatterns(target.policy)
    const protectedRelPaths = (options.protectedPaths ?? [])
      .map((path) => relative(target.projectRoot, resolve(path)))
      .filter((path) => path && path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path))
      .map((path) => path.split(sep).join("/"))

    if (protectedRelPaths.some((path) => path === ".")) return unavailable("root-overlap")

    const visit = async (directory: FileHandle, relDirectory: string, depth: number): Promise<void> => {
      if (partialReason === "entry-limit" || partialReason === "time-limit") return
      const dir = await opendir(`/proc/self/fd/${directory.fd}`).catch((cause) => {
        markPartial(reasonFor(cause))
        return undefined
      })
      if (!dir) return
      try {
        for await (const entry of dir) {
          if (now() - startedAt >= maxDurationMs) {
            markPartial("time-limit")
            return
          }
          if (counters.entriesVisited >= maxEntries) {
            markPartial("entry-limit")
            return
          }
          counters.entriesVisited++
          const relPath = relDirectory === "." ? entry.name : `${relDirectory}/${entry.name}`
          if (protectedRelPaths.some((path) => path === relPath || path.startsWith(`${relPath}/`))) continue
          if (isHardExcluded(relPath)) continue

          const entryPath = `/proc/self/fd/${directory.fd}/${entry.name}`
          const before = await lstat(entryPath, { bigint: true }).catch((cause) => {
            if (isSymlinkError(cause)) return undefined
            markPartial(reasonFor(cause))
            return undefined
          })
          if (!before || before.isSymbolicLink()) continue
          const isDirectory = before.isDirectory()
          if (!isVisibleEntry({ entry: entry.name, relPath, matcher, includeHidden: false, isDir: isDirectory })) continue
          if (isSensitive(sensitive, relPath) || (isDirectory && sensitive.some((pattern) => isSensitive([pattern], `${relPath}/__probe__`)))) {
            continue
          }
          if (!before.isDirectory() && !before.isFile()) continue

          const child = await open(entryPath, isDirectory ? directoryFlags : fileFlags).catch((cause) => {
            if (isSymlinkError(cause)) return undefined
            markPartial(reasonFor(cause))
            return undefined
          })
          if (!child) continue
          try {
            const after = await child.stat({ bigint: true }).catch(() => undefined)
            if (!after || after.dev !== before.dev || after.ino !== before.ino || after.mode !== before.mode) {
              markPartial("io-error")
              continue
            }
            if (after.isFile()) {
              counters.files++
              counters.bytes += after.size
              continue
            }
            if (!after.isDirectory()) continue

            counters.directories++
            const childMountID = await mountID(child.fd)
            if (!childMountID) {
              markPartial("confinement-unavailable")
              continue
            }
            if (childMountID !== rootMountID) {
              markPartial("mount-boundary")
              continue
            }
            if (depth + 1 >= maxDepth) {
              markPartial("depth-limit")
              continue
            }
            await visit(child, relPath, depth + 1)

            const pathAfter = await open(entryPath, directoryFlags).catch(() => undefined)
            if (!pathAfter) {
              markPartial("io-error")
              continue
            }
            try {
              const pathStat = await pathAfter.stat({ bigint: true }).catch(() => undefined)
              const pathMountID = await mountID(pathAfter.fd)
              if (
                !pathStat ||
                pathStat.dev !== after.dev ||
                pathStat.ino !== after.ino ||
                pathMountID !== childMountID
              ) markPartial("io-error")
            } finally {
              await pathAfter.close().catch(() => undefined)
            }
          } finally {
            await child.close().catch(() => undefined)
          }
        }
      } catch (cause) {
        markPartial(reasonFor(cause))
      } finally {
        await dir.close().catch(() => undefined)
      }
    }

    await visit(rootHandle, ".", 0)

    const gitignoreAfter = await readGitignore(rootFDPath, rootMountID)
    if (gitignoreAfter === undefined) return unavailable("gitignore-unavailable")
    if (gitignoreAfter.revision !== gitignore.revision) return unavailable("policy-changed")
    if (now() - startedAt >= maxDurationMs) markPartial("time-limit")

    const rootAfter = await open(target.projectRoot, directoryFlags).catch(() => undefined)
    const canonicalAfter = await realpath(target.projectRoot).catch(() => undefined)
    if (!rootAfter || canonicalAfter !== target.projectRoot) {
      await rootAfter?.close().catch(() => undefined)
      return unavailable("root-changed")
    }
    try {
      const rootPathStat = await rootAfter.stat({ bigint: true }).catch(() => undefined)
      if (
        !rootPathStat ||
        rootPathStat.dev.toString() !== target.rootDevice ||
        rootPathStat.ino.toString() !== target.rootInode ||
        (await mountID(rootAfter.fd)) !== rootMountID
      ) return unavailable("root-changed")
    } finally {
      await rootAfter.close().catch(() => undefined)
    }

    if (counters.bytes > BigInt(Number.MAX_SAFE_INTEGER)) {
      return unavailable("io-error")
    }
    return result(counters, partialReason, Number(counters.bytes))
  } finally {
    await rootHandle.close().catch(() => undefined)
  }
}

async function readGitignore(rootFDPath: string, rootMountID: string): Promise<{ lines: string[]; revision: string } | undefined> {
  const handle = await open(`${rootFDPath}/.gitignore`, gitignoreFlags).catch((cause) => {
    if (errorCode(cause) === "ENOENT") return undefined
    return null
  })
  if (handle === undefined) return { lines: [], revision: createHash("sha256").update("").digest("hex") }
  if (handle === null) return undefined
  try {
    const stat = await handle.stat({ bigint: true }).catch(() => undefined)
    if (!stat?.isFile() || stat.size > BigInt(MAX_GITIGNORE_BYTES) || (await mountID(handle.fd)) !== rootMountID)
      return undefined
    const contents = await readBounded(handle, MAX_GITIGNORE_BYTES).catch(() => undefined)
    if (contents === undefined) return undefined
    return {
      lines: contents.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0 && !line.startsWith("#")),
      revision: createHash("sha256").update(contents).digest("hex"),
    }
  } finally {
    await handle.close().catch(() => undefined)
  }
}

async function readCapsuleFile(
  capsuleFD: number,
  name: string,
  rootMountID: string,
  optional: boolean,
): Promise<string | undefined> {
  const handle = await open(`/proc/self/fd/${capsuleFD}/${name}`, gitignoreFlags).catch((cause) => {
    if (optional && errorCode(cause) === "ENOENT") return undefined
    throw cause
  })
  if (!handle) return undefined
  try {
    const stat = await handle.stat({ bigint: true })
    if (!stat.isFile() || stat.size > BigInt(MAX_CAPSULE_FILE_BYTES) || (await mountID(handle.fd)) !== rootMountID)
      throw new Error("project capsule metadata is outside its allowed file boundary")
    const content = await readBounded(handle, MAX_CAPSULE_FILE_BYTES)
    if (content === undefined) throw new Error("project capsule metadata exceeds its size limit")
    return content
  } finally {
    await handle.close().catch(() => undefined)
  }
}

async function readBounded(handle: FileHandle, maxBytes: number): Promise<string | undefined> {
  const chunks: Buffer[] = []
  let bytesRead = 0
  while (bytesRead <= maxBytes) {
    const chunk = Buffer.alloc(Math.min(8192, maxBytes + 1 - bytesRead))
    const result = await handle.read(chunk, 0, chunk.length, null)
    if (result.bytesRead === 0) break
    bytesRead += result.bytesRead
    if (bytesRead > maxBytes) return undefined
    chunks.push(chunk.subarray(0, result.bytesRead))
  }
  return Buffer.concat(chunks, bytesRead).toString("utf8")
}

async function mountID(fd: number): Promise<string | undefined> {
  const info = await readFile(`/proc/self/fdinfo/${fd}`, "utf8").catch(() => undefined)
  return info ? /^mnt_id:\s+(\d+)$/m.exec(info)?.[1] : undefined
}

export function unavailable(reason: InventoryReason): InventoryResult {
  return { coverage: "unavailable", logicalBytes: 0, files: 0, directories: 0, entriesVisited: 0, reason }
}

function result(
  counters: { bytes: bigint; files: number; directories: number; entriesVisited: number },
  reason: InventoryReason | undefined,
  bytes: number,
): InventoryResult {
  return {
    coverage: reason ? "partial" : "complete",
    logicalBytes: bytes,
    files: counters.files,
    directories: counters.directories,
    entriesVisited: counters.entriesVisited,
    ...(reason ? { reason } : {}),
  }
}

function reasonFor(cause: unknown): InventoryReason {
  return errorCode(cause) === "EACCES" || errorCode(cause) === "EPERM" ? "permission-denied" : "io-error"
}

function errorCode(cause: unknown): string | undefined {
  return typeof cause === "object" && cause !== null && "code" in cause && typeof cause.code === "string"
    ? cause.code
    : undefined
}

function isSymlinkError(cause: unknown): boolean {
  return errorCode(cause) === "ELOOP"
}
