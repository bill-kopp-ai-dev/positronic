import { spawnSync } from "node:child_process"
import { Effect, Schema } from "effect"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { join } from "node:path"
import { ProjectOperations } from "./capsule"

export const CloneInput = Schema.Struct({
  url: Schema.String.check(Schema.isMinLength(1)),
  name: Schema.optional(Schema.String.check(Schema.isPattern(/^[a-z0-9][a-z0-9-]{0,62}$/))),
  displayName: Schema.optional(Schema.String),
  instructions: Schema.optional(Schema.String),
  trust: Schema.optional(Schema.Literals(["full", "minimal", "default"])),
  operations: Schema.optional(ProjectOperations),
  git: Schema.optional(
    Schema.Struct({
      enabled: Schema.optional(Schema.Boolean),
      commitInitial: Schema.optional(Schema.Boolean),
      authorName: Schema.optional(Schema.String.check(Schema.isMinLength(1))),
      authorEmail: Schema.optional(Schema.String.check(Schema.isMinLength(1))),
      branch: Schema.optional(Schema.String.check(Schema.isMinLength(1))),
      recurseSubmodules: Schema.optional(Schema.Boolean),
    }),
  ),
  analyze: Schema.optional(Schema.Boolean),
  skipBootstrap: Schema.optional(Schema.Boolean),
  overwriteEmpty: Schema.optional(Schema.Boolean),
})
export interface CloneInput extends Schema.Schema.Type<typeof CloneInput> {}

export class CloneError extends Schema.TaggedErrorClass<CloneError>()("ProjectCloneError", {
  reason: Schema.Literals([
    "invalid-url",
    "git-missing",
    "already-exists",
    "clone-failed",
    "checkout-failed",
    "io",
  ]),
  path: Schema.optional(Schema.String),
  message: Schema.optional(Schema.String),
}) {}

function safeGitMessage(text: string) {
  return text.replace(/[\x00-\x08\x0B-\x1F\x7F-\x9F]/g, (char) =>
    `\\x${char.charCodeAt(0).toString(16).padStart(2, "0")}`,
  )
}

export interface CloneAnalysis {
  readonly defaultBranch: string
  readonly remoteUrl: string
  readonly headCommit: string
  readonly isClean: boolean
  readonly inferredStack: readonly string[]
  readonly inferredVerify: readonly string[]
  readonly hasGitignore: boolean
  readonly hasReadme: boolean
  readonly hasLicense: boolean
}

// Schemes accepted by `git clone`. We refuse URLs we cannot
// recognise as a git remote to avoid surprising the operator with
// `git clone`'s "fatal: repository '...' does not exist" later.
// `file://` is included so tests can stand up local remotes via
// `mkdtemp` + `git init` without network access.
const ACCEPTED_URL_RE =
  /^(?:https?:\/\/|ssh:\/\/|git:\/\/|file:\/\/|git@[A-Za-z0-9._-]+:[A-Za-z0-9._-]+\/)/

function isAcceptedUrl(url: string): boolean {
  if (!url) return false
  if (/\s/.test(url)) return false
  return ACCEPTED_URL_RE.test(url)
}

/**
 * Derives a project slug from a clone URL. The result is always
 * lowercase, kebab-case, matches `^[a-z0-9][a-z0-9-]{0,62}$`,
 * and is safe to pass as the `<name>` positional of
 * `experimental.positronic.project.create`.
 *
 * Examples:
 *   https://github.com/anomalyco/opencode.git     -> "opencode"
 *   git@github.com:anomalyco/opencode.git         -> "opencode"
 *   ssh://git@gitlab.example.com/group/Repo       -> "repo"
 *   https://github.com/Foo/Bar.Baz                -> "bar-baz"
 *   "" or "not a url"                             -> throws (caller maps to CloneError)
 */
