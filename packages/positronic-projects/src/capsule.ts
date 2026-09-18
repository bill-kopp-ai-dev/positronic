import { mkdir, writeFile, rename } from "node:fs/promises"
import { basename, dirname, join } from "node:path"
import { Schema, Effect } from "effect"
import { FSUtil } from "@opencode-ai/core/fs-util"

export const CAPSULE_SCHEMA_VERSION = 1

export const ProjectConfig = Schema.Struct({
  schemaVersion: Schema.Literal(CAPSULE_SCHEMA_VERSION),
  displayName: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(256)),
  createdAt: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0)),
  description: Schema.optional(Schema.String),
})
export interface ProjectConfig extends Schema.Schema.Type<typeof ProjectConfig> {}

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
})
export interface ProjectPolicy extends Schema.Schema.Type<typeof ProjectPolicy> {}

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

const DEFAULT_POLICY: ProjectPolicy = { trust: "full" }

const PROJECT_INSTRUCTIONS_TEMPLATE = (displayName: string) =>
  `# ${displayName}\n\nProject instructions for alternative-positronic.\n\nThis file is loaded by the agent on every session. Edit it to give the\nagent durable knowledge about this project: architecture, conventions,\nrecurring tasks, and operator preferences.\n`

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
  readonly now?: () => number
}

export const createCapsule = Effect.fn("Projects.createCapsule")(function* (input: {
  projectRoot: string
  options?: CreateOptions
}) {
  const fs = yield* FSUtil.Service
  const projectRoot = input.projectRoot
  const options = input.options ?? {}
  const displayName = options.displayName ?? basename(projectRoot)
  const instructions = options.instructions ?? PROJECT_INSTRUCTIONS_TEMPLATE(displayName)
  const policy = options.policy ?? DEFAULT_POLICY
  const now = options.now?.() ?? Date.now()

  const config: ProjectConfig = {
    schemaVersion: CAPSULE_SCHEMA_VERSION,
    displayName,
    createdAt: now,
  }

  yield* fs.ensureDir(join(projectRoot, ".positronic"))
  yield* fs.writeWithDirs(join(projectRoot, ".positronic", "project.json"), JSON.stringify(config, null, 2) + "\n", 0o600)
  yield* fs.writeWithDirs(join(projectRoot, ".positronic", "PROJECT.md"), instructions, 0o600)
  yield* fs.writeWithDirs(join(projectRoot, ".positronic", "policy.json"), JSON.stringify(policy, null, 2) + "\n", 0o600)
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
