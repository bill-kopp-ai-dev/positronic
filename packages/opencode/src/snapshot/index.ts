import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { Cause, Duration, Effect, Layer, Schedule, Schema, Semaphore, Context, Stream } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/unstable/process"
import { formatPatch, structuredPatch } from "diff"
import path from "path"
import { AppProcess } from "@opencode-ai/core/process"
import { InstanceState } from "@/effect/instance-state"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { Hash } from "@opencode-ai/core/util/hash"
import { Config } from "@/config/config"
import { Global } from "@opencode-ai/core/global"
import { Info } from "@opencode-ai/schema/file-diff"

export const Patch = Schema.Struct({
  hash: Schema.String,
  files: Schema.mutable(Schema.Array(Schema.String)),
})
export type Patch = typeof Patch.Type

export const FileDiff = Info
export type FileDiff = typeof FileDiff.Type

const prune = "7.days"
const limit = 2 * 1024 * 1024
const core = ["-c", "core.longpaths=true", "-c", "core.symlinks=true"]
const cfg = ["-c", "core.autocrlf=false", ...core]
const quote = [...cfg, "-c", "core.quotepath=false"]

/**
 * Budgets of the presentation patch. The preview is generated per file with a
 * finite context, so its size follows the change and not the size of the file.
 * Files above the byte budget are reported with their status and an explicit
 * limited preview instead of being materialized.
 */
const preview = {
  /** Context lines kept around each hunk of the presentation patch. */
  context: 3,
  /** Largest file content materialized for the preview, per side. */
  fileBytes: 1024 * 1024,
  /** Largest amount of blob content materialized at the same time, per batch. */
  batchBytes: 4 * 1024 * 1024,
  /** Batches materialized at the same time. */
  concurrency: 2,
}

/** Budgets of the detailed per-file diff, loaded on demand. */
const detail = {
  /** Context lines kept around each hunk of the detailed patch. */
  context: 1000,
  /** Largest file content materialized for the detailed diff, per side. */
  fileBytes: 8 * 1024 * 1024,
}

interface GitResult {
  readonly code: ChildProcessSpawner.ExitCode
  readonly text: string
  readonly stderr: string
}

type State = Omit<Interface, "init">