export function deriveProjectNameFromUrl(url: string): string {
  const trimmed = url.trim()
  if (!isAcceptedUrl(trimmed)) {
    throw new CloneError({ reason: "invalid-url", message: `not a recognised git URL: ${JSON.stringify(url)}` })
  }
  let tail = trimmed
  while (tail.endsWith("/")) tail = tail.slice(0, -1)
  if (tail.endsWith(".git")) tail = tail.slice(0, -4)
  const slash = tail.lastIndexOf("/")
  const colon = tail.lastIndexOf(":")
  const cut = Math.max(slash, colon)
  const segment = cut >= 0 ? tail.slice(cut + 1) : tail
  const slug = segment
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(slug)) {
    throw new CloneError({
      reason: "invalid-url",
      message: `derived slug ${JSON.stringify(slug)} from URL ${JSON.stringify(url)} does not match the project name shape`,
    })
  }
  return slug
}

interface SpawnResult {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
  readonly error?: Error
}

function runGit(args: readonly string[], cwd?: string): SpawnResult {
  try {
    const proc = spawnSync("git", args, {
      ...(cwd !== undefined ? { cwd } : {}),
      stdio: ["ignore", "pipe", "pipe"],
      encoding: "utf8",
    })
    return {
      exitCode: proc.status ?? (proc.signal ? 1 : 0),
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
  // Only the `ENOENT` spawn error reliably means the `git` binary
  // is not on `PATH`. Substrings like "not found" or "No such
  // file" also appear in legitimate git stderr (e.g. `fatal:
  // Remote branch X not found in upstream origin` or `could not
  // find remote ref ...`), so matching the stderr text would
  // produce false positives and map a missing-branch / 404 to
  // `git-missing` instead of `clone-failed` / `checkout-failed`.
  if (result.error) {
    const code = (result.error as NodeJS.ErrnoException).code
    if (code === "ENOENT") return true
  }
  return false
}

/**
 * Validates `CloneInput` at the entry point. Mirrors the
 * `Git.initGit` validation: when validation fails, throws a
 * `CloneError(invalid-url)` so the caller can surface it verbatim.
 * `RegistryImpl.clone` lets the error propagate — clone is
 * fail-closed.
 */
export function validateCloneInput(input: CloneInput): void {
  const decoded = Schema.decodeUnknownOption(CloneInput)(input)
  if (decoded._tag === "None") {
    throw new CloneError({
      reason: "invalid-url",
      message: `invalid clone input: ${JSON.stringify(input)} did not match CloneInput`,
    })
  }
  if (!isAcceptedUrl(decoded.value.url.trim())) {
    throw new CloneError({
      reason: "invalid-url",
      message: `not a recognised git URL: ${JSON.stringify(decoded.value.url)}`,
    })
  }
  // Force the slug derivation to run; throws on bad URLs.
  deriveProjectNameFromUrl(decoded.value.url)
}

/**
 * Runs `git clone` synchronously into `target`. When the clone
 * fails, removes the partial directory and yields a `CloneError`.
 *
 * The pre-condition `target` does not exist is the caller's
 * responsibility (`RegistryImpl.clone` enforces this with
 * `fs.existsSafe` + `RegistryError(already-exists)`).
 */
export const cloneRepo = Effect.fn("Projects.cloneRepo")(function* (input: {
  url: string
  target: string
  recurseSubmodules?: boolean
  branch?: string
  removeTargetOnFailure?: boolean
}) {
  const fs = yield* FSUtil.Service
  const args: string[] = ["clone"]
  if (input.recurseSubmodules) args.push("--recurse-submodules")
  if (typeof input.branch === "string" && input.branch.length > 0) {
    args.push("--branch", input.branch, "--single-branch")
  }
  args.push(input.url, input.target)

  const result = runGit(args, process.cwd())
  if (result.error || result.exitCode !== 0) {
    // Best-effort cleanup: remove the partial directory so the
    // caller does not have to deal with a half-cloned tree.
    if (input.removeTargetOnFailure !== false) {
      yield* fs.remove(input.target, { recursive: true, force: true }).pipe(Effect.ignore)
    }
    if (isGitMissing(result)) {
      return yield* new CloneError({
        reason: "git-missing",
        path: input.target,
        message: "git binary not found in PATH",
      })
    }
    return yield* new CloneError({
      reason: "clone-failed",
      path: input.target,
      message: safeGitMessage(result.stderr || result.error?.message || `git clone exited with code ${result.exitCode}`),
    })
  }

  if (typeof input.branch === "string" && input.branch.length > 0) {
    // `git branch --show-current` returns the current branch name or
    // the empty string when the worktree is in detached HEAD state.
    // We use this instead of `symbolic-ref --short HEAD` because the
    // latter errors out (exit 1) on detached HEAD instead of giving
    // us a string we can compare.
    const head = runGit(["-C", input.target, "branch", "--show-current"])
    if (head.error || head.exitCode !== 0 || head.stdout.trim() !== input.branch) {
      if (input.removeTargetOnFailure !== false) {
        yield* fs.remove(input.target, { recursive: true, force: true }).pipe(Effect.ignore)
      }
      return yield* new CloneError({
        reason: "checkout-failed",
        path: input.target,
        message: `expected branch ${input.branch} after clone, got ${head.stdout.trim() || "(detached HEAD)"}`,
      })
    }
  }
})

const README_CANDIDATES = ["README.md", "README", "readme.md", "Readme.md"] as const
const LICENSE_CANDIDATES = ["LICENSE", "LICENSE.md", "license.md", "COPYING"] as const

const STACK_FILE_HINTS: ReadonlyArray<readonly [string, string]> = [
  ["bun.lockb", "bun"],
  ["bun.lock", "bun"],
  ["pnpm-lock.yaml", "pnpm"],
  ["yarn.lock", "yarn"],
  ["go.mod", "go"],
  ["Cargo.toml", "rust"],
  ["pyproject.toml", "python"],
  ["setup.py", "python"],
  ["Gemfile", "ruby"],
  ["mix.exs", "elixir"],
  ["build.gradle", "kotlin"],
  ["build.gradle.kts", "kotlin"],
  ["pom.xml", "java"],
]

function inferStackFromExistingFlags(flags: ReadonlyMap<string, boolean>): readonly string[] {
  const stack = new Set<string>()
  if (flags.get("package.json")) {
    stack.add("typescript")
    stack.add("node")
  }
  for (const [file, tag] of STACK_FILE_HINTS) {
    if (flags.get(file)) stack.add(tag)
  }
  return Array.from(stack).sort()
}

function inferVerifyFromPackageScripts(pkg: unknown, flags: ReadonlyMap<string, boolean>): readonly string[] {
  if (!pkg || typeof pkg !== "object") return []
  const scripts = (pkg as { scripts?: unknown }).scripts
  if (!scripts || typeof scripts !== "object") return []
  // Pick the package manager based on which lockfile is present.
  // `bun.lockb` / `bun.lock` beat `pnpm-lock.yaml` / `yarn.lock`
  // because bun reuses those formats; otherwise we fall back to npm.
  const runner = flags.get("bun.lockb") || flags.get("bun.lock")
    ? "bun"
    : flags.get("pnpm-lock.yaml")
      ? "pnpm"
      : flags.get("yarn.lock")
        ? "yarn"
        : "npm"
  const out: string[] = []
  for (const name of ["test", "typecheck", "lint", "check", "verify"]) {
    if (typeof (scripts as Record<string, unknown>)[name] === "string") {
      out.push(runner === "yarn" ? `${runner} ${name}` : `${runner} run ${name}`)
    }
  }
  return out
}

function inferVerifyFromMakefile(raw: string): readonly string[] {
  const targets = new Set<string>()
  for (const line of raw.split("\n")) {
    const match = /^([A-Za-z0-9_-]+)\s*:/.exec(line)
    if (!match) continue
    const target = match[1]
    if (target.startsWith(".")) continue
    if (target === "PHONY") continue
    if (target === "all") continue
    targets.add(target)
  }
  const out: string[] = []
  for (const target of ["test", "check", "lint", "verify", "build"]) {
    if (targets.has(target)) out.push(`make ${target}`)
  }
  return out
}

/**
 * Inspects a freshly-cloned tree and produces a `CloneAnalysis`
 * record. The analysis drives the `project-bootstrap` skill's
 * question 5/6 pre-fill.
 *
 * Read-only: never mutates `projectRoot`. Returns a sensible
 * `CloneAnalysis` even when the tree looks nothing like any of the
 * known stacks (every field falls back to empty / `false`).
 */
export const analyzeClonedRepo = Effect.fn("Projects.analyzeClonedRepo")(function* (input: {
  projectRoot: string
}) {
  const fs = yield* FSUtil.Service

  const headCommit = runGit(["-C", input.projectRoot, "rev-parse", "HEAD"]).stdout.trim() || "(unknown)"
  const remoteUrl =
    runGit(["-C", input.projectRoot, "remote", "get-url", "origin"]).stdout.trim() || "(no origin)"
  // Read origin/HEAD rather than the checked-out branch: when the
  // operator cloned `--branch release`, `defaultBranch` must still
  // report the remote default (usually main), not release. Unlike
  // `symbolic-ref --short HEAD`, this also works for detached HEAD.
  const remoteHead = runGit(["-C", input.projectRoot, "symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"])
    .stdout.trim()
  const defaultBranch =
    remoteHead.replace(/^origin\//, "") ||
    runGit(["-C", input.projectRoot, "branch", "--show-current"]).stdout.trim() ||
    runGit(["-C", input.projectRoot, "config", "--get", "init.defaultBranch"]).stdout.trim() ||
    "main"
  const isClean = runGit(["-C", input.projectRoot, "status", "--porcelain"]).stdout.trim().length === 0

  const stackFiles: ReadonlyArray<string> = [
    "package.json",
    ...STACK_FILE_HINTS.map(([file]) => file),
    ".gitignore",
    ...README_CANDIDATES,
    ...LICENSE_CANDIDATES,
    "Makefile",
    "tox.ini",
    "noxfile.py",
  ]
  const flags = new Map<string, boolean>()
  for (const file of stackFiles) {
    flags.set(file, yield* fs.existsSafe(join(input.projectRoot, file)))
  }

  const hasGitignore = flags.get(".gitignore") === true
  const hasReadme = README_CANDIDATES.some((name) => flags.get(name) === true)
  const hasLicense = LICENSE_CANDIDATES.some((name) => flags.get(name) === true)
  const inferredStack = inferStackFromExistingFlags(flags)

  const inferredVerify = yield* inferVerify(fs, input.projectRoot, flags)
  return {
    defaultBranch,
    remoteUrl,
    headCommit,
    isClean,
    inferredStack,
    inferredVerify,
    hasGitignore,
    hasReadme,
    hasLicense,
  } satisfies CloneAnalysis
})

const inferVerify: (
  fs: FSUtil.Interface,
  projectRoot: string,
  flags: ReadonlyMap<string, boolean>,
) => Effect.Effect<readonly string[], never, never> = Effect.fn(
  "Projects.inferVerify",
)(function* (fs: FSUtil.Interface, projectRoot: string, flags: ReadonlyMap<string, boolean>) {
  const out: string[] = []
  if (flags.get("package.json")) {
    const pkgRaw = yield* fs
      .readFileString(join(projectRoot, "package.json"))
      .pipe(Effect.catch(() => Effect.succeed("")))
    if (pkgRaw) {
      try {
        const pkg = JSON.parse(pkgRaw)
        out.push(...inferVerifyFromPackageScripts(pkg, flags))
      } catch {
        // ignore malformed package.json
      }
    }
  }
  if (flags.get("Makefile")) {
    const mkRaw = yield* fs
      .readFileString(join(projectRoot, "Makefile"))
      .pipe(Effect.catch(() => Effect.succeed("")))
    if (mkRaw) {
      out.push(...inferVerifyFromMakefile(mkRaw))
    }
  }
  if (flags.get("tox.ini") || flags.get("noxfile.py")) out.push("pytest")
  if (flags.get("go.mod")) out.push("go test ./...")
  if (flags.get("Cargo.toml")) out.push("cargo test")
  return Array.from(new Set(out)).sort()
})

export * as Clone from "./clone"

export { Clone as default } from "./clone"
