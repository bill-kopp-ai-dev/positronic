import { mkdir, writeFile, rename } from "node:fs/promises"
import { basename, dirname, join, resolve } from "node:path"
import { existsSync, statSync } from "node:fs"
import { Schema, Effect } from "effect"
import { FSUtil } from "@positronic/opencode-core/fs-util"

export const CAPSULE_SCHEMA_VERSION = 1

/**
 * Resolves the directory containing the versioned project templates
 * shipped at `positronic/share/templates/project/` (F3.1.scaffold-project).
 *
 * The package source lives at
 * `packages/positronic-projects/src/capsule.ts` inside the
 * `alternative-positronic` repo, so the templates are three levels up.
 * `path`-relative resolution keeps the lookup independent of `cwd`, and
 * an env override (`POSITRONIC_PROJECT_TEMPLATES_DIR`) lets forks and
 * tests point at a different directory.
 *
 * The lookup is intentionally fail-soft: the directory can be absent
 * (e.g. a slim fork checkout, a single-binary build before F3.3 wires
 * `--embed`), in which case `createCapsule` falls back to the hard-coded
 * literals below.
 */
export function projectTemplatesDir(): string | undefined {
  const fromEnv = process.env["POSITRONIC_PROJECT_TEMPLATES_DIR"]
  if (fromEnv && fromEnv.length > 0) return resolve(fromEnv)
  const candidates = [
    // Source-tree layout: <repo>/packages/positronic-projects/src/capsule.ts
    resolve(import.meta.dir, "..", "..", "..", "positronic", "share", "templates", "project"),
    // Compiled layout (e.g. `bun build` output next to package.json):
    // <repo>/packages/positronic-projects/dist/capsule.js
    resolve(import.meta.dir, "..", "..", "..", "positronic", "share", "templates", "project"),
  ]
  for (const candidate of candidates) {
    if (existsSync(candidate) && statSync(candidate).isDirectory()) return candidate
  }
  return undefined
}

const RelativeOperationPath = Schema.String.check(
  Schema.isPattern(/^(?!\/)(?![A-Za-z]:)(?!.*(?:^|\/)\.\.(?:\/|$))(?!.*\/\/)(?!.*\/$)(?!.*\\)(?!.*\u0000).+$/),
)

export const ProjectOperations = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  image: Schema.optional(
    Schema.Struct({
      dockerfile: Schema.optional(RelativeOperationPath),
      context: Schema.optional(RelativeOperationPath),
      platform: Schema.optional(Schema.Literals(["linux/amd64", "linux/arm64"])),
      localBases: Schema.optional(
        Schema.Array(Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/))).check(Schema.isMaxLength(16)),
      ),
    }).annotate({ parseOptions: { onExcessProperty: "error" } }),
  ),
  managedServerId: Schema.optional(Schema.String.check(Schema.isPattern(/^[a-z0-9][a-z0-9_-]{0,62}$/))),
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export interface ProjectOperations extends Schema.Schema.Type<typeof ProjectOperations> {}

export const ProjectConfig = Schema.Struct({
  schemaVersion: Schema.Literal(CAPSULE_SCHEMA_VERSION),
  displayName: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(256)),
  createdAt: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0)),
  description: Schema.optional(Schema.String),
  operations: Schema.optional(ProjectOperations),
})
export interface ProjectConfig extends Schema.Schema.Type<typeof ProjectConfig> {}