export interface Interface {
  readonly init: () => Effect.Effect<void>
  readonly cleanup: () => Effect.Effect<void>
  readonly track: () => Effect.Effect<string | undefined>
  readonly patch: (hash: string) => Effect.Effect<Patch>
  readonly restore: (snapshot: string) => Effect.Effect<void>
  readonly revert: (patches: Patch[]) => Effect.Effect<void>
  readonly diff: (hash: string) => Effect.Effect<string>
  readonly diffFull: (from: string, to: string) => Effect.Effect<FileDiff[]>
  /**
   * Detailed diff of a single file between two snapshots. The preview kept by
   * `diffFull` is bounded; this reads the file on demand, with a wider context
   * and its own byte budget.
   */
  readonly diffFile: (from: string, to: string, file: string) => Effect.Effect<FileDiff | undefined>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/Snapshot") {}

const layer: Layer.Layer<Service, never, FSUtil.Service | AppProcess.Service | Config.Service> = Layer.effect(
  Service,
  Effect.gen(function* () {
    const fs = yield* FSUtil.Service
    const appProcess = yield* AppProcess.Service
    const config = yield* Config.Service
    const locks = new Map<string, Semaphore.Semaphore>()

    const lock = (key: string) => {
      const hit = locks.get(key)
      if (hit) return hit

      const next = Semaphore.makeUnsafe(1)
      locks.set(key, next)
      return next
    }

    const state = yield* InstanceState.make<State>(
      Effect.fn("Snapshot.state")(function* (ctx) {
        const state = {
          directory: ctx.directory,
          worktree: ctx.worktree,
          gitdir: path.join(Global.Path.data, "snapshot", ctx.project.id, Hash.fast(ctx.worktree)),
          vcs: ctx.project.vcs,
        }

        const args = (cmd: string[]) => ["--git-dir", state.gitdir, "--work-tree", state.worktree, ...cmd]

        const encodeNulTerminatedPaths = (files: string[]) => files.join("\0") + "\0"
        const encodeTopLevelLiteralPathspecs = (files: string[]) =>
          encodeNulTerminatedPaths(files.map((file) => `:(top,literal)${file}`))

        const git = Effect.fnUntraced(
          function* (cmd: string[], opts?: { cwd?: string; env?: Record<string, string>; stdin?: string }) {
            const result = yield* appProcess.run(
              ChildProcess.make("git", cmd, { cwd: opts?.cwd, env: opts?.env, extendEnv: true }),
              { stdin: opts?.stdin },
            )
            return {
              code: ChildProcessSpawner.ExitCode(result.exitCode),
              text: result.stdout.toString("utf8"),
              stderr: result.stderr.toString("utf8"),
            } satisfies GitResult
          },
          Effect.catch((err) =>
            Effect.succeed({
              code: ChildProcessSpawner.ExitCode(1),
              text: "",
              stderr: err instanceof Error ? err.message : String(err),
            }),
          ),
        )

        const ignore = Effect.fnUntraced(function* (files: string[]) {
          if (!files.length) return new Set<string>()
          // check-ignore treats a leading colon as pathspec magic but accepts and echoes a protective ./ prefix.
          const checkIgnorePaths = files.map((item) => (item.startsWith(":") ? `./${item}` : item))
          const check = yield* git(
            [
              ...quote,
              "--git-dir",
              path.join(state.worktree, ".git"),
              "--work-tree",
              state.worktree,
              "check-ignore",
              "--no-index",
              "--stdin",
              "-z",
            ],
            {
              cwd: state.worktree,
              stdin: encodeNulTerminatedPaths(checkIgnorePaths),
            },
          )
          if (check.code !== 0 && check.code !== 1) return new Set<string>()
          return new Set(
            check.text
              .split("\0")
              .filter(Boolean)
              .map((item) => (item.startsWith("./:") ? item.slice(2) : item)),
          )
        })

        const drop = Effect.fnUntraced(function* (files: string[]) {
          if (!files.length) return
          yield* git(
            [
              ...cfg,
              ...args(["rm", "--cached", "-f", "--ignore-unmatch", "--pathspec-from-file=-", "--pathspec-file-nul"]),
            ],
            {
              cwd: state.worktree,
              stdin: encodeTopLevelLiteralPathspecs(files),
            },
          )
        })

        const stage = Effect.fnUntraced(function* (files: string[]) {
          if (!files.length) return
          const result = yield* git(
            [...cfg, ...args(["add", "--all", "--sparse", "--pathspec-from-file=-", "--pathspec-file-nul"])],
            {
              cwd: state.worktree,
              stdin: encodeTopLevelLiteralPathspecs(files),
            },
          )
          if (result.code === 0) return
          yield* Effect.logWarning("failed to add snapshot files", {
            exitCode: result.code,
            stderr: result.stderr,
          })
        })

        const exists = (file: string) => fs.exists(file).pipe(Effect.orDie)
        const read = (file: string) => fs.readFileString(file).pipe(Effect.catch(() => Effect.succeed("")))
        const remove = (file: string) => fs.remove(file).pipe(Effect.catch(() => Effect.void))
        const locked = <A, E, R>(fx: Effect.Effect<A, E, R>) => lock(state.gitdir).withPermits(1)(fx)

        const enabled = Effect.fnUntraced(function* () {
          if (state.vcs !== "git") return false
          return (yield* config.get()).snapshot !== false
        })

        const excludes = Effect.fnUntraced(function* () {
          const result = yield* git(["rev-parse", "--path-format=absolute", "--git-path", "info/exclude"], {
            cwd: state.worktree,
          })
          const file = result.text.trim()
          if (!file) return
          if (!(yield* exists(file))) return
          return file
        })

        const sync = Effect.fnUntraced(function* (list: string[] = []) {
          const file = yield* excludes()
          const target = path.join(state.gitdir, "info", "exclude")
          const text = [
            file ? (yield* read(file)).trimEnd() : "",
            ...list.map((item) => `/${item.replaceAll("\\", "/")}`),
          ]
            .filter(Boolean)
            .join("\n")
          yield* fs.ensureDir(path.join(state.gitdir, "info")).pipe(Effect.orDie)
          yield* fs.writeFileString(target, text ? `${text}\n` : "").pipe(Effect.orDie)
        })

        // Reuse the hashes for the git storage between the original repo and snapshot
        // on huge repos like chromium checkout the git add --all rebuilding the
        // hashes can take minutes. By doing this we eliminating this at all
        const seed = Effect.fnUntraced(function* () {
          if (state.vcs !== "git") return

          const commonDir = yield* git(["rev-parse", "--path-format=absolute", "--git-common-dir"], {
            cwd: state.worktree,
          })

          if (commonDir.code !== 0) return
          const source = commonDir.text.trim()
          if (!source || !(yield* exists(source))) return

          // Share the source object database (and the source's own alternates,
          // skipping any that no longer exist) so seeded blobs resolve.
          const sourceObjects = path.join(source, "objects")
          const chained = (yield* read(path.join(sourceObjects, "info", "alternates")))
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean)
          const alternates: string[] = []
          for (const candidate of [sourceObjects, ...chained]) {
            if (yield* exists(candidate)) alternates.push(candidate)
          }
          if (!alternates.length) return

          yield* fs.ensureDir(path.join(state.gitdir, "objects", "info")).pipe(Effect.orDie)
          yield* fs
            .writeFileString(path.join(state.gitdir, "objects", "info", "alternates"), alternates.join("\n") + "\n")
            .pipe(Effect.orDie)

          // Seed the index from the source repo so already-hashed entries are reused.
          // Best-effort: a missing/incompatible index just falls back to a full add.
          const sourceIndex = path.join(source, "index")
          if (yield* exists(sourceIndex)) {
            yield* fs.copyFile(sourceIndex, path.join(state.gitdir, "index")).pipe(Effect.catch(() => Effect.void))
          }
        })

        const add = Effect.fnUntraced(function* () {
          yield* sync()
          const [diff, other] = yield* Effect.all(
            [
              git([...quote, ...args(["diff-files", "--name-only", "-z", "--", "."])], {
                cwd: state.directory,
              }),
              git([...quote, ...args(["ls-files", "--full-name", "--others", "--exclude-standard", "-z", "--", "."])], {
                cwd: state.directory,
              }),
            ],
            { concurrency: 2 },
          )
          if (diff.code !== 0 || other.code !== 0) {
            yield* Effect.logWarning("failed to list snapshot files", {
              diffCode: diff.code,
              diffStderr: diff.stderr,
              otherCode: other.code,
              otherStderr: other.stderr,
            })
            return
          }

          const tracked = diff.text.split("\0").filter(Boolean)
          const untracked = other.text.split("\0").filter(Boolean)
          const all = Array.from(new Set([...tracked, ...untracked]))
          if (!all.length) return

          // Resolve source-repo ignore rules against the exact candidate set.
          // --no-index keeps this pattern-based even when a path is already tracked.
          const ignored = yield* ignore(all)

          // Remove newly-ignored files from snapshot index to prevent re-adding
          if (ignored.size > 0) {
            const ignoredFiles = Array.from(ignored)
            yield* Effect.logInfo("removing gitignored files from snapshot", { count: ignoredFiles.length })
            yield* drop(ignoredFiles)
          }

          const allow = all.filter((item) => !ignored.has(item))
          if (!allow.length) return

          const large = new Set(
            (yield* Effect.all(
              allow.map((item) =>
                fs
                  .stat(path.join(state.worktree, item))
                  .pipe(Effect.catch(() => Effect.void))
                  .pipe(
                    Effect.map((stat) => {
                      if (!stat || stat.type !== "File") return
                      const size = typeof stat.size === "bigint" ? Number(stat.size) : stat.size
                      return size > limit ? item : undefined
                    }),
                  ),
              ),
              { concurrency: 8 },
            )).filter((item): item is string => Boolean(item)),
          )
          const block = new Set(untracked.filter((item) => large.has(item)))
          yield* sync(Array.from(block))
          // Stage only the allowed candidate paths so snapshot updates stay scoped.
          yield* stage(allow.filter((item) => !block.has(item)))
        })

        const cleanup = Effect.fnUntraced(function* () {
          return yield* locked(
            Effect.gen(function* () {
              if (!(yield* enabled())) return
              if (!(yield* exists(state.gitdir))) return
              const result = yield* git(args(["gc", `--prune=${prune}`]), { cwd: state.directory })
              if (result.code !== 0) {
                yield* Effect.logWarning("cleanup failed", {
                  exitCode: result.code,
                  stderr: result.stderr,
                })
                return
              }
              yield* Effect.logInfo("cleanup", { prune })
            }),
          )
        })

        const track = Effect.fnUntraced(function* () {
          return yield* locked(
            Effect.gen(function* () {
              if (!(yield* enabled())) return
              const existed = yield* exists(state.gitdir)
              yield* fs.ensureDir(state.gitdir).pipe(Effect.orDie)
              if (!existed) {
                yield* git(["init"], {
                  env: { GIT_DIR: state.gitdir, GIT_WORK_TREE: state.worktree },
                })
                yield* git(["--git-dir", state.gitdir, "config", "core.autocrlf", "false"])
                yield* git(["--git-dir", state.gitdir, "config", "core.longpaths", "true"])
                yield* git(["--git-dir", state.gitdir, "config", "core.symlinks", "true"])
                yield* git(["--git-dir", state.gitdir, "config", "core.fsmonitor", "false"])
                // Tuning for very large worktrees so the first add stays bounded.
                yield* git(["--git-dir", state.gitdir, "config", "feature.manyFiles", "true"])
                yield* git(["--git-dir", state.gitdir, "config", "index.version", "4"])
                yield* git(["--git-dir", state.gitdir, "config", "index.threads", "true"])
                yield* git(["--git-dir", state.gitdir, "config", "core.untrackedCache", "true"])
                yield* seed()
                yield* Effect.logInfo("initialized")
              }
              yield* add()
              const result = yield* git(args(["write-tree"]), { cwd: state.directory })
              const hash = result.text.trim()
              yield* Effect.logInfo("tracking", { hash, cwd: state.directory, git: state.gitdir })
              return hash
            }),
          )
        })

        const patch = Effect.fnUntraced(function* (hash: string) {
          return yield* locked(
            Effect.gen(function* () {
              yield* add()
              const result = yield* git(
                [...quote, ...args(["diff", "--cached", "--no-ext-diff", "--name-only", hash, "--", "."])],
                {
                  cwd: state.directory,
                },
              )
              if (result.code !== 0) {
                yield* Effect.logWarning("failed to get diff", { hash, exitCode: result.code })
                return { hash, files: [] }
              }
              const files = result.text
                .trim()
                .split("\n")
                .map((x) => x.trim())
                .filter(Boolean)

              // Hide ignored-file removals from the user-facing patch output.
              const ignored = yield* ignore(files)

              return {
                hash,
                files: files
                  .filter((item) => !ignored.has(item))
                  .map((x) => path.join(state.worktree, x).replaceAll("\\", "/")),
              }
            }),
          )
        })

        const restore = Effect.fnUntraced(function* (snapshot: string) {
          return yield* locked(
            Effect.gen(function* () {
              yield* Effect.logInfo("restore", { commit: snapshot })
              const result = yield* git([...core, ...args(["read-tree", snapshot])], { cwd: state.worktree })
              if (result.code === 0) {
                const checkout = yield* git([...core, ...args(["checkout-index", "-a", "-f"])], {
                  cwd: state.worktree,
                })
                if (checkout.code === 0) return
                yield* Effect.logError("failed to restore snapshot", {
                  snapshot,
                  exitCode: checkout.code,
                  stderr: checkout.stderr,
                })
                return
              }
              yield* Effect.logError("failed to restore snapshot", {
                snapshot,
                exitCode: result.code,
                stderr: result.stderr,
              })
            }),
          )
        })

        const revert = Effect.fnUntraced(function* (patches: Patch[]) {
          return yield* locked(
            Effect.gen(function* () {
              const ops: { hash: string; file: string; rel: string }[] = []
              const seen = new Set<string>()
              for (const item of patches) {
                for (const file of item.files) {
                  if (seen.has(file)) continue
                  seen.add(file)
                  ops.push({
                    hash: item.hash,
                    file,
                    rel: path.relative(state.worktree, file).replaceAll("\\", "/"),
                  })
                }
              }

              const single = Effect.fnUntraced(function* (op: (typeof ops)[number]) {
                yield* Effect.logInfo("reverting", { file: op.file, hash: op.hash })
                const result = yield* git([...core, ...args(["checkout", op.hash, "--", op.file])], {
                  cwd: state.worktree,
                })
                if (result.code === 0) return
                const tree = yield* git([...core, ...args(["ls-tree", op.hash, "--", op.rel])], {
                  cwd: state.worktree,
                })
                if (tree.code === 0 && tree.text.trim()) {
                  yield* Effect.logInfo("file existed in snapshot but checkout failed, keeping", {
                    file: op.file,
                    hash: op.hash,
                  })
                  return
                }
                yield* Effect.logInfo("file did not exist in snapshot, deleting", { file: op.file, hash: op.hash })
                yield* remove(op.file)
              })

              const clash = (a: string, b: string) => a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`)

              for (let i = 0; i < ops.length; ) {
                const first = ops[i]!
                const run = [first]
                let j = i + 1
                // Only batch adjacent files when their paths cannot affect each other.
                while (j < ops.length && run.length < 100) {
                  const next = ops[j]!
                  if (next.hash !== first.hash) break
                  if (run.some((item) => clash(item.rel, next.rel))) break
                  run.push(next)
                  j += 1
                }

                if (run.length === 1) {
                  yield* single(first)
                  i = j
                  continue
                }

                const tree = yield* git(
                  [...core, ...args(["ls-tree", "--name-only", first.hash, "--", ...run.map((item) => item.rel)])],
                  {
                    cwd: state.worktree,
                  },
                )

                if (tree.code !== 0) {
                  yield* Effect.logInfo("batched ls-tree failed, falling back to single-file revert", {
                    hash: first.hash,
                    files: run.length,
                  })
                  for (const op of run) {
                    yield* single(op)
                  }
                  i = j
                  continue
                }

                const have = new Set(
                  tree.text
                    .trim()
                    .split("\n")
                    .map((item) => item.trim())
                    .filter(Boolean),
                )
                const list = run.filter((item) => have.has(item.rel))
                if (list.length) {
                  yield* Effect.logInfo("reverting", { hash: first.hash, files: list.length })
                  const result = yield* git(
                    [...core, ...args(["checkout", first.hash, "--", ...list.map((item) => item.file)])],
                    {
                      cwd: state.worktree,
                    },
                  )
                  if (result.code !== 0) {
                    yield* Effect.logInfo("batched checkout failed, falling back to single-file revert", {
                      hash: first.hash,
                      files: list.length,
                    })
                    for (const op of run) {
                      yield* single(op)
                    }
                    i = j
                    continue
                  }
                }

                for (const op of run) {
                  if (have.has(op.rel)) continue
                  yield* Effect.logInfo("file did not exist in snapshot, deleting", { file: op.file, hash: op.hash })
                  yield* remove(op.file)
                }

                i = j
              }
            }),
          )
        })

        const diff = Effect.fnUntraced(function* (hash: string) {
          return yield* locked(
            Effect.gen(function* () {
              yield* add()
              const result = yield* git([...quote, ...args(["diff", "--cached", "--no-ext-diff", hash, "--", "."])], {
                cwd: state.worktree,
              })
              if (result.code !== 0) {
                yield* Effect.logWarning("failed to get diff", {
                  hash,
                  exitCode: result.code,
                  stderr: result.stderr,
                })
                return ""
              }
              return result.text.trim()
            }),
          )
        })

        type Change = {
          file: string
          status: "added" | "deleted" | "modified"
          binary: boolean
          additions: number
          deletions: number
          before: number
          after: number
        }

        const encoder = new TextEncoder()
        const decoder = new TextDecoder()

        const concat = (chunks: Uint8Array[]) => {
          const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0)
          const result = new Uint8Array(total)
          let offset = 0
          for (const chunk of chunks) {
            result.set(chunk, offset)
            offset += chunk.length
          }
          return result
        }

        /**
         * Reads the size of every referenced blob without opening its content.
         * The sizes decide which files fit the preview budget before any blob
         * is materialized.
         */
        const blobSizes = Effect.fnUntraced(function* (refs: string[]) {
          const sizes = new Map<string, number>()
          if (!refs.length) return sizes
          const result = yield* git([...cfg, ...args(["cat-file", "--batch-check"])], {
            cwd: state.directory,
            stdin: refs.join("\n") + "\n",
          })
          if (result.code !== 0) return sizes
          const lines = result.text.split("\n")
          refs.forEach((ref, index) => {
            const match = lines[index]?.match(/^[0-9a-f]+ blob (\d+)$/)
            if (match) sizes.set(ref, Number(match[1]))
          })
          return sizes
        })

        /**
         * Metadata of the changes between two snapshots: status, counts and
         * sizes. No blob content is opened here.
         */
        const changes = Effect.fnUntraced(function* (from: string, to: string) {
          const [statuses, numstat] = yield* Effect.all(
            [
              git([...quote, ...args(["diff", "--no-ext-diff", "--name-status", "--no-renames", from, to, "--", "."])], {
                cwd: state.directory,
              }),
              git([...quote, ...args(["diff", "--no-ext-diff", "--no-renames", "--numstat", from, to, "--", "."])], {
                cwd: state.directory,
              }),
            ],
            { concurrency: 2 },
          )
          if (statuses.code !== 0 || numstat.code !== 0) return [] as Change[]

          const status = new Map<string, Change["status"]>()
          for (const line of statuses.text.trim().split("\n")) {
            if (!line) continue
            const [code, file] = line.split("\t")
            if (!code || !file) continue
            status.set(file, code.startsWith("A") ? "added" : code.startsWith("D") ? "deleted" : "modified")
          }

          const rows = numstat.text
            .trim()
            .split("\n")
            .filter(Boolean)
            .flatMap((line) => {
              const [adds, dels, file] = line.split("\t")
              if (!file) return []
              const binary = adds === "-" && dels === "-"
              const additions = binary ? 0 : Number(adds)
              const deletions = binary ? 0 : Number(dels)
              return [
                {
                  file,
                  binary,
                  additions: Number.isFinite(additions) ? additions : 0,
                  deletions: Number.isFinite(deletions) ? deletions : 0,
                },
              ]
            })

          const sizes = yield* blobSizes(rows.flatMap((row) => [`${from}:${row.file}`, `${to}:${row.file}`]))
          return rows.map((row) => ({
            ...row,
            status: status.get(row.file) ?? "modified",
            before: sizes.get(`${from}:${row.file}`) ?? 0,
            after: sizes.get(`${to}:${row.file}`) ?? 0,
          })) as Change[]
        })

        type Batch = {
          buffer: Uint8Array
          refs: string[]
          index: number
          contents: Map<string, string>
          phase: "header" | "content" | "newline"
          size: number
          chunks: Uint8Array[]
          length: number
          failed: boolean
        }

        const batch = (refs: string[]): Batch => ({
          buffer: new Uint8Array(0),
          refs,
          index: 0,
          contents: new Map(),
          phase: "header",
          size: 0,
          chunks: [],
          length: 0,
          failed: false,
        })

        /**
         * Consumes the `git cat-file --batch` protocol incrementally: one blob
         * is decoded at a time and released before the next one is read.
         */
        const consume = (state: Batch, chunk: Uint8Array) => {
          const buffer = state.buffer.length ? concat([state.buffer, chunk]) : chunk
          let offset = 0
          while (true) {
            if (state.phase === "header") {
              const end = buffer.indexOf(10, offset)
              if (end === -1) break
              const header = decoder.decode(buffer.subarray(offset, end))
              offset = end + 1
              const ref = state.refs[state.index]
              state.index += 1
              if (!ref) {
                state.failed = true
                break
              }
              if (header.endsWith(" missing")) {
                state.contents.set(ref, "")
                continue
              }
              const match = header.match(/^[0-9a-f]+ blob (\d+)$/)
              if (!match) {
                state.failed = true
                break
              }
              state.phase = "content"
              state.size = Number(match[1])
              state.chunks = []
              state.length = 0
              continue
            }
            if (state.phase === "content") {
              const need = state.size - state.length
              const available = buffer.length - offset
              if (available < need) {
                if (available > 0) {
                  state.chunks.push(buffer.subarray(offset, buffer.length))
                  state.length += available
                }
                offset = buffer.length
                break
              }
              if (need > 0) {
                state.chunks.push(buffer.subarray(offset, offset + need))
                state.length += need
                offset += need
              }
              state.phase = "newline"
              continue
            }
            if (offset >= buffer.length) break
            offset += 1
            const ref = state.refs[state.index - 1]
            if (ref) state.contents.set(ref, decoder.decode(concat(state.chunks)))
            state.chunks = []
            state.length = 0
            state.phase = "header"
          }
          state.buffer = offset < buffer.length ? buffer.subarray(offset) : new Uint8Array(0)
          return state
        }

        /**
         * Reads the referenced blobs progressively. The references are written
         * while the output is consumed, so a batch never waits for its own
         * output to be drained.
         */
        const readBlobs = Effect.fnUntraced(function* (refs: string[]) {
          const batchState = batch(refs)
          if (!refs.length) return batchState.contents
          yield* Effect.scoped(
            Effect.gen(function* () {
              const handle = yield* appProcess.spawn(
                ChildProcess.make("git", [...cfg, ...args(["cat-file", "--batch"])], {
                  cwd: state.directory,
                  extendEnv: true,
                  stdin: Stream.fromIterable(refs.map((ref) => encoder.encode(ref + "\n"))),
                }),
              )
              yield* Stream.runFold(handle.stdout, () => batchState, (acc, chunk) => consume(acc, chunk))
              const code = yield* handle.exitCode
              if (code !== 0) {
                yield* Effect.logWarning("failed to read snapshot blobs", { exitCode: code })
              }
              if (batchState.failed) {
                yield* Effect.logWarning("unexpected git cat-file output while reading snapshot blobs", {
                  refs: refs.length,
                  read: batchState.index,
                })
              }
            }),
          ).pipe(Effect.catch(() => Effect.void))
          return batchState.contents
        })

        /** Materializes the patch of a batch, reading the blobs it needs. */
        const materialize = Effect.fnUntraced(function* (
          from: string,
          to: string,
          group: Change[],
          context: number,
        ) {
          const refs: string[] = []
          for (const row of group) {
            if (row.status !== "added") refs.push(`${from}:${row.file}`)
            if (row.status !== "deleted") refs.push(`${to}:${row.file}`)
          }
          const contents = yield* readBlobs(refs)
          const patches = new Map<string, string>()
          for (const row of group) {
            const before = row.status === "added" ? "" : (contents.get(`${from}:${row.file}`) ?? "")
            const after = row.status === "deleted" ? "" : (contents.get(`${to}:${row.file}`) ?? "")
            patches.set(
              row.file,
              formatPatch(structuredPatch(row.file, row.file, before, after, "", "", { context })),
            )
          }
          return patches
        })

        /** Groups the files by the amount of content materialized at the same time. */
        const batches = (rows: Change[]) => {
          const groups: Change[][] = []
          let current: Change[] = []
          let bytes = 0
          for (const row of rows) {
            const size = Math.max(row.before, row.after)
            if (current.length && bytes + size > preview.batchBytes) {
              groups.push(current)
              current = []
              bytes = 0
            }
            current.push(row)
            bytes += size
          }
          if (current.length) groups.push(current)
          return groups
        }

        const diffFull = Effect.fnUntraced(function* (from: string, to: string) {
          return yield* locked(
            Effect.gen(function* () {
              const rows = yield* changes(from, to)
              if (!rows.length) return [] as FileDiff[]

              // Hide ignored-file removals from the user-facing diff output.
              const ignored = yield* ignore(rows.map((row) => row.file))
              const visible = rows.filter((row) => !ignored.has(row.file))

              const results = new Map<string, FileDiff>()
              const previewable: Change[] = []
              for (const row of visible) {
                if (row.binary) {
                  results.set(row.file, {
                    file: row.file,
                    patch: "",
                    additions: 0,
                    deletions: 0,
                    status: row.status,
                  })
                  continue
                }
                // A file above the budget is reported with its status and an
                // explicit limited preview; the batch is not enlarged for it.
                if (Math.max(row.before, row.after) > preview.fileBytes) {
                  results.set(row.file, {
                    file: row.file,
                    additions: row.additions,
                    deletions: row.deletions,
                    status: row.status,
                    limited: true,
                  })
                  continue
                }
                previewable.push(row)
              }

              const groups = batches(previewable)
              const patches = yield* Effect.all(
                groups.map((group) => materialize(from, to, group, preview.context)),
                { concurrency: preview.concurrency },
              )
              groups.forEach((group, index) => {
                for (const row of group) {
                  results.set(row.file, {
                    file: row.file,
                    patch: patches[index]?.get(row.file) ?? "",
                    additions: row.additions,
                    deletions: row.deletions,
                    status: row.status,
                  })
                }
              })

              return visible.flatMap((row) => {
                const item = results.get(row.file)
                return item ? [item] : []
              })
            }),
          )
        })

        const diffFile = Effect.fnUntraced(function* (from: string, to: string, file: string) {
          return yield* locked(
            Effect.gen(function* () {
              const rows = yield* changes(from, to)
              const row = rows.find((item) => item.file === file)
              if (!row) return undefined
              if (row.binary) {
                return {
                  file: row.file,
                  patch: "",
                  additions: 0,
                  deletions: 0,
                  status: row.status,
                } satisfies FileDiff
              }
              if (Math.max(row.before, row.after) > detail.fileBytes) {
                return {
                  file: row.file,
                  additions: row.additions,
                  deletions: row.deletions,
                  status: row.status,
                  limited: true,
                } satisfies FileDiff
              }
              const patches = yield* materialize(from, to, [row], detail.context)
              return {
                file: row.file,
                patch: patches.get(row.file) ?? "",
                additions: row.additions,
                deletions: row.deletions,
                status: row.status,
              } satisfies FileDiff
            }),
          )
        })

        yield* cleanup().pipe(
          Effect.catchCause((cause) => Effect.logError("cleanup loop failed", { cause: Cause.pretty(cause) })),
          Effect.repeat(Schedule.spaced(Duration.hours(1))),
          Effect.delay(Duration.minutes(1)),
          Effect.forkScoped,
        )

        return { cleanup, track, patch, restore, revert, diff, diffFull, diffFile }
      }),
    )

    return Service.of({
      init: Effect.fn("Snapshot.init")(function* () {
        yield* InstanceState.get(state)
      }),
      cleanup: Effect.fn("Snapshot.cleanup")(function* () {
        return yield* InstanceState.useEffect(state, (s) => s.cleanup())
      }),
      track: Effect.fn("Snapshot.track")(function* () {
        return yield* InstanceState.useEffect(state, (s) => s.track())
      }),
      patch: Effect.fn("Snapshot.patch")(function* (hash: string) {
        return yield* InstanceState.useEffect(state, (s) => s.patch(hash))
      }),
      restore: Effect.fn("Snapshot.restore")(function* (snapshot: string) {
        return yield* InstanceState.useEffect(state, (s) => s.restore(snapshot))
      }),
      revert: Effect.fn("Snapshot.revert")(function* (patches: Patch[]) {
        return yield* InstanceState.useEffect(state, (s) => s.revert(patches))
      }),
      diff: Effect.fn("Snapshot.diff")(function* (hash: string) {
        return yield* InstanceState.useEffect(state, (s) => s.diff(hash))
      }),
      diffFull: Effect.fn("Snapshot.diffFull")(function* (from: string, to: string) {
        return yield* InstanceState.useEffect(state, (s) => s.diffFull(from, to))
      }),
      diffFile: Effect.fn("Snapshot.diffFile")(function* (from: string, to: string, file: string) {
        return yield* InstanceState.useEffect(state, (s) => s.diffFile(from, to, file))
      }),
    })
  }),
)

export const node = LayerNode.make({
  service: Service,
  layer: layer,
  deps: [FSUtil.node, AppProcess.node, Config.node],
})

export * as Snapshot from "."
