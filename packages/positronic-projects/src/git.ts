import { spawnSync } from "node:child_process"
import { Effect, Schema } from "effect"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { projectTemplatesDir } from "./capsule"

export const DEFAULT_AUTHOR_NAME = "Positronic"
export const DEFAULT_AUTHOR_EMAIL = "positronic@local"
export const DEFAULT_BRANCH = "main"

const DEFAULT_GITIGNORE = `# Positronic runtime state — never tracked.
# Override per-project by passing \`git.gitignore\` through
# \`experimental.positronic.project.create\` or by editing the file after
# \`projects create\` returns.
.positronic/cache/
.positronic/journal.lock
.positronic/scratch/
.positronic/*.local.*
`

export const GitInitOptions = Schema.Struct({
  enabled: Schema.optional(Schema.Boolean),
  commitInitial: Schema.optional(Schema.Boolean),
  authorName: Schema.optional(Schema.String.check(Schema.isMinLength(1))),
  authorEmail: Schema.optional(Schema.String.check(Schema.isMinLength(1))),
  gitignore: Schema.optional(Schema.String),
  branch: Schema.optional(Schema.String.check(Schema.isMinLength(1))),
})
export interface GitInitOptions extends Schema.Schema.Type<typeof GitInitOptions> {}

/**
 * Result of `initGit`. Always succeeds from the caller's point of
 * view: when `git` is unavailable or any step fails, `initialized`
 * and/or `committed` are `false` and `reason` carries a short
 * human-readable explanation. The capsule is on disk either way.
 */
export const GitInitResult = Schema.Struct({
  initialized: Schema.Boolean,
  committed: Schema.Boolean,
  reason: Schema.optional(Schema.String),
})
export interface GitInitResult extends Schema.Schema.Type<typeof GitInitResult> {}

export class GitError extends Schema.TaggedErrorClass<GitError>()("ProjectGitError", {
  reason: Schema.Literals(["git-missing", "init-failed", "commit-failed", "gitignore-failed"]),
  path: Schema.optional(Schema.String),
  message: Schema.optional(Schema.String),
}) {}

interface SpawnResult {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
  readonly error?: Error
}

function safeGitMessage(text: string) {
  return text.replace(/[\x00-\x08\x0B-\x1F\x7F-\x9F]/g, (char) =>
    `\\x${char.charCodeAt(0).toString(16).padStart(2, "0")}`,
  )
}

function runGit(args: readonly string[], cwd: string): SpawnResult {
  try {
    const proc = spawnSync("git", args, {
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
      encoding: "utf8",
    })
    return {
      exitCode: proc.status ?? (proc.signal ? 1 : 0),
      stdout: proc.stdout ?? "",
      stderr: safeGitMessage(proc.stderr ?? ""),
      ...(proc.error ? { error: proc.error } : {}),
    }
  } catch (cause) {
    return {
      exitCode: 1,
      stdout: "",
      stderr: "",
      ...(cause instanceof Error ? { error: cause } : { error: new Error(String(cause)) }),
    }
  }
}

function isGitMissing(result: SpawnResult): boolean {
  // Only the `ENOENT` spawn error reliably means the `git` binary
  // is not on `PATH`. Matching stderr text would map legitimate
  // git errors like "fatal: pathspec 'X' did not match any file(s)
  // known to git" to a false positive `git-missing` and skip the
  // surrounding create/clone flow with the wrong diagnostic.
  if (result.error) {
    const code = (result.error as NodeJS.ErrnoException).code
    if (code === "ENOENT") return true
  }
  return false
}

/**
 * Loads the `.gitignore` template from the versioned project
 * templates directory with optional `{{name}}`/`{{displayName}}`/
 * `{{projectRoot}}` substitution. Falls back to the hard-coded
 * baseline when the directory is missing or the file cannot be
 * read. Kept as a `Promise` because templates are static and we
 * do not need the `Effect` machinery here.
 */
export async function loadGitignoreTemplate(substitutions: Record<string, string>): Promise<string> {
  const dir = projectTemplatesDir()
  if (!dir) return DEFAULT_GITIGNORE
  try {
    const file = Bun.file(`${dir}/.gitignore`)
    if (!(await file.exists())) return DEFAULT_GITIGNORE
    let text = await file.text()
    for (const [key, value] of Object.entries(substitutions)) {
      if (typeof value !== "string") continue
      text = text.replaceAll(`{{${key}}}`, value)
    }
    return text
  } catch {
    return DEFAULT_GITIGNORE
  }
}

