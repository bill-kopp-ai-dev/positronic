import { spawnSync } from "node:child_process"
import { Effect, Schema } from "effect"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { projectTemplatesDir } from "./capsule"

const DEFAULT_AUTHOR_NAME = "Positronic"
const DEFAULT_AUTHOR_EMAIL = "positronic@local"
const DEFAULT_BRANCH = "main"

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

function runGit(args: readonly string[], cwd: string): SpawnResult {
  try {
    const proc = spawnSync("git", args, {
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
      encoding: "utf8",
    })
    return {
      exitCode: proc.status ?? 0,
      stdout: proc.stdout ?? "",
      stderr: proc.stderr ?? "",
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
  if (result.error) {
    const code = (result.error as NodeJS.ErrnoException).code
    if (code === "ENOENT") return true
  }
  return /command not found|not found|No such file/i.test(result.stderr)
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

  const fs = yield* FSUtil.Service
  const projectRoot = input.projectRoot
  const authorName = validatedOptions.authorName ?? DEFAULT_AUTHOR_NAME
  const authorEmail = validatedOptions.authorEmail ?? DEFAULT_AUTHOR_EMAIL
  const branch = validatedOptions.branch ?? DEFAULT_BRANCH
  // `loadGitignoreTemplate` already handles its own errors (missing
  // directory, unreadable file) and returns `DEFAULT_GITIGNORE` in
  // those cases. We still wrap it in `Effect.promise` so the
  // template load runs off the synchronous path and the rest of
  // the function stays an `Effect.fn` generator.
  const gitignore =
    validatedOptions.gitignore ??
    (yield* Effect.promise(() => loadGitignoreTemplate({})))

  // 1) git init (no-op if .git/ already exists; succeeds either way).
  const initArgs = [
    "-c",
    `user.name=${authorName}`,
    "-c",
    `user.email=${authorEmail}`,
    "-c",
    `init.defaultBranch=${branch}`,
    "init",
  ]
  const initResult = runGit(initArgs, projectRoot)
  if (initResult.error || initResult.exitCode !== 0) {
    if (isGitMissing(initResult)) {
      const reason = "git binary not found in PATH"
      console.warn(`[positronic-projects] ${reason}; skipping git init for ${projectRoot}`)
      return { initialized: false, committed: false, reason } satisfies GitInitResult
    }
    const reason = `git init failed: ${initResult.stderr || initResult.error?.message || "unknown error"}`
    console.warn(`[positronic-projects] ${reason}`)
    return { initialized: false, committed: false, reason } satisfies GitInitResult
  }

  // 2) Write `.gitignore` (only if it does not already exist —
  // never overwrite an operator's hand-edited file).
  const gitignorePath = `${projectRoot}/.gitignore`
  const gitignoreExists = yield* fs.existsSafe(gitignorePath)
  if (!gitignoreExists) {
    yield* fs
      .writeWithDirs(gitignorePath, gitignore, 0o600)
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
  }

  // 3) Optional initial commit. We always stage so the commit lands
  // whether the operator wants `.positronic/` in their first commit
  // or not — the working tree is empty otherwise.
  const commitInitial = validatedOptions.commitInitial ?? false
  if (!commitInitial) {
    return { initialized: true, committed: false } satisfies GitInitResult
  }

  const addResult = runGit(["add", "-A"], projectRoot)
  if (addResult.error || addResult.exitCode !== 0) {
    const reason = `git add failed: ${addResult.stderr || addResult.error?.message || "unknown error"}`
    console.warn(`[positronic-projects] ${reason}`)
    return { initialized: true, committed: false, reason } satisfies GitInitResult
  }

  const staged = runGit(["diff", "--cached", "--name-only"], projectRoot)
  if (staged.exitCode !== 0) {
    const reason = `git diff --cached failed: ${staged.stderr || "unknown error"}`
    console.warn(`[positronic-projects] ${reason}`)
    return { initialized: true, committed: false, reason } satisfies GitInitResult
  }
  if (staged.stdout.trim().length === 0) {
    // Nothing staged — treat as no-op success.
    return { initialized: true, committed: true } satisfies GitInitResult
  }

  const name = projectRoot.split("/").pop() ?? projectRoot
  const commitArgs = [
    "-c",
    `user.name=${authorName}`,
    "-c",
    `user.email=${authorEmail}`,
    "commit",
    "-m",
    `chore(positronic): bootstrap project ${name}`,
    "--no-verify",
  ]
  const commitResult = runGit(commitArgs, projectRoot)
  if (commitResult.error || commitResult.exitCode !== 0) {
    const reason = `git commit failed: ${commitResult.stderr || commitResult.error?.message || "unknown error"}`
    console.warn(`[positronic-projects] ${reason}`)
    return { initialized: true, committed: false, reason } satisfies GitInitResult
  }

  return { initialized: true, committed: true } satisfies GitInitResult
})

export * as Git from "./git"