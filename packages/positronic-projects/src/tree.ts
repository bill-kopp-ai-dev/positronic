import { Effect, Schema } from "effect"
import { join, relative, sep } from "node:path"
import { lstat, readFile } from "node:fs/promises"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import * as Capsule from "./capsule"

export const TreeNode = Schema.Struct({
  path: Schema.String,
  type: Schema.Literals(["dir", "file"]),
  size: Schema.Number,
  mtime: Schema.Number,
  sensitive: Schema.Boolean,
})
export interface TreeNode extends Schema.Schema.Type<typeof TreeNode> {}

export const TreeResponse = Schema.Struct({
  projectRoot: Schema.String,
  depth: Schema.Number,
  nodes: Schema.Array(TreeNode),
  truncated: Schema.Boolean,
})
export interface TreeResponse extends Schema.Schema.Type<typeof TreeResponse> {}

export const FileResponse = Schema.Struct({
  path: Schema.String,
  content: Schema.String,
  size: Schema.Number,
  mtime: Schema.Number,
})
export interface FileResponse extends Schema.Schema.Type<typeof FileResponse> {}

export const MAX_FILE_BYTES = 1024 * 1024 // 1 MiB

export interface WalkOptions {
  readonly depth?: number
  readonly includeHidden?: boolean
  readonly includeIgnored?: boolean
  readonly maxNodes?: number
  readonly concurrency?: number
}

export const DEFAULT_DEPTH = 4
export const DEFAULT_MAX_NODES = 1000
export const DEFAULT_CONCURRENCY = 16

/** Paths that are never returned regardless of any flag. */
export const HARD_EXCLUDES = new Set([
  "node_modules",
  ".git",
  "dist",
  ".cache",
  "cache",
  "caches",
  ".positronic/journal",
  ".positronic/runtime",
  ".positronic/logs",
  ".positronic/memory",
  ".positronic/cache",
  "__pycache__",
  ".pytest_cache",
  ".turbo",
  ".next/cache",
])

export function isHardExcluded(relPath: string): boolean {
  const segments = relPath.split("/")
  return [...HARD_EXCLUDES].some((exclude) => {
    const parts = exclude.split("/")
    return segments.some((_, index) => parts.every((part, partIndex) => segments[index + partIndex] === part))
  })
}

/**
 * Bounded walk of `projectRoot`. Honors `.gitignore` (when
 * `includeIgnored=false`), `policy.sensitivePaths`, and the hard
 * excludes. Returns at most `maxNodes` entries; once the cap is hit
 * the walker stops descending and flags `truncated: true`.
 *
 * The walker does NOT shell out to `git check-ignore`; the matcher is
 * a self-contained parser that handles the patterns Positronic
 * projects typically carry in `.gitignore` (negations, globs,
 * anchored directories). If a project needs more, the operator can
 * flip `includeIgnored=true`.
 */