/**
 * Initialises a git repository inside `projectRoot`, optionally
 * writes a `.gitignore`, and optionally creates an initial commit.
 *
 * Fail-open contract: if `git` is missing or any step fails, the
 * returned effect yields `{ initialized: false, committed: false,
 * reason: <text> }` and writes a single warning to stderr. The
 * caller (`RegistryImpl.create`) surfaces the result via
 * `ProjectSummary.git` and continues without aborting the capsule
 * creation. The intent is that `projects create` always succeeds
 * when the capsule is on disk.
 *
 * `initGit` is a thin orchestrator over three smaller helpers
 * (`initRepo`, `writeGitignore`, `commitBootstrap`) so that the
 * `projects-clone` flow can reuse `commitBootstrap` without
 * re-running `git init` (the clone already created `.git/`).
 */
export const initGit = Effect.fn("Projects.initGit")(function* (input: {
  projectRoot: string
  options?: GitInitOptions
}) {
  // Validate the caller-supplied options before doing anything. We
  // do this at the entry point so that direct callers (other
  // Effect services, scripts, future MCP backends) get the same
  // guarantee as the CLI yargs `.check()`. When validation fails
  // we honour the fail-open contract and skip git init rather than
  // aborting the surrounding `projects create`.
  const options = input.options ?? {}
  const validation = Schema.decodeUnknownOption(GitInitOptions)(options)
  if (validation._tag === "None") {
    const reason = `invalid git options: ${JSON.stringify(options)} did not match GitInitOptions`
    console.warn(`[positronic-projects] ${reason}; skipping git init for ${input.projectRoot}`)
    return { initialized: false, committed: false, reason } satisfies GitInitResult
  }
  const validatedOptions = validation.value
  const enabled = validatedOptions.enabled ?? true
  if (!enabled) {
    return { initialized: false, committed: false } satisfies GitInitResult
  }

  const projectRoot = input.projectRoot
  const authorName = validatedOptions.authorName ?? DEFAULT_AUTHOR_NAME
  const authorEmail = validatedOptions.authorEmail ?? DEFAULT_AUTHOR_EMAIL
  const branch = validatedOptions.branch ?? DEFAULT_BRANCH

  const initOutcome = yield* initRepo({ projectRoot, authorName, authorEmail, branch })
  if (initOutcome.kind === "skipped") {
    return { initialized: false, committed: false, ...(initOutcome.reason !== undefined ? { reason: initOutcome.reason } : {}) } satisfies GitInitResult
  }

  yield* writeGitignore({
    projectRoot,
    ...(validatedOptions.gitignore !== undefined ? { gitignore: validatedOptions.gitignore } : {}),
  })

  const commitInitial = validatedOptions.commitInitial ?? false
  if (!commitInitial) {
    return { initialized: true, committed: false } satisfies GitInitResult
  }

  const commitOutcome = yield* commitBootstrap({ projectRoot, authorName, authorEmail })
  if (commitOutcome.kind === "committed") {
    return { initialized: true, committed: true } satisfies GitInitResult
  }
  return {
    initialized: true,
    committed: false,
    ...(commitOutcome.reason !== undefined ? { reason: commitOutcome.reason } : {}),
  } satisfies GitInitResult
})

interface InitRepoOk {
  readonly kind: "ok"
}
interface InitRepoSkipped {
  readonly kind: "skipped"
  readonly reason: string
}
type InitRepoOutcome = InitRepoOk | InitRepoSkipped

/**
 * Runs `git init` inside `projectRoot` with the supplied author
 * identity and branch. Fail-open: when `git` is missing or the
 * command exits non-zero, logs a warning and yields
 * `{ kind: "skipped", reason }`. Otherwise yields
 * `{ kind: "ok" }`. The directory's `.git/` is left untouched when
 * `git init` succeeds (the command is a no-op when `.git/` already
 * exists).
 */
export const initRepo = Effect.fn("Projects.initRepo")(function* (input: {
  projectRoot: string
  authorName: string
  authorEmail: string
  branch: string
}): Generator<Effect.Effect<InitRepoOutcome, never, never>, InitRepoOutcome, unknown> {
  const args = [
    "-c",
    `user.name=${input.authorName}`,
    "-c",
    `user.email=${input.authorEmail}`,
    "-c",
    `init.defaultBranch=${input.branch}`,
    "init",
  ]
  const result = runGit(args, input.projectRoot)
  if (result.error || result.exitCode !== 0) {
    if (isGitMissing(result)) {
      const reason = "git binary not found in PATH"
      console.warn(`[positronic-projects] ${reason}; skipping git init for ${input.projectRoot}`)
      return { kind: "skipped", reason } satisfies InitRepoSkipped
    }
    const reason = `git init failed: ${result.stderr || result.error?.message || "unknown error"}`
    console.warn(`[positronic-projects] ${reason}`)
    return { kind: "skipped", reason } satisfies InitRepoSkipped
  }
  return { kind: "ok" } satisfies InitRepoOk
})

