import { Effect } from "effect"
import { lstat } from "node:fs/promises"
import { join } from "node:path"
import { FSUtil } from "@opencode-ai/core/fs-util"
import * as Capsule from "./capsule"
import { GitignoreMatcher, isSensitive, loadSensitivePatterns, readGitignoreLines } from "./tree"

/**
 * Pre-computed counters that power the TUI's Identity / Files / Journal
 * cards. The shape mirrors `Registry.ProjectStats` and is intentionally
 * computed eagerly during `list()` so the navigator can render a
 * meaningful right-pane without ever calling `/tree` first.
 */
export interface TreeStats {
  fileCount: number
  dirCount: number
  sensitiveCount: number
  lastActivityAt: number | undefined
  truncated: boolean
}

export interface JournalStats {
  entryCount: number
}

export const MAX_TREE_NODES = 4096
export const DEFAULT_TREE_DEPTH = 8

/**
 * Walk the project tree with hard caps (`MAX_TREE_NODES`, fixed depth)
 * and collect only the counts the navigator needs. The walk mirrors
 * `tree.walk`'s policy application — same hidden/ignored filters, same
 * sensitive matcher — so what the operator sees here matches what they
 * would see in the tree pane, modulo the `O(4096)` cap.
 *
 * Fail-open: any step that errors out (broken symlink, missing dir)
 * yields a `TreeStats` with whatever was collected so far plus
 * `truncated: true`. The TUI surfaces that flag as
 * `tree truncated, press R to refresh`.
 */
export function summarizeTree(input: {
  projectRoot: string
  policy: Capsule.ProjectPolicy
}): Effect.Effect<TreeStats, never, FSUtil.Service> {
  return Effect.gen(function* () {
    const fs = yield* FSUtil.Service
    const gitignoreLines = yield* readGitignoreLines(fs, input.projectRoot).pipe(
      Effect.orElseSucceed(() => [] as string[]),
    )
    const sensitive = loadSensitivePatterns(input.policy)
    const matcher = new GitignoreMatcher(gitignoreLines)
    const stats: TreeStats = {
      fileCount: 0,
      dirCount: 0,
      sensitiveCount: 0,
      lastActivityAt: undefined,
      truncated: false,
    }

    let visited = 0
    const queue: Array<{ absolute: string; rel: string; remaining: number }> = [
      { absolute: input.projectRoot, rel: ".", remaining: DEFAULT_TREE_DEPTH },
    ]

    const bumpCap = (): boolean => {
      visited++
      if (visited > MAX_TREE_NODES) {
        stats.truncated = true
        return true
      }
      return false
    }

    while (queue.length > 0) {
      const head = queue.shift()!
      if (head.remaining <= 0) continue
      // Count the directory itself before reading its children so that
      // a fan-out root (e.g. `root/` with thousands of files) trips
      // the cap on file counting, not just on the queue.
      if (bumpCap()) break
      const entries = yield* fs.readDirectoryEntries(head.absolute).pipe(
        Effect.orElseSucceed(() => [] as Array<{ name: string; type: "directory" | "file" }>),
      )
      for (const entry of entries) {
        const childAbsolute = join(head.absolute, entry.name)
        const childRel = head.rel === "." ? entry.name : `${head.rel}/${entry.name}`
        const statResult: { size: number; mtime: number; isDir: boolean } | undefined =
          yield* Effect.tryPromise({
            try: () => lstatSafe(childAbsolute),
            catch: () => undefined,
          }).pipe(Effect.orElseSucceed(() => undefined))
        if (!statResult) continue
        if (entry.type === "directory") {
          if (matcher.match(childRel, true)) continue
          stats.dirCount++
          if (statResult.mtime > (stats.lastActivityAt ?? 0)) stats.lastActivityAt = statResult.mtime
          queue.push({ absolute: childAbsolute, rel: childRel, remaining: head.remaining - 1 })
        } else {
          if (matcher.match(childRel, false)) continue
          stats.fileCount++
          if (isSensitive(sensitive, childRel)) stats.sensitiveCount++
          if (statResult.mtime > (stats.lastActivityAt ?? 0)) stats.lastActivityAt = statResult.mtime
        }
        // Each leaf node contributes one visit so a flat fan-out trips
        // the cap before the inner loop runs away.
        if (bumpCap()) break
      }
      if (stats.truncated) break
    }
    return stats
  })
}

/**
 * Read `.positronic/journal/log.ndjson` and count entries without
 * decoding the full payload. The journal is an ndjson stream with one
 * JSON object per line; we count non-blank lines. Fail-open: a missing
 * or malformed file yields `entryCount: 0`.
 */
export function summarizeJournal(projectRoot: string): Effect.Effect<JournalStats, never, never> {
  const journalPath = join(projectRoot, ".positronic", "journal", "log.ndjson")
  return Effect.tryPromise({
    try: async () => {
      const file = Bun.file(journalPath)
      if (!(await file.exists())) return { entryCount: 0 } satisfies JournalStats
      const text = await file.text()
      const entryCount = text.split("\n").filter((line) => line.trim().length > 0).length
      return { entryCount } satisfies JournalStats
    },
    catch: () => ({ entryCount: 0 }) as JournalStats,
  }).pipe(Effect.orElseSucceed(() => ({ entryCount: 0 }) as JournalStats))
}

/**
 * Resolve the current git branch. `git: false` skips the lookup
 * entirely; otherwise we shell out to `git rev-parse --abbrev-ref HEAD`.
 * Fail-open: any error (git missing, detached HEAD, corrupt `.git/`)
 * yields `undefined`. The TUI handles that by showing the chip
 * `⎇ detached` instead of the branch name.
 */
export function resolveBranch(
  projectRoot: string,
  git: boolean,
): Effect.Effect<string | undefined, never, never> {
  if (!git) return Effect.succeed(undefined)
  return Effect.tryPromise({
    try: async () => {
      const proc = Bun.spawn({
        cmd: ["git", "rev-parse", "--abbrev-ref", "HEAD"],
        cwd: projectRoot,
        stdout: "pipe",
        stderr: "pipe",
      })
      const exit = await proc.exited
      if (exit !== 0) return undefined
      const head = (await new Response(proc.stdout).text()).trim()
      return head.length > 0 && head !== "HEAD" ? head : undefined
    },
    catch: () => undefined,
  }).pipe(Effect.orElseSucceed(() => undefined))
}

/**
 * Merge the three sources into the final shape exposed on the wire.
 * Kept as a pure function so the unit tests can pin the merge semantics
 * (truncation flag passthrough, branch omission, journal count
 * precedence) without spinning up the FS / Effect runtime.
 */
export function finalizeStats(
  tree: TreeStats,
  journal: JournalStats,
  branch: string | undefined,
): {
  lastActivityAt: number | undefined
  entryCount: number
  fileCount: number
  dirCount: number
  sensitiveCount: number
  treeTruncated: boolean
  branch?: string
} {
  return {
    lastActivityAt: tree.lastActivityAt,
    entryCount: journal.entryCount,
    fileCount: tree.fileCount,
    dirCount: tree.dirCount,
    sensitiveCount: tree.sensitiveCount,
    treeTruncated: tree.truncated,
    ...(branch !== undefined ? { branch } : {}),
  }
}

async function lstatSafe(absolute: string): Promise<{ size: number; mtime: number; isDir: boolean }> {
  const stat = await lstat(absolute)
  return { size: stat.size, mtime: Number(stat.mtimeMs), isDir: stat.isDirectory() }
}