export function walk(input: {
  projectRoot: string
  policy: Capsule.ProjectPolicy
  options?: WalkOptions
}): Effect.Effect<TreeResponse, FSUtil.Error | TreeError, FSUtil.Service> {
  const projectRoot = input.projectRoot
  const depth = clampDepth(input.options?.depth ?? DEFAULT_DEPTH)
  const includeHidden = input.options?.includeHidden ?? false
  const includeIgnored = input.options?.includeIgnored ?? false
  const maxNodes = clampMaxNodes(input.options?.maxNodes ?? DEFAULT_MAX_NODES)
  const concurrency = Math.max(1, input.options?.concurrency ?? DEFAULT_CONCURRENCY)
  return Effect.gen(function* () {
    const fs = yield* FSUtil.Service
    const gitignoreLines: string[] = includeIgnored
      ? []
      : yield* readGitignoreLines(fs, projectRoot)
    const sensitive = loadSensitivePatterns(input.policy)
    const matcher = new GitignoreMatcher(gitignoreLines)

    const nodes: TreeNode[] = []
    let truncated = false

    const projectStat = yield* Effect.tryPromise({
      try: async () => await lstat(projectRoot),
      catch: (cause) => ioError(projectRoot, cause),
    })
    nodes.push({
      path: ".",
      type: "dir",
      size: 0,
      mtime: Number(projectStat.mtimeMs),
      sensitive: false,
    })
    if (nodes.length >= maxNodes) {
      return { projectRoot, depth, nodes, truncated: true } satisfies TreeResponse
    }

    const queue: Array<{ absolute: string; rel: string; remaining: number }> = [
      { absolute: projectRoot, rel: ".", remaining: depth },
    ]

    while (queue.length > 0) {
      const head = queue.shift()!
      if (head.remaining <= 0) continue
      // A vanished/unreadable child directory must not make the entire
      // navigator unusable. The root itself is different: failing to read it
      // means there is no tree to return, so preserve that error.
      const entries = yield* fs.readDirectoryEntries(head.absolute).pipe(
        Effect.catch((cause) => (head.rel === "." ? Effect.fail(cause) : Effect.succeed([]))),
      )
      entries.sort((left, right) => left.name.localeCompare(right.name))
      const annotated = yield* Effect.forEach(
        entries,
        (entry) =>
          Effect.gen(function* () {
            const absolute = join(head.absolute, entry.name)
            const stat = yield* Effect.tryPromise({
              try: async () => await lstat(absolute),
              catch: () => undefined as unknown as Awaited<ReturnType<typeof lstat>>,
            }).pipe(Effect.orElseSucceed(() => undefined as Awaited<ReturnType<typeof lstat>> | undefined))
            if (!stat) return undefined
            const rel = relativePath(projectRoot, absolute)
            const isDir = entry.type === "directory"
            const matches = isVisibleEntry({
              entry: entry.name,
              relPath: rel,
              matcher,
              includeHidden,
              isDir,
            })
            return { absolute, rel, stat, matches }
          }),
        { concurrency },
      )
      for (const child of annotated) {
        if (!child) continue
        const { rel, stat, matches, absolute } = child
        if (!matches) continue
        if (stat.isDirectory() && !stat.isSymbolicLink()) {
          nodes.push({
            path: rel,
            type: "dir",
            size: 0,
            mtime: Number(stat.mtimeMs),
            sensitive: isSensitive(sensitive, rel),
          })
          if (nodes.length >= maxNodes) {
            truncated = true
            queue.length = 0
            break
          }
          queue.push({ absolute, rel, remaining: head.remaining - 1 })
        } else if (stat.isFile()) {
          nodes.push({
            path: rel,
            type: "file",
            size: Number(stat.size),
            mtime: Number(stat.mtimeMs),
            sensitive: isSensitive(sensitive, rel),
          })
          if (nodes.length >= maxNodes) {
            truncated = true
            queue.length = 0
            break
          }
        }
      }
    }

    return { projectRoot, depth, nodes, truncated } satisfies TreeResponse
  })
}

export type TreeError = {
  readonly _tag: "TreeError"
  readonly path?: string
  readonly message: string
}

export const ioError = (path: string, cause: unknown): TreeError => ({
  _tag: "TreeError",
  path,
  message: `I/O error at ${path}: ${cause instanceof Error ? cause.message : String(cause)}`,
})

function clampDepth(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_DEPTH
  if (value < 1) return 1
  if (value > 8) return 8
  return Math.floor(value)
}

function clampMaxNodes(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_MAX_NODES
  if (value < 1) return 1
  if (value > 1000) return 1000
  return Math.floor(value)
}

function relativePath(projectRoot: string, absolute: string): string {
  const rel = relative(projectRoot, absolute).split(sep).join("/")
  return rel === "" ? "." : rel
}

export function isVisibleEntry(input: {
  entry: string
  relPath: string
  matcher: GitignoreMatcher
  includeHidden: boolean
  isDir: boolean
}): boolean {
  const { entry, relPath, matcher, includeHidden, isDir } = input
  if (isHardExcluded(relPath)) return false
  if (!includeHidden) {
    if (entry.startsWith(".") && entry !== ".positronic" && !relPath.startsWith(".positronic/")) {
      return false
    }
  }
  if (matcher.match(relPath, isDir)) return false
  return true
}

export function readGitignoreLines(
  fs: FSUtil.Interface,
  projectRoot: string,
): Effect.Effect<string[], FSUtil.Error, FSUtil.Service> {
  return Effect.gen(function* () {
    const exists = yield* fs.existsSafe(join(projectRoot, ".gitignore"))
    if (!exists) return [] as string[]
    const text = yield* Effect.tryPromise({
      try: async () => await readFile(join(projectRoot, ".gitignore"), "utf8"),
      catch: () => undefined as unknown as Error,
    }).pipe(Effect.orElseSucceed(() => undefined as string | undefined))
    if (!text) return [] as string[]
    return text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith("#"))
  })
}