/**
 * Writes `<projectRoot>/.gitignore` only when the file does not
 * already exist. Caller can override the contents via
 * `gitignore`; otherwise the versioned template is loaded (with
 * the hard-coded baseline as a final fallback). Fail-open: a write
 * failure is logged and swallowed so the surrounding git init /
 * clone flow continues.
 */
export const writeGitignore = Effect.fn("Projects.writeGitignore")(function* (input: {
  projectRoot: string
  gitignore?: string
}) {
  const fs = yield* FSUtil.Service
  const gitignorePath = `${input.projectRoot}/.gitignore`
  const existing = yield* fs.existsSafe(gitignorePath)
  if (existing) return
  const text =
    input.gitignore ?? (yield* Effect.promise(() => loadGitignoreTemplate({})))
  yield* fs
    .writeWithDirs(gitignorePath, text, 0o600)
    .pipe(
      Effect.tapError((cause) =>
        Effect.sync(() => {
          const message = cause instanceof Error ? cause.message : String(cause)
          console.warn(
            `[positronic-projects] failed to write .gitignore (${message}); continuing without it`,
          )
        }),
      ),
      Effect.orElseSucceed(() => undefined),
    )
})

interface BootstrapCommitted {
  readonly kind: "committed"
}
interface BootstrapNoOp {
  readonly kind: "no-op"
}
interface BootstrapFailed {
  readonly kind: "failed"
  readonly reason: string
}
type CommitBootstrapOutcome = BootstrapCommitted | BootstrapNoOp | BootstrapFailed

/**
 * Stages the working tree with `git add -A` and creates a
 * `chore(positronic): bootstrap project <name>` commit on top. Used
 * by both `initGit` (after a fresh `git init`) and `projects-clone`
 * (where `.git/` is already present from the clone). Fail-open:
 * failures yield `{ kind: "failed", reason }` and are surfaced by
 * the caller. `--no-verify` only bypasses `pre-commit` /
 * `pre-commit-msg`; `commit-msg`, `post-commit`, `pre-push` etc.
 * keep running (see TEST-GUIDE.md step 4.f).
 */
export const commitBootstrap = Effect.fn("Projects.commitBootstrap")(function* (input: {
  projectRoot: string
  authorName: string
  authorEmail: string
}) {
  const addResult = runGit(["add", "-A"], input.projectRoot)
  if (addResult.error || addResult.exitCode !== 0) {
    const reason = `git add failed: ${addResult.stderr || addResult.error?.message || "unknown error"}`
    console.warn(`[positronic-projects] ${reason}`)
    return { kind: "failed", reason } satisfies BootstrapFailed
  }

  const staged = runGit(["diff", "--cached", "--name-only"], input.projectRoot)
  if (staged.exitCode !== 0) {
    const reason = `git diff --cached failed: ${staged.stderr || "unknown error"}`
    console.warn(`[positronic-projects] ${reason}`)
    return { kind: "failed", reason } satisfies BootstrapFailed
  }
  if (staged.stdout.trim().length === 0) {
    // Nothing staged — treat as no-op success.
    return { kind: "no-op" } satisfies BootstrapNoOp
  }

  const name = input.projectRoot.split("/").pop() ?? input.projectRoot
  const commitArgs = [
    "-c",
    `user.name=${input.authorName}`,
    "-c",
    `user.email=${input.authorEmail}`,
    "commit",
    "-m",
    `chore(positronic): bootstrap project ${name}`,
    "--no-verify",
  ]
  const commitResult = runGit(commitArgs, input.projectRoot)
  if (commitResult.error || commitResult.exitCode !== 0) {
    const reason = `git commit failed: ${commitResult.stderr || commitResult.error?.message || "unknown error"}`
    console.warn(`[positronic-projects] ${reason}`)
    return { kind: "failed", reason } satisfies BootstrapFailed
  }
  return { kind: "committed" } satisfies BootstrapCommitted
})

export * as Git from "./git"