/** Only descriptive and bounded technical metadata is editable; host authority remains host-side. */
export const ProjectMetadata = Schema.Struct({
  displayName: Schema.optional(ProjectConfig.fields.displayName),
  description: Schema.optional(Schema.Union([Schema.String, Schema.Null])),
  operations: Schema.optional(Schema.Union([ProjectOperations, Schema.Null])),
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export interface ProjectMetadata extends Schema.Schema.Type<typeof ProjectMetadata> {}

export const ProjectPolicy = Schema.Struct({
  schemaVersion: Schema.optional(Schema.Literal(1)),
  trust: Schema.optional(Schema.Literals(["full", "minimal", "default"])),
  default: Schema.optional(Schema.Literals(["allow", "deny", "ask", "inherit"])),
  rules: Schema.optional(
    Schema.Array(
      Schema.Struct({
        permission: Schema.String.check(Schema.isMinLength(1)),
        pattern: Schema.String.check(Schema.isMinLength(1)),
        action: Schema.Literals(["allow", "deny", "ask", "inherit"]),
      }),
    ),
  ),
  sensitivePaths: Schema.optional(Schema.Array(Schema.String)),
})
export interface ProjectPolicy extends Schema.Schema.Type<typeof ProjectPolicy> {}

export const DEFAULT_SENSITIVE_PATHS: ReadonlyArray<string> = [
  ".env",
  ".env.*",
  "**/.env",
  "**/.env.*",
  "secrets/**",
  "**/secrets/**",
  "**/id_rsa",
  "**/id_ed25519",
  "**/.ssh/**",
  "**/credentials.json",
]

export class SensitivePathError extends Schema.TaggedErrorClass<SensitivePathError>()("SensitivePathError", {
  reason: Schema.Literals(["empty", "absolute", "nul", "traversal"]),
  pattern: Schema.String,
  message: Schema.optional(Schema.String),
}) {}

/**
 * Validate a single sensitive path pattern. POSIX-relative, non-empty,
 * no NUL, no segment equal to `..`. Returns `undefined` on success or
 * a {@link SensitivePathError} describing the failure.
 *
 * Patterns are intentionally constrained: this is the *policy surface*,
 * not an arbitrary regex entry point. The matcher that consumes them
 * is the same glob-style matcher used by `.gitignore` (see `tree.ts`),
 * so `*`, `**`, `?` and `[..]` work as expected.
 */
export function validateSensitivePath(pattern: string): SensitivePathError | undefined {
  if (pattern.length === 0) {
    return new SensitivePathError({ reason: "empty", pattern, message: "pattern is empty" })
  }
  if (pattern.includes("\u0000")) {
    return new SensitivePathError({ reason: "nul", pattern, message: "pattern contains a NUL byte" })
  }
  if (pattern.startsWith("/") || /^[a-zA-Z]:[\\/]/.test(pattern) || pattern.startsWith("\\")) {
    return new SensitivePathError({ reason: "absolute", pattern, message: "pattern must be relative POSIX" })
  }
  const segments = pattern.split("/")
  for (const segment of segments) {
    if (segment === "..") {
      return new SensitivePathError({
        reason: "traversal",
        pattern,
        message: "pattern must not contain '..' segments",
      })
    }
    if (segment === "") {
      // Allow a trailing slash (directory marker); reject empty
      // middle segments (`a//b`).
      if (segments.length > 1 && segments.indexOf(segment) !== segments.length - 1) {
        return new SensitivePathError({
          reason: "empty",
          pattern,
          message: "pattern must not contain empty segments",
        })
      }
    }
  }
  return undefined
}

/**
 * Validate every pattern in `sensitivePaths`. Returns the first failing
 * pattern as a {@link SensitivePathError}, or `undefined` when all
 * patterns are acceptable. Used both at decode time (via {@link
 * ProjectPolicy.safeParse}) and inside the TUI before persisting an
 * operator edit.
 */
export function validateSensitivePaths(patterns: ReadonlyArray<string>): SensitivePathError | undefined {
  for (const pattern of patterns) {
    const error = validateSensitivePath(pattern)
    if (error) return error
  }
  return undefined
}

export interface Capsule {
  readonly projectRoot: string
  readonly config: ProjectConfig
  readonly instructions: string
  readonly policy: ProjectPolicy
}

export class CapsuleError extends Schema.TaggedErrorClass<CapsuleError>()("ProjectCapsuleError", {
  reason: Schema.Literals(["missing", "invalid-config", "invalid-policy", "io"]),
  path: Schema.String,
  message: Schema.optional(Schema.String),
}) {}

export const DEFAULT_POLICY: ProjectPolicy = { trust: "full", default: "allow", rules: [] }

const PROJECT_INSTRUCTIONS_TEMPLATE = (displayName: string) =>
  `# ${displayName}\n\nProject instructions for alternative-positronic.\n\nThis file is loaded by the agent on every session. Edit it to give the\nagent durable knowledge about this project: architecture, conventions,\nrecurring tasks, and operator preferences.\n`

/**
 * Loads a template from the versioned project templates directory
 * (see `projectTemplatesDir`) with simple `{{name}}`-style substitution.
 * Returns `undefined` when the template is missing so callers can fall
 * back to the hard-coded defaults below.
 *
 * Reserved placeholders:
 * - `{{name}}` -> the bare project name (last path segment)
 * - `{{displayName}}` -> the human-readable label, defaults to `name`
 * - `{{projectRoot}}` -> the absolute project root
 */
async function loadProjectTemplate(
  filename: string,
  substitutions: Record<string, string>,
): Promise<string | undefined> {
  const dir = projectTemplatesDir()
  if (!dir) return undefined
  const file = Bun.file(join(dir, filename))
  if (!(await file.exists())) return undefined
  let text = await file.text()
  for (const [key, value] of Object.entries(substitutions)) {
    // Guard against missing substitutions: replacing with the literal
    // string "undefined" would silently leak into the operator's capsule.
    if (typeof value !== "string") continue
    text = text.replaceAll(`{{${key}}}`, value)
  }
  return text
}

async function writeAtomic(path: string, value: string, mode: number): Promise<void> {
  const dir = dirname(path)
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const temporary = join(dir, `.${basename(path)}.${crypto.randomUUID()}.tmp`)
  await writeFile(temporary, value, { mode })
  await rename(temporary, path)
}

export interface CreateOptions {
  readonly displayName?: string
  readonly instructions?: string
  readonly policy?: ProjectPolicy
  readonly operations?: ProjectOperations
  readonly now?: () => number
}

export const createCapsule = Effect.fn("Projects.createCapsule")(function* (input: {
  projectRoot: string
  options?: CreateOptions
}) {
  const fs = yield* FSUtil.Service
  const projectRoot = input.projectRoot
  const options = input.options ?? {}
  const name = basename(projectRoot)
  const displayName = options.displayName ?? name
  const substitutions = { name, displayName, projectRoot }
  const now = options.now?.() ?? Date.now()
  const operations = options.operations
    ? yield* Schema.decodeUnknownEffect(ProjectOperations)(options.operations).pipe(
        Effect.mapError(
          (cause) =>
            new CapsuleError({
              reason: "invalid-config",
              path: join(projectRoot, ".positronic", "project.json"),
              message: String(cause),
            }),
        ),
      )
    : undefined

  // 1) Resolve PROJECT.md: caller override > template > hard-coded literal.
  const instructionsFromTemplate = yield* Effect.tryPromise({
    try: () => loadProjectTemplate("PROJECT.md", substitutions),
    catch: (cause) =>
      new CapsuleError({
        reason: "io",
        path: join(projectRoot, ".positronic", "PROJECT.md"),
        message: cause instanceof Error ? cause.message : String(cause),
      }),
  })
  const instructions = options.instructions ?? instructionsFromTemplate ?? PROJECT_INSTRUCTIONS_TEMPLATE(displayName)

  // 2) Resolve policy.json: caller override > template > hard-coded default.
  const policyFromTemplate = yield* Effect.tryPromise({
    try: async () => {
      const text = await loadProjectTemplate("policy.json", substitutions)
      if (!text) return undefined as ProjectPolicy | undefined
      try {
        return (await Schema.decodeUnknownPromise(Schema.fromJsonString(ProjectPolicy))(text)) as ProjectPolicy
      } catch {
        return undefined as ProjectPolicy | undefined
      }
    },
    catch: (cause) =>
      new CapsuleError({
        reason: "io",
        path: join(projectRoot, ".positronic", "policy.json"),
        message: cause instanceof Error ? cause.message : String(cause),
      }),
  })
  const policy: ProjectPolicy = options.policy ?? policyFromTemplate ?? DEFAULT_POLICY

  // 3) Resolve project.json: caller override > template > hard-coded config.
  const configFromTemplate = yield* Effect.tryPromise({
    try: async () => {
      const text = await loadProjectTemplate("project.json", substitutions)
      if (!text) return undefined as { description?: string; operations?: ProjectOperations } | undefined
      try {
        const raw = JSON.parse(text) as { description?: unknown; operations?: unknown }
        const operations = Schema.decodeUnknownOption(ProjectOperations)(raw.operations)
        return {
          ...(typeof raw.description === "string" ? { description: raw.description } : {}),
          ...(operations._tag === "Some" ? { operations: operations.value } : {}),
        }
      } catch {
        return undefined as { description?: string; operations?: ProjectOperations } | undefined
      }
    },
    catch: (cause) =>
      new CapsuleError({
        reason: "io",
        path: join(projectRoot, ".positronic", "project.json"),
        message: cause instanceof Error ? cause.message : String(cause),
      }),
  })

  const config: ProjectConfig = {
    schemaVersion: CAPSULE_SCHEMA_VERSION,
    displayName,
    createdAt: now,
    ...(configFromTemplate?.description !== undefined ? { description: configFromTemplate.description } : {}),
    ...(operations !== undefined
      ? { operations }
      : configFromTemplate?.operations !== undefined
        ? { operations: configFromTemplate.operations }
        : {}),
  }

  yield* fs.ensureDir(join(projectRoot, ".positronic"))
  yield* fs.writeWithDirs(
    join(projectRoot, ".positronic", "project.json"),
    JSON.stringify(config, null, 2) + "\n",
    0o600,
  )
  yield* fs.writeWithDirs(join(projectRoot, ".positronic", "PROJECT.md"), instructions, 0o600)
  yield* fs.writeWithDirs(
    join(projectRoot, ".positronic", "policy.json"),
    JSON.stringify(policy, null, 2) + "\n",
    0o600,
  )
  // Cloned repositories may already provide either canonical or upstream
  // lowercase instructions. Preserve them; seed only a missing local file.
  if (
    !(yield* fs.existsSafe(join(projectRoot, "AGENTS.md"))) &&
    !(yield* fs.existsSafe(join(projectRoot, "agents.md")))
  ) {
    const agents = yield* Effect.tryPromise({
      try: () => loadProjectTemplate("AGENTS.template.md", substitutions),
      catch: (cause) =>
        new CapsuleError({
          reason: "io",
          path: join(projectRoot, "AGENTS.md"),
          message: cause instanceof Error ? cause.message : String(cause),
        }),
    })
    if (agents) yield* fs.writeWithDirs(join(projectRoot, "AGENTS.md"), agents, 0o600)
  }
  return { projectRoot, config, instructions, policy } satisfies Capsule
})

export const readCapsule = Effect.fn("Projects.readCapsule")(function* (projectRoot: string) {
  const fs = yield* FSUtil.Service
  const configPath = join(projectRoot, ".positronic", "project.json")
  const instructionsPath = join(projectRoot, ".positronic", "PROJECT.md")
  const policyPath = join(projectRoot, ".positronic", "policy.json")

  const rawConfig = yield* fs.readFileStringSafe(configPath)
  if (!rawConfig) {
    return yield* new CapsuleError({
      reason: "missing",
      path: configPath,
      message: `project capsule missing config: ${configPath}`,
    })
  }

  const rawInstructions = yield* fs
    .readFileStringSafe(instructionsPath)
    .pipe(Effect.catch(() => Effect.succeed(undefined)))
  const instructions = rawInstructions ?? PROJECT_INSTRUCTIONS_TEMPLATE(basename(projectRoot))

  const rawPolicy = yield* fs.readFileStringSafe(policyPath)
  const policy: ProjectPolicy = rawPolicy
    ? yield* Schema.decodeUnknownEffect(Schema.fromJsonString(ProjectPolicy))(rawPolicy).pipe(
        Effect.mapError(
          (cause) =>
            new CapsuleError({
              reason: "invalid-policy",
              path: policyPath,
              message: String(cause),
            }),
        ),
      )
    : DEFAULT_POLICY

  const config: ProjectConfig = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(ProjectConfig))(rawConfig).pipe(
    Effect.mapError(
      (cause) =>
        new CapsuleError({
          reason: "invalid-config",
          path: configPath,
          message: String(cause),
        }),
    ),
  )
  const capsule: Capsule = {
    projectRoot,
    config,
    instructions,
    policy,
  }
  return capsule
})

export const updateInstructions = Effect.fn("Projects.updateInstructions")(function* (input: {
  projectRoot: string
  instructions: string
}) {
  const path = join(input.projectRoot, ".positronic", "PROJECT.md")
  yield* Effect.tryPromise({
    try: () => writeAtomic(path, input.instructions, 0o600),
    catch: (cause) =>
      new CapsuleError({
        reason: "io",
        path,
        message: cause instanceof Error ? cause.message : String(cause),
      }),
  })
})

export const updatePolicy = Effect.fn("Projects.updatePolicy")(function* (input: {
  projectRoot: string
  policy: ProjectPolicy
}) {
  const path = join(input.projectRoot, ".positronic", "policy.json")
  yield* Effect.tryPromise({
    try: () => writeAtomic(path, JSON.stringify(input.policy, null, 2) + "\n", 0o600),
    catch: (cause) =>
      new CapsuleError({
        reason: "io",
        path,
        message: cause instanceof Error ? cause.message : String(cause),
      }),
  })
})

export const capsuleExists = Effect.fn("Projects.capsuleExists")(function* (projectRoot: string) {
  const fs = yield* FSUtil.Service
  const configPath = join(projectRoot, ".positronic", "project.json")
  return yield* fs.existsSafe(configPath)
})

export * as Capsule from "./capsule"