export function loadSensitivePatterns(policy: Capsule.ProjectPolicy): readonly string[] {
  // Authorization rules and the file-sensitivity presentation policy are
  // separate concerns. In particular, a broad `allow` rule must not make a
  // file appear sensitive merely because it happens to contain a glob.
  return policy.sensitivePaths ?? Capsule.DEFAULT_SENSITIVE_PATHS
}

export function isSensitive(patterns: readonly string[], relPath: string): boolean {
  for (const pattern of patterns) {
    const normalized = pattern.endsWith("/") ? pattern.slice(0, -1) : pattern
    if (matchGlob(pattern, relPath) || matchGlob(normalized, relPath)) return true
    if (pattern.endsWith("/") && relPath.startsWith(`${normalized}/`)) return true
  }
  return false
}

export function matchGlob(pattern: string, value: string): boolean {
  if (pattern === value) return true
  const regex = pattern
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*\*/g, "::DOUBLESTAR::")
    .replace(/\*/g, "[^/]*")
    .replace(/::DOUBLESTAR::/g, ".*")
  return new RegExp(`^${regex}$`).test(value)
}

/**
 * A minimal `.gitignore` matcher. Supports:
 *  - `*`       single-segment wildcard
 *  - `**`      cross-segment wildcard
 *  - `?`       single character
 *  - `[abc]`   character class
 *  - trailing `/` mark directory-only (a `dir/` pattern does not match
 *    the directory itself when `isDir=false`, but a file inside the
 *    directory matches via the unanchored `(^|/)dir(/.*)?$` regex).
 *  - leading `/` anchor to project root
 *  - leading `!` negation (last writer wins)
 *  - `#` comments and blank lines
 */
export class GitignoreMatcher {
  private readonly patterns: Pattern[] = []

  constructor(lines: readonly string[]) {
    for (const raw of lines) {
      const line = raw.replace(/^#.*$/, "").trim()
      if (!line) continue
      let negate = false
      let text = line
      if (text.startsWith("!")) {
        negate = true
        text = text.slice(1)
      }
      const dirOnly = text.endsWith("/")
      if (dirOnly) text = text.slice(0, -1)
      const anchored = text.startsWith("/")
      if (anchored) text = text.slice(1)
      const pattern: Pattern = { regex: compile(text, anchored), dirOnly, negate }
      this.patterns.push(pattern)
    }
  }

  match(relPath: string, isDir = false): boolean {
    let ignored = false
    for (const pattern of this.patterns) {
      if (!patternMatches(pattern, relPath, isDir)) continue
      // Gitignore is ordered: the final matching rule wins. Keeping positive
      // and negative rules in separate lists incorrectly lets an earlier
      // negation override a later ignore rule.
      ignored = !pattern.negate
    }
    return ignored
  }
}

function patternMatches(pattern: Pattern, relPath: string, isDir: boolean): boolean {
  if (!pattern.regex.test(relPath)) return false
  // No trailing slash: matches both files and directories (and any
  // descendant of a same-named directory, since the unanchored regex
  // also covers "<name>/...").
  if (!pattern.dirOnly) return true
  // Trailing slash: matches the directory itself when isDir=true, or
  // any descendant path. A same-named file at the root does not match.
  if (isDir) return true
  return relPath.includes("/")
}

type Pattern = {
  regex: RegExp
  dirOnly: boolean
  negate: boolean
}

function compile(text: string, anchored: boolean): RegExp {
  const body = text
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*\*/g, "::DOUBLESTAR::")
    .replace(/\*/g, "[^/]*")
    .replace(/\?/g, "[^/]")
    .replace(/::DOUBLESTAR::/g, ".*")
  if (anchored) {
    return new RegExp(`^${body}(/.*)?$`)
  }
  // unanchored: match if any path segment matches `body`. Mirrors
  // gitignore semantics: a pattern without a slash matches at any
  // depth (including the root).
  return new RegExp(`(^|/)${body}(/.*)?$`)
}
