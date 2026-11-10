import { createHash } from "node:crypto"
import { spawn, type ChildProcess } from "node:child_process"
import { constants } from "node:fs"
import { lstat, mkdir, open, readFile, readdir, realpath, rename, rm, writeFile } from "node:fs/promises"
import { dirname, isAbsolute, join, relative, resolve } from "node:path"
import { Schema } from "effect"
import { isDeepStrictEqual } from "node:util"
import { Capsule, Paths } from "@positronic/projects"
import { ManagedServers } from "./managed"
import { ProjectRegistry } from "./project-registry"
import { Diagnostics } from "./diagnostics"
import { RuntimePolicySchema } from "./runtime-policy-schema"
import { RuntimeImageSchema } from "./runtime-image-schema"
import { ImageReference } from "./image-reference"

const Name = Schema.String.check(Schema.isPattern(/^[a-z0-9][a-z0-9_-]{0,62}$/))
const Positive = Schema.Number.check(Schema.isInt(), Schema.isBetween({ minimum: 1, maximum: 3_600_000 }))
export const Recipe = Schema.Struct({
  project: Name,
  id: Name,
  // Generic project builds and scans do not need to belong to an MCP server.
  // Management operations require a separately verified server association.
  serverId: Schema.optional(Name),
  associationHint: Schema.optional(Name),
  projectConfigurationFields: Schema.optional(
    Schema.Array(Schema.Literals(["platform", "dockerfile", "context", "localBases"])),
  ),
  buildAvailable: Schema.optional(Schema.Boolean),
  buildIssue: Schema.optional(
    Schema.Literals([
      "context-unavailable",
      "dockerfile-unavailable",
      "dockerignore-unavailable",
      "dockerfile-outside-context",
    ]),
  ),
  hostRoot: Schema.String,
  agentRoot: Schema.String,
  dockerfile: Schema.String,
  context: Schema.optional(Schema.String),
  localBases: Schema.optional(RuntimeImageSchema.LocalBases),
  platform: Schema.Literals(["linux/amd64", "linux/arm64"]),
  buildArgs: Schema.Record(Schema.String, Schema.String),
  versionFile: Schema.optional(Schema.String),
  network: Schema.Literals(["default", "none"]),
  timeoutMs: Positive,
  maxFiles: Positive,
  maxBytes: Schema.Number.check(Schema.isInt(), Schema.isBetween({ minimum: 1, maximum: 1024 * 1024 * 1024 })),
  // An empty list explicitly means report-only; findings are still recorded.
  rejectSeverities: Schema.Array(Schema.Literals(["LOW", "MEDIUM", "HIGH", "CRITICAL"])),
}).annotate({ parseOptions: { onExcessProperty: "error" } })
/** Safe projection: build argument values and host roots never cross the bridge. */
export const EffectiveRecipe = RuntimeImageSchema.EffectiveRecipe
export function effectiveRecipe(recipe: typeof Recipe.Type) {
  const values = {
    dockerfile: recipe.dockerfile,
    context: recipe.context ?? ".",
    platform: recipe.platform,
    network: recipe.network,
    timeoutMs: recipe.timeoutMs,
    maxFiles: recipe.maxFiles,
    maxBytes: recipe.maxBytes,
    rejectSeverities: recipe.rejectSeverities,
    localBases: recipe.localBases ?? [],
  }
  return { ...values, recipeSha256: digest(JSON.stringify(values)) }
}
const RegisteredProjectDefaults = Schema.Struct({
  dockerfile: Schema.String,
  versionFile: Schema.optional(Schema.String),
  projectRootTranslation: Schema.optional(Schema.Struct({ hostRoot: Schema.String, agentRoot: Schema.String })),
  platform: Schema.Literals(["linux/amd64", "linux/arm64"]),
  buildArgs: Schema.Record(Schema.String, Schema.String),
  network: Schema.Literals(["default", "none"]),
  timeoutMs: Positive,
  maxFiles: Positive,
  maxBytes: Schema.Number.check(Schema.isInt(), Schema.isBetween({ minimum: 1, maximum: 1024 * 1024 * 1024 })),
  rejectSeverities: Schema.Array(Schema.Literals(["LOW", "MEDIUM", "HIGH", "CRITICAL"])),
})
export const Policy = Schema.Struct({
  stateDirectory: Schema.String,
  recipes: Schema.Array(Recipe),
  projectOverrides: Schema.optional(Schema.Record(Name, RuntimePolicySchema.MaintenanceOverride)),
  registeredProjects: Schema.optional(RegisteredProjectDefaults),
}).annotate({ parseOptions: { onExcessProperty: "error" } })
const RecipeInput = Schema.Struct({
  ...Recipe.fields,
  network: Schema.optional(Recipe.fields.network),
  platform: Schema.optional(Recipe.fields.platform),
  timeoutMs: Schema.optional(Recipe.fields.timeoutMs),
  maxFiles: Schema.optional(Recipe.fields.maxFiles),
  maxBytes: Schema.optional(Recipe.fields.maxBytes),
  rejectSeverities: Schema.optional(Recipe.fields.rejectSeverities),
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export const PolicyFile = Schema.Struct({ ...Policy.fields, recipes: Schema.Array(RecipeInput) }).annotate({
  parseOptions: { onExcessProperty: "error" },
})
export type Policy = typeof Policy.Type
export async function loadPolicy(file: string, home: string, projectsPaths?: Paths.PositronicPaths) {
  const info = await lstat(file)
  if (
    !info.isFile() ||
    info.isSymbolicLink() ||
    info.uid !== process.getuid!() ||
    info.mode & 0o077 ||
    (await realpath(file)) !== file
  )
    throw new MaintenanceError("policy-denied")
  const input = Schema.decodeUnknownSync(PolicyFile)(JSON.parse(await readFile(file, "utf8")))
  const policy = Schema.decodeUnknownSync(Policy)({
    ...input,
    recipes: input.recipes.map((recipe) => ({
      ...Object.fromEntries(
        Object.keys(RuntimePolicySchema.MaintenanceFields).flatMap((field) =>
          input.registeredProjects && field in input.registeredProjects
            ? [[field, input.registeredProjects[field as keyof typeof input.registeredProjects]]]
            : [],
        ),
      ),
      ...recipe,
    })),
  })
  if (
    !relative(home, file).startsWith("../") ||
    policy.recipes.some((recipe) => !relative(recipe.hostRoot, file).startsWith("../"))
  )
    throw new MaintenanceError("policy-denied")
  if (!policy.registeredProjects) return policy
  if (!projectsPaths) throw new MaintenanceError("policy-denied")
  const defaults = policy.registeredProjects
  if (isAbsolute(defaults.dockerfile) || defaults.dockerfile.split("/").some((part) => part === ".." || part === "."))
    throw new MaintenanceError("policy-denied")
  const owners = await ProjectRegistry.registered(projectsPaths)
  const translation = defaults.projectRootTranslation
  if (
    translation &&
    (!isAbsolute(translation.hostRoot) ||
      resolve(translation.hostRoot) !== translation.hostRoot ||
      !isAbsolute(translation.agentRoot) ||
      resolve(translation.agentRoot) !== translation.agentRoot ||
      (await realpath(translation.hostRoot).catch(() => undefined)) !== translation.hostRoot ||
      owners.some((owner) => {
        const path = relative(translation.hostRoot, owner.projectRoot)
        return path === ".." || path.startsWith("../") || isAbsolute(path)
      }))
  )
    throw new MaintenanceError("policy-denied")
  const recipes = await Promise.all(
    owners.map(async (owner) => {
      if (relative(owner.projectRoot, file).startsWith("../") === false) throw new MaintenanceError("policy-denied")
      if (policy.recipes.some((recipe) => recipe.hostRoot === owner.projectRoot)) return undefined
      const overrides = policy.projectOverrides?.[owner.project]
      const operations = await readProjectOperations(owner.projectRoot)
      const dockerfile = operations?.image?.dockerfile ?? defaults.dockerfile
      const context = operations?.image?.context ?? "."
      const platform = operations?.image?.platform ?? overrides?.platform ?? defaults.platform
      const safeContext = await isProjectPath(owner.projectRoot, context, "directory")
      const safeDockerfile = await isProjectPath(owner.projectRoot, dockerfile, "file")
      const dockerfileInContext = relative(context, dockerfile)
      const safeIgnore = await isProjectPath(owner.projectRoot, join(context, ".dockerignore"), "file")
      const buildIssue = !safeContext
        ? "context-unavailable"
        : !safeDockerfile
          ? "dockerfile-unavailable"
          : !safeIgnore
            ? "dockerignore-unavailable"
            : dockerfileInContext === ".." || dockerfileInContext.startsWith("../") || isAbsolute(dockerfileInContext)
              ? "dockerfile-outside-context"
              : undefined
      return {
        project: owner.project,
        id: "canonical",
        projectConfigurationFields: Object.keys(operations?.image ?? {}) as (
          | "platform"
          | "dockerfile"
          | "context"
          | "localBases"
        )[],
        buildAvailable: buildIssue === undefined,
        ...(buildIssue ? { buildIssue } : {}),
        hostRoot: owner.projectRoot,
        agentRoot: translation
          ? join(translation.agentRoot, relative(translation.hostRoot, owner.projectRoot))
          : owner.projectRoot,
        dockerfile: dockerfileInContext,
        context,
        ...(operations?.image?.localBases !== undefined || overrides?.localBases !== undefined
          ? { localBases: operations?.image?.localBases ?? overrides?.localBases }
          : {}),
        ...(operations?.managedServerId ? { associationHint: operations.managedServerId } : {}),
        ...(defaults.versionFile ? { versionFile: defaults.versionFile } : {}),
        platform,
        buildArgs: defaults.buildArgs,
        network: overrides?.network ?? defaults.network,
        timeoutMs: overrides?.timeoutMs ?? defaults.timeoutMs,
        maxFiles: overrides?.maxFiles ?? defaults.maxFiles,
        maxBytes: overrides?.maxBytes ?? defaults.maxBytes,
        rejectSeverities: overrides?.rejectSeverities ?? defaults.rejectSeverities,
      } satisfies typeof Recipe.Type
    }),
  )
  const staticProjects = new Set(policy.recipes.map((recipe) => recipe.project))
  return Schema.decodeUnknownSync(Policy)({
    ...policy,
    recipes: [...policy.recipes, ...recipes.filter((recipe) => recipe && !staticProjects.has(recipe.project))],
  })
}

async function readProjectOperations(projectRoot: string) {
  const path = join(projectRoot, ".positronic", "project.json")
  const info = await lstat(path).catch((cause: unknown) => {
    if (cause && typeof cause === "object" && "code" in cause && cause.code === "ENOENT") return undefined
    throw new MaintenanceError("policy-denied")
  })
  if (!info?.isFile() || info.isSymbolicLink() || (await realpath(path)) !== path)
    throw new MaintenanceError("policy-denied")
  const config = Schema.decodeUnknownSync(Capsule.ProjectConfig)(JSON.parse(await readFile(path, "utf8")))
  return config.operations
}

async function isProjectPath(projectRoot: string, path: string, kind: "file" | "directory") {
  if (
    isAbsolute(path) ||
    path.includes("\\") ||
    path.includes("\0") ||
    path.split("/").some((part) => part === ".." || (part === "" && path !== "."))
  )
    return false
  const root = await realpath(projectRoot)
  let current = root
  const segments = path.split("/")
  for (const [index, segment] of segments.entries()) {
    if (segment !== ".") current = join(current, segment)
    const info = await lstat(current).catch((cause: unknown) => {
      if (cause && typeof cause === "object" && "code" in cause && cause.code === "ENOENT") return undefined
      throw new MaintenanceError("policy-denied")
    })
    if (!info) return false
    if (info.isSymbolicLink()) throw new MaintenanceError("policy-denied")
    if (index < segments.length - 1 && !info.isDirectory()) return false
    if (index === segments.length - 1 && (kind === "file" ? !info.isFile() : !info.isDirectory())) return false
  }
  const target = await realpath(current)
  const rel = relative(root, target)
  return !rel.startsWith("..") && !isAbsolute(rel)
}

export async function validatePolicy(policy: Policy, home: string) {
  const canonicalHome = await realpath(home)
  if (
    !isAbsolute(policy.stateDirectory) ||
    policy.stateDirectory === canonicalHome ||
    !relative(canonicalHome, policy.stateDirectory).startsWith("../")
  )
    throw new MaintenanceError("policy-denied")
  if (
    policy.recipes.some(
      (recipe) =>
        !isAbsolute(recipe.hostRoot) ||
        !isAbsolute(recipe.agentRoot) ||
        !relative(recipe.hostRoot, policy.stateDirectory).startsWith("../") ||
        isAbsolute(recipe.dockerfile) ||
        recipe.dockerfile.split("/").includes("..") ||
        (recipe.context &&
          (isAbsolute(recipe.context) ||
            recipe.context.includes("\\") ||
            recipe.context.split("/").some((part) => part === ".."))) ||
        (recipe.versionFile && (isAbsolute(recipe.versionFile) || recipe.versionFile.split("/").includes(".."))),
    )
  )
    throw new MaintenanceError("policy-denied")
  if (new Set(policy.recipes.map((recipe) => `${recipe.project}:${recipe.id}`)).size !== policy.recipes.length)
    throw new MaintenanceError("policy-denied")
}

const pinned = /^sha256:[a-f0-9]{64}$/
export const Submit = Schema.Struct({
  project: Name,
  recipe: Name,
  sessionID: Schema.String.check(Schema.isPattern(/^[A-Za-z0-9_-]{1,128}$/)),
  requestId: Schema.String.check(Schema.isPattern(/^[A-Za-z0-9_-]{1,128}$/)),
  directory: Schema.String,
  imageId: Schema.optional(Schema.String.check(Schema.isPattern(pinned))),
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export const Scan = Schema.Struct({
  project: Name,
  recipe: Name,
  imageId: Schema.String.check(Schema.isPattern(pinned)),
  sessionID: Schema.String.check(Schema.isPattern(/^[A-Za-z0-9_-]{1,128}$/)),
  requestId: Schema.String.check(Schema.isPattern(/^[A-Za-z0-9_-]{1,128}$/)),
  directory: Schema.optional(Schema.String),
}).annotate({ parseOptions: { onExcessProperty: "error" } })
const ID = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/))
const digest = (value: string | Buffer) => createHash("sha256").update(value).digest("hex")
export class MaintenanceError extends Error {
  constructor(
    readonly code:
      | "maintenance-unavailable"
      | "policy-denied"
      | "context-invalid"
      | "capacity"
      | "job-not-found"
      | "request-conflict"
      | "image-in-use"
      | "engine-unavailable"
      | "base-unavailable"
      | "base-gate-insufficient"
      | "local-base-invalid"
      | "image-reference-unsupported"
      | "image-identity-unverified"
      | "image-name-conflict",
  ) {
    super(`MCP maintenance: ${code}`)
  }
}
interface Job {
  id: string
  input: typeof Submit.Type
  operation?: "build" | "scan"
  projectKey?: string
  state: "queued" | "running" | "succeeded" | "failed" | "cancelled" | "interrupted"
  phase: string
  createdAt: string
  recipeSha256: string
  finishedAt?: string
  code?: string
  exitCode?: number
  diagnostic?: typeof Diagnostics.Detail.Type
  effectiveRecipe?: typeof EffectiveRecipe.Type
  commit?: string
  dirty?: boolean
  contextSha256?: string
  imageId?: string
  imageName?: string
  configDigest?: string
  manifestDigest?: string
  manifestMediaType?: typeof RuntimeImageSchema.ManifestMediaType.Type
  localReference?: string
  imageResolution?: typeof RuntimeImageSchema.IdentityFields.imageResolution.Type
  localBases?: readonly (typeof RuntimeImageSchema.LocalBase.Type)[]
  removal?: typeof RuntimeImageSchema.Removal.Type
  scanSha256?: string
  sbomSha256?: string
  engineSha256?: string
  scannerSha256?: string
  scannerVersion?: string
  vulnerabilityDbVersion?: number
  vulnerabilityDbUpdatedAt?: string
  vulnerabilityDbNextUpdate?: string
  vulnerabilityDbDownloadedAt?: string
  gate?: readonly ("LOW" | "MEDIUM" | "HIGH" | "CRITICAL")[]
  findings?: number
  events: { phase: string; at: string; exitCode?: number; diagnostic?: typeof Diagnostics.Detail.Type }[]
}
const Phase = Schema.Literals([
  "admitted",
  "snapshot",
  "engine",
  "build",
  "identity",
  "bases",
  "scanner-version",
  "scan",
  "sbom",
  "complete",
])
const Receipt = Schema.Struct({
  id: ID,
  input: Submit,
  operation: Schema.optional(Schema.Literals(["build", "scan"])),
  projectKey: Schema.optional(Schema.String),
  state: Schema.Literals(["queued", "running", "succeeded", "failed", "cancelled", "interrupted"]),
  phase: Phase,
  createdAt: Schema.String,
  recipeSha256: ID,
  finishedAt: Schema.optional(Schema.String),
  code: Schema.optional(
    Schema.Literals([
      "maintenance-unavailable",
      "policy-denied",
      "context-invalid",
      "capacity",
      "job-not-found",
      "request-conflict",
      "image-in-use",
      "engine-unavailable",
      "base-unavailable",
      "base-gate-insufficient",
      "local-base-invalid",
      "image-reference-unsupported",
      "image-identity-unverified",
      "image-name-conflict",
      "executor-restarted-result-uncertain",
      "cancelled",
      "tool-unavailable",
      "phase-failed",
    ]),
  ),
  exitCode: Schema.optional(Schema.Number),
  diagnostic: Schema.optional(Diagnostics.Detail),
  effectiveRecipe: Schema.optional(EffectiveRecipe),
  commit: Schema.optional(Schema.String.check(Schema.isPattern(/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/))),
  dirty: Schema.optional(Schema.Boolean),
  contextSha256: Schema.optional(ID),
  imageId: Schema.optional(Schema.String.check(Schema.isPattern(pinned))),
  ...RuntimeImageSchema.IdentityFields,
  localBases: Schema.optional(Schema.Array(RuntimeImageSchema.LocalBase)),
  removal: Schema.optional(RuntimeImageSchema.Removal),
  scanSha256: Schema.optional(ID),
  sbomSha256: Schema.optional(ID),
  engineSha256: Schema.optional(ID),
  scannerSha256: Schema.optional(ID),
  scannerVersion: Schema.optional(Schema.String),
  vulnerabilityDbVersion: Schema.optional(Schema.Number),
  vulnerabilityDbUpdatedAt: Schema.optional(Schema.String),
  vulnerabilityDbNextUpdate: Schema.optional(Schema.String),
  vulnerabilityDbDownloadedAt: Schema.optional(Schema.String),
  gate: Schema.optional(Recipe.fields.rejectSeverities),
  findings: Schema.optional(Schema.Number),
  events: Schema.Array(
    Schema.Struct({
      phase: Phase,
      at: Schema.String,
      exitCode: Schema.optional(Schema.Number),
      diagnostic: Schema.optional(Diagnostics.Detail),
    }),
  ).check(Schema.isMaxLength(32)),
}).annotate({ parseOptions: { onExcessProperty: "error" } })

/** Host-only receipts and recipes. Requests never carry executables or argv. */
export class Maintenance {
  private jobs = new Map<string, Job>()
  private active?: { id: string; child?: ChildProcess; cancelled: boolean }
  private serial = Promise.resolve()
  private mutations = Promise.resolve()
  private writes = new Map<string, Promise<void>>()
  private closed = false
  private constructor(
    private policy: Policy,
    private managed: ManagedServers,
    private home: string,
    private refresh?: () => Promise<Policy>,
  ) {}

  static async open(policy: Policy, managed: ManagedServers, home: string, refresh?: () => Promise<Policy>) {
    const normalized = Schema.decodeUnknownSync(Policy)(policy)
    await validatePolicy(normalized, home)
    await mkdir(policy.stateDirectory, { recursive: true, mode: 0o700 })
    const info = await lstat(policy.stateDirectory)
    if (
      !info.isDirectory() ||
      info.isSymbolicLink() ||
      (await realpath(policy.stateDirectory)) !== policy.stateDirectory ||
      info.uid !== process.getuid!() ||
      info.mode & 0o077
    )
      throw new MaintenanceError("policy-denied")
    const service = new Maintenance(normalized, managed, home, refresh)
    for (const entry of await readdir(policy.stateDirectory, { withFileTypes: true })) {
      if (!entry.isDirectory() || !/^[a-f0-9]{64}$/.test(entry.name)) continue
      const file = join(policy.stateDirectory, entry.name, "receipt.json")
      const decoded = Schema.decodeUnknownSync(Receipt)(JSON.parse(await readFile(file, "utf8")))
      const job: Job = { ...decoded, events: [...decoded.events] }
      if (
        job.id !== entry.name ||
        job.id !==
          digest(JSON.stringify([job.input.project, job.input.recipe, job.input.sessionID, job.input.requestId]))
      )
        throw new MaintenanceError("policy-denied")
      if (job.state === "queued" || job.state === "running") {
        job.state = "interrupted"
        job.code = "executor-restarted-result-uncertain"
        if (job.imageName)
          await service.reconcileOutput(job).catch(() => {
            job.imageResolution = "unverified"
          })
        await service.persist(job)
      }
      if (
        job.imageName &&
        (!job.projectKey || job.imageName !== `docker.io/positronic-build/${digest(job.projectKey)}:${job.id}`)
      )
        throw new MaintenanceError("policy-denied")
      service.jobs.set(job.id, job)
    }
    return service
  }

  async capabilities() {
    await this.current()
    return {
      version: 1,
      operations: ["submit", "scan", "status", "cancel", "authorize", "remove"],
      imageReferences: {
        version: 1,
        builder: "default",
        driver: "docker",
        store: "containerd",
        localBases: "same-project-literal-dockerfile",
        removal: "durable-selective",
      },
      recipes: this.policy.recipes.map((item) => ({
        project: item.project,
        recipe: item.id,
        ...(item.serverId ? { serverId: item.serverId } : {}),
        association: item.serverId
          ? { state: "verified" as const, serverId: item.serverId }
          : item.associationHint
            ? { state: "unverified" as const, serverId: item.associationHint }
            : { state: "not-configured" as const },
        agentRoot: item.agentRoot,
        buildAvailable: item.buildAvailable !== false,
        ...(item.buildIssue ? { buildIssue: item.buildIssue } : {}),
        scanGate: item.rejectSeverities.length ? item.rejectSeverities : "report-only",
        effectiveRecipe: effectiveRecipe(item),
      })),
    }
  }

  private async current() {
    if (this.closed) return this.policy
    const policy = this.refresh ? Schema.decodeUnknownSync(Policy)(await this.refresh()) : this.policy
    if (this.refresh) {
      await validatePolicy(policy, this.home)
      if (policy.stateDirectory !== this.policy.stateDirectory) throw new MaintenanceError("policy-denied")
    }
    const hasAssociationHints = policy.recipes.some((recipe) => recipe.associationHint)
    const servers = hasAssociationHints ? (await this.managed.registry()).servers : []
    this.policy = {
      ...policy,
      recipes: policy.recipes.map((recipe) => {
        if (!recipe.associationHint) return recipe
        const server = servers.find(
          (entry) =>
            entry.id === recipe.associationHint &&
            entry.source.type === "local-image" &&
            entry.scope === "local" &&
            entry.allowedProjects.some(
              (project) =>
                project.projectKey === Paths.projectKeyForPath(recipe.hostRoot) &&
                project.projectRoot === recipe.hostRoot,
            ),
        )
        return server ? { ...recipe, serverId: server.id } : { ...recipe, serverId: undefined }
      }),
    }
    return this.policy
  }

  private exclusive<A>(work: () => Promise<A>) {
    const next = this.mutations.then(work)
    this.mutations = next.then(
      () => undefined,
      () => undefined,
    )
    return next
  }

  private persist(job: Job) {
    const data = JSON.stringify(job)
    const next = (this.writes.get(job.id) ?? Promise.resolve()).then(async () => {
      const directory = join(this.policy.stateDirectory, job.id)
      await mkdir(directory, { mode: 0o700, recursive: true })
      const file = await open(join(directory, "receipt.tmp"), "w", 0o600)
      await file.writeFile(data)
      await file.sync()
      await file.close()
      await rename(join(directory, "receipt.tmp"), join(directory, "receipt.json"))
      const parent = await open(directory, "r")
      await parent.sync()
      await parent.close()
    })
    this.writes.set(job.id, next)
    return next
  }

  private grant(job: Job) {
    const recipe = this.policy.recipes.find(
      (item) =>
        item.project === job.input.project && item.id === job.input.recipe && item.agentRoot === job.input.directory,
    )
    if (!recipe || digest(JSON.stringify(recipe)) !== job.recipeSha256) throw new MaintenanceError("policy-denied")
    return recipe
  }

  private async scanAllowed(project: string, imageId: string, recipe: typeof Recipe.Type) {
    const key = Paths.projectKeyForPath(recipe.hostRoot)
    const registry = await this.managed.registry()
    const associated = registry.servers.some(
      (server) =>
        server.source.type === "local-image" &&
        server.source.imageId === imageId &&
        ((recipe.serverId !== undefined && server.id === recipe.serverId && server.scope === "global") ||
          server.allowedProjects.some((item) => item.projectKey === key && item.projectRoot === recipe.hostRoot)),
    )
    return (
      associated ||
      [...this.jobs.values()].some(
        (job) =>
          job.operation !== "scan" &&
          ["succeeded", "failed"].includes(job.state) &&
          job.contextSha256 !== undefined &&
          job.input.project === project &&
          (job.projectKey === key || (!job.projectKey && job.recipeSha256 === digest(JSON.stringify(recipe)))) &&
          job.imageId === imageId,
      )
    )
  }

  private view(job: Job) {
    const { recipeSha256, ...safe } = job
    return {
      ...safe,
      operation: job.operation ?? "build",
      imageResolution: job.imageResolution ?? (job.operation === "scan" ? "not-applicable" : "legacy"),
      input: { project: job.input.project, recipe: job.input.recipe, sessionID: job.input.sessionID },
      events: job.events.slice(-64),
    }
  }

  private get(id: string) {
    Schema.decodeUnknownSync(ID)(id)
    const job = this.jobs.get(id)
    if (!job) throw new MaintenanceError("job-not-found")
    return job
  }

  submit(raw: unknown) {
    return this.exclusive(() => this.admit(raw))
  }

  private async admit(raw: unknown) {
    const input = Schema.decodeUnknownSync(Submit)(raw)
    if (input.imageId) throw new MaintenanceError("policy-denied")
    const id = digest(JSON.stringify([input.project, input.recipe, input.sessionID, input.requestId]))
    const current = this.jobs.get(id)
    if (current) {
      if (!isDeepStrictEqual(current.input, input)) throw new MaintenanceError("request-conflict")
      return this.view(current)
    }
    await this.current()
    if (
      this.closed ||
      this.active ||
      [...this.jobs.values()].some((job) => job.state === "queued") ||
      this.jobs.size >= 128
    )
      throw new MaintenanceError("capacity")
    const recipe = this.policy.recipes.find(
      (item) => item.project === input.project && item.id === input.recipe && item.agentRoot === input.directory,
    )
    if (!recipe || recipe.buildAvailable === false) throw new MaintenanceError("policy-denied")
    const job: Job = {
      id,
      input,
      operation: "build",
      imageName: `docker.io/positronic-build/${digest(Paths.projectKeyForPath(recipe.hostRoot))}:${id}`,
      imageResolution: "pending",
      localBases: this.resolveBases(recipe),
      projectKey: Paths.projectKeyForPath(recipe.hostRoot),
      recipeSha256: digest(JSON.stringify(recipe)),
      effectiveRecipe: effectiveRecipe(recipe),
      state: "queued",
      phase: "admitted",
      createdAt: new Date().toISOString(),
      events: [],
    }
    this.grant(job)
    // Claim in memory before yielding, then durably admit before starting work.
    this.jobs.set(id, job)
    await this.persist(job)
    this.serial = this.serial
      .then(() => this.execute(job))
      .catch(async (cause) => {
        const state = this.active?.cancelled ? "cancelled" : "failed"
        job.code =
          cause instanceof MaintenanceError || cause instanceof ImageReference.IdentityError
            ? cause.code
            : job.exitCode === 127
              ? "tool-unavailable"
              : job.phase === "engine"
                ? "engine-unavailable"
                : "phase-failed"
        if (job.imageName && ["build", "identity"].includes(job.phase))
          await this.reconcileOutput(job).catch(() => {
            job.imageResolution = "unverified"
          })
        const finishedAt = new Date().toISOString()
        await this.persist({ ...job, state, finishedAt })
        job.state = state
        job.finishedAt = finishedAt
        this.active = undefined
      })
    return this.view(job)
  }

  scanExisting(raw: unknown) {
    return this.exclusive(() => this.admitScan(raw))
  }

  private async admitScan(raw: unknown) {
    const input = Schema.decodeUnknownSync(Scan)(raw)
    const id = digest(JSON.stringify([input.project, input.recipe, input.sessionID, input.requestId]))
    const current = this.jobs.get(id)
    if (current) {
      const retry = { ...input, directory: input.directory ?? current.input.directory }
      if (current.operation !== "scan" || !isDeepStrictEqual(current.input, retry))
        throw new MaintenanceError("request-conflict")
      return this.view(current)
    }
    await this.current()
    const recipe = this.policy.recipes.find((item) => item.project === input.project && item.id === input.recipe)
    if (!recipe || (input.directory && input.directory !== recipe.agentRoot))
      throw new MaintenanceError("policy-denied")
    if (!(await this.scanAllowed(input.project, input.imageId, recipe))) throw new MaintenanceError("policy-denied")
    const jobInput = { ...input, directory: recipe.agentRoot }
    if (
      this.closed ||
      this.active ||
      [...this.jobs.values()].some((job) => job.state === "queued") ||
      this.jobs.size >= 128
    )
      throw new MaintenanceError("capacity")
    const job: Job = {
      id,
      input: jobInput,
      operation: "scan",
      projectKey: Paths.projectKeyForPath(recipe.hostRoot),
      recipeSha256: digest(JSON.stringify(recipe)),
      effectiveRecipe: effectiveRecipe(recipe),
      state: "queued",
      phase: "admitted",
      createdAt: new Date().toISOString(),
      imageId: input.imageId,
      events: [],
    }
    this.grant(job)
    this.jobs.set(id, job)
    await this.persist(job)
    this.serial = this.serial
      .then(() => this.execute(job))
      .catch(async (cause) => {
        const state = this.active?.cancelled ? "cancelled" : "failed"
        job.code =
          cause instanceof MaintenanceError || cause instanceof ImageReference.IdentityError
            ? cause.code
            : job.phase === "engine"
              ? "engine-unavailable"
              : "phase-failed"
        const finishedAt = new Date().toISOString()
        await this.persist({ ...job, state, finishedAt })
        job.state = state
        job.finishedAt = finishedAt
        this.active = undefined
      })
    return this.view(job)
  }

  status(id: string) {
    return this.view(this.get(id))
  }

  async cancel(id: string) {
    const job = this.get(id)
    if (["queued", "running"].includes(job.state)) {
      if (this.active?.id === id) {
        this.active.cancelled = true
        if (this.active.child?.pid) process.kill(-this.active.child.pid, "SIGKILL")
      }
      job.state = "cancelled"
      job.code = "cancelled"
      await this.persist(job)
    }
    return this.view(job)
  }

  private async command(job: Job, args: string[], cwd: string, artifact?: string, acceptedExitCodes = [0]) {
    await this.current()
    const recipe = this.grant(job)
    if (job.operation === "scan" && (!job.imageId || !(await this.scanAllowed(job.input.project, job.imageId, recipe))))
      throw new MaintenanceError("policy-denied")
    if (this.closed || this.active?.cancelled) throw new Error("cancelled")
    const child = spawn(args[0], args.slice(1), {
      cwd,
      env: {
        PATH: process.env.PATH,
        HOME: this.policy.stateDirectory,
        DOCKER_HOST: process.env.DOCKER_HOST,
        DOCKER_CONTEXT: process.env.DOCKER_CONTEXT,
      },
      stdio: ["ignore", "pipe", "pipe"],
      detached: true,
    })
    this.active!.child = child
    let timedOut = false
    let spawnFailed = false
    const timer = setTimeout(() => {
      timedOut = true
      if (child.pid) process.kill(-child.pid, "SIGKILL")
    }, recipe.timeoutMs)
    const chunks: Buffer[] = []
    let size = 0
    child.stdout!.on("data", (chunk: Buffer) => {
      size += chunk.length
      if (size > 64 * 1024 * 1024) {
        if (child.pid) process.kill(-child.pid, "SIGKILL")
        return
      }
      if (artifact) chunks.push(chunk)
    })
    const diagnostic = Diagnostics.capture()
    child.stderr!.on("data", (chunk: Buffer) => diagnostic.write(chunk))
    const code = await new Promise<number>((resolve) => {
      child.once("error", () => {
        spawnFailed = true
        resolve(127)
      })
      child.once("close", (code) => resolve(code ?? 137))
    }).finally(() => clearTimeout(timer))
    if (artifact) await writeFile(artifact, Buffer.concat(chunks), { mode: 0o600 })
    job.exitCode = code
    const detail = diagnostic.finish(
      job.phase,
      code,
      this.active?.cancelled
        ? "cancelled"
        : timedOut
          ? "timeout"
          : size > 64 * 1024 * 1024
            ? "output-limit"
            : spawnFailed
              ? "tool-unavailable"
              : undefined,
    )
    if (!acceptedExitCodes.includes(code) || timedOut || size > 64 * 1024 * 1024 || this.active?.cancelled)
      job.diagnostic = detail
    job.events.push({
      phase: job.phase,
      at: new Date().toISOString(),
      exitCode: code,
      ...(job.diagnostic === detail ? { diagnostic: detail } : {}),
    })
    await this.persist(job)
    if (!acceptedExitCodes.includes(code) || timedOut || size > 64 * 1024 * 1024 || this.active?.cancelled)
      throw new Error("phase-failed")
  }

  private async git(root: string, args: string[]) {
    const child = Bun.spawn(
      ["git", "-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null", "-C", root, ...args],
      {
        stdout: "pipe",
        stderr: "ignore",
        timeout: 10_000,
        env: {
          PATH: process.env.PATH,
          HOME: this.policy.stateDirectory,
          GIT_CONFIG_NOSYSTEM: "1",
          GIT_CONFIG_GLOBAL: "/dev/null",
          GIT_OPTIONAL_LOCKS: "0",
          GIT_NO_REPLACE_OBJECTS: "1",
        },
      },
    )
    const [output, code] = await Promise.all([new Response(child.stdout).text(), child.exited])
    if (code !== 0 || output.length > 16 * 1024 * 1024) throw new MaintenanceError("context-invalid")
    return output
  }

  private async execute(job: Job) {
    if (this.closed || job.state === "cancelled") return
    this.active = { id: job.id, cancelled: false }
    await this.current()
    const recipe = this.grant(job)
    job.state = "running"
    job.phase = job.operation === "scan" ? "scanner-version" : "snapshot"
    await this.persist(job)
    const directory = join(this.policy.stateDirectory, job.id)
    if (job.operation === "scan") {
      if (!job.imageId) throw new MaintenanceError("policy-denied")
      if (!(await this.scanAllowed(job.input.project, job.imageId, recipe))) throw new MaintenanceError("policy-denied")
      await this.scan(job, directory, recipe)
      await this.complete(job)
      return
    }
    if (!isAbsolute(recipe.hostRoot) || (await realpath(recipe.hostRoot)) !== recipe.hostRoot)
      throw new MaintenanceError("context-invalid")
    const context = join(directory, "context")
    const contextPath = recipe.context ?? "."
    await mkdir(context, { mode: 0o700 })
    job.commit = (await this.git(recipe.hostRoot, ["rev-parse", "HEAD"])).trim()
    // Never use git status/diff here: a worktree can configure external clean
    // filters or fsmonitor hooks. Read Git objects and hash captured bytes only.
    const format = (await this.git(recipe.hostRoot, ["rev-parse", "--show-object-format"])).trim()
    if (!["sha1", "sha256"].includes(format)) throw new MaintenanceError("context-invalid")
    const scopedName = (name: string) =>
      contextPath === "." ? name : name.startsWith(`${contextPath}/`) ? name.slice(contextPath.length + 1) : undefined
    const excluded = (relativeName: string) =>
      relativeName
        .split("/")
        .some((part) =>
          /^(?:\.env(?:\..*)?|\.positronic|\.aws|\.ssh|secrets|credentials|node_modules|\.venv|AGENTS\.md)$/i.test(
            part,
          ),
        ) || /\.(pem|key|p12|pfx)$/i.test(relativeName)
    const tree = new Map(
      (await this.git(recipe.hostRoot, ["ls-tree", "-r", "-z", "HEAD"]))
        .split("\0")
        .filter(Boolean)
        .flatMap((entry) => {
          const tab = entry.indexOf("\t")
          const [mode, type, id] = entry.slice(0, tab).split(" ")
          if (tab < 0 || type !== "blob") throw new MaintenanceError("context-invalid")
          const name = scopedName(entry.slice(tab + 1))
          return name ? [[name, { mode, id }] as const] : []
        }),
    )
    const changed = new Set<string>()
    const names = [
      ...new Set(
        (await this.git(recipe.hostRoot, ["ls-files", "--cached", "--others", "--exclude-standard", "-z"]))
          .split("\0")
          .filter(Boolean),
      ),
    ]
      .flatMap((source) => {
        const path = scopedName(source)
        return path ? [{ source, path }] : []
      })
      .sort((left, right) => left.path.localeCompare(right.path))
    if (names.length > recipe.maxFiles) throw new MaintenanceError("context-invalid")
    const manifest: { path: string; sha256: string; size: number }[] = []
    let bytes = 0
    for (const name of names) {
      const sourceName = name.source
      const relativeName = name.path
      if (
        isAbsolute(relativeName) ||
        relativeName.split("/").some((part) => part === ".." || part === "." || part === ".git")
      )
        throw new MaintenanceError("context-invalid")
      // Fail closed on private inputs, irrespective of Dockerfile COPY patterns.
      if (excluded(relativeName)) continue
      const source = join(recipe.hostRoot, sourceName)
      const actual = await realpath(source).catch(() => undefined)
      if (!actual) continue // tracked deletions are part of the captured dirty state
      if (actual !== source || relative(recipe.hostRoot, actual).startsWith("../"))
        throw new MaintenanceError("context-invalid")
      const file = await open(source, constants.O_RDONLY | constants.O_NOFOLLOW)
      if ((await realpath(`/proc/self/fd/${file.fd}`)) !== source) {
        await file.close()
        throw new MaintenanceError("context-invalid")
      }
      const info = await file.stat()
      if (!info.isFile() || bytes + info.size > recipe.maxBytes) {
        await file.close()
        throw new MaintenanceError("context-invalid")
      }
      const chunks: Buffer[] = []
      for await (const chunk of file.createReadStream({ autoClose: false, end: info.size }))
        chunks.push(Buffer.from(chunk))
      const data = Buffer.concat(chunks)
      const after = await file.stat()
      await file.close()
      bytes += data.length
      if (
        bytes > recipe.maxBytes ||
        info.size !== after.size ||
        info.mtimeMs !== after.mtimeMs ||
        data.length !== info.size
      )
        throw new MaintenanceError("context-invalid")
      await mkdir(dirname(join(context, relativeName)), { mode: 0o700, recursive: true })
      await writeFile(join(context, relativeName), data, { mode: info.mode & 0o111 ? 0o700 : 0o600 })
      manifest.push({ path: relativeName, sha256: digest(data), size: data.length })
      const original = tree.get(relativeName)
      const blob = createHash(format).update(`blob ${data.length}\0`).update(data).digest("hex")
      if (!original || original.id !== blob || original.mode !== (info.mode & 0o111 ? "100755" : "100644"))
        changed.add(relativeName)
    }
    if (
      !manifest.some((entry) => entry.path === recipe.dockerfile) ||
      !manifest.some((entry) => entry.path === ".dockerignore")
    )
      throw new MaintenanceError("context-invalid")
    const capturedPaths = new Set(manifest.map((entry) => entry.path))
    const trackedContextPaths = [...tree.keys()].filter((name) => !excluded(name))
    job.dirty =
      changed.size > 0 ||
      trackedContextPaths.length !== capturedPaths.size ||
      trackedContextPaths.some((name) => !capturedPaths.has(name))
    job.contextSha256 = digest(JSON.stringify(manifest))
    await writeFile(join(directory, "manifest.json"), JSON.stringify(manifest), { mode: 0o600 })
    const versionPath = recipe.versionFile ? relative(contextPath, recipe.versionFile) : undefined
    if (versionPath && (isAbsolute(versionPath) || versionPath === ".." || versionPath.startsWith("../")))
      throw new MaintenanceError("context-invalid")
    const version = versionPath
      ? (await readFile(join(context, versionPath), "utf8")).match(/^version\s*=\s*"([A-Za-z0-9.+_-]+)"/m)?.[1]
      : "0.0.0"
    if (!version) throw new MaintenanceError("context-invalid")
    const epoch = (await this.git(recipe.hostRoot, ["show", "-s", "--format=%ct", job.commit])).trim()
    const values: Readonly<Record<string, string>> = { commit: job.commit, version, epoch }
    const buildArgs = Object.entries(recipe.buildArgs).flatMap(([key, value]) => {
      if (!/^[A-Z][A-Z0-9_]*$/.test(key)) throw new MaintenanceError("policy-denied")
      return ["--build-arg", `${key}=${value.replace(/\{(commit|version|epoch)\}/g, (_, key: string) => values[key])}`]
    })
    await writeFile(
      join(directory, "build-inputs.json"),
      JSON.stringify({ recipe, version, epoch, commit: job.commit, contextSha256: job.contextSha256 }),
      { mode: 0o600 },
    )
    job.phase = "engine"
    await this.persist(job)
    await this.command(
      job,
      ["docker", "info", "--format", "{{.ID}}/{{.ServerVersion}}"],
      directory,
      join(directory, "engine.txt"),
    )
    job.engineSha256 = digest(await readFile(join(directory, "engine.txt")))
    await ImageReference.assertBuilder(this.policy.stateDirectory)
    if (!job.imageName || (await ImageReference.inspect(job.imageName, this.policy.stateDirectory)))
      throw new MaintenanceError("image-name-conflict")
    job.phase = "bases"
    await this.persist(job)
    await this.preflightBases(job, recipe, await readFile(join(context, recipe.dockerfile), "utf8"))
    job.phase = "build"
    await this.persist(job)
    await this.command(
      job,
      [
        "docker",
        "buildx",
        "build",
        "--builder",
        "default",
        "--tag",
        job.imageName,
        "--metadata-file",
        join(directory, "metadata.json"),
        "--platform",
        recipe.platform,
        "--network",
        recipe.network,
        "--provenance=false",
        "--output",
        "type=docker,rewrite-timestamp=true",
        "--iidfile",
        join(directory, "image.id"),
        "--file",
        recipe.dockerfile,
        ...buildArgs,
        ".",
      ],
      context,
    )
    job.imageId = (await readFile(join(directory, "image.id"), "utf8")).trim()
    if (!pinned.test(job.imageId)) throw new MaintenanceError("engine-unavailable")
    job.phase = "identity"
    await this.persist(job)
    await this.reconcileOutput(job, recipe.platform)
    if (job.imageResolution !== "verified") throw new MaintenanceError("image-identity-unverified")
    await this.scan(job, directory, recipe)
    // Receipts survive; source bytes can be sensitive and need not be retained.
    await rm(context, { recursive: true })
    await this.complete(job)
  }

  private async complete(job: Job) {
    if (this.active?.cancelled || this.closed) throw new Error("cancelled")
    const result = { state: "succeeded" as const, phase: "complete", finishedAt: new Date().toISOString() }
    await this.persist({ ...job, ...result })
    if (this.active?.cancelled || this.closed) throw new Error("cancelled")
    Object.assign(job, result)
    this.active = undefined
  }

  private resolveBases(recipe: typeof Recipe.Type) {
    if (new Set(recipe.localBases).size !== (recipe.localBases?.length ?? 0))
      throw new MaintenanceError("local-base-invalid")
    return (recipe.localBases ?? []).map((id) => {
      const producer = this.get(id)
      if (producer.input.project !== recipe.project || producer.projectKey !== Paths.projectKeyForPath(recipe.hostRoot))
        throw new MaintenanceError("policy-denied")
      if (
        producer.operation === "scan" ||
        producer.state !== "succeeded" ||
        producer.imageResolution !== "verified" ||
        !producer.imageId ||
        !producer.imageName ||
        !producer.configDigest ||
        !producer.manifestDigest ||
        !producer.manifestMediaType ||
        !producer.localReference ||
        !producer.scanSha256 ||
        !producer.sbomSha256 ||
        !producer.gate ||
        !producer.effectiveRecipe
      )
        throw new MaintenanceError("local-base-invalid")
      // A producer scan must have enforced every severity required by the consumer.
      // Report-only remains report-only even when its findings count happens to be zero.
      if (recipe.rejectSeverities.some((severity) => !producer.gate!.includes(severity)))
        throw new MaintenanceError("base-gate-insufficient")
      if (producer.effectiveRecipe.platform !== recipe.platform) throw new MaintenanceError("local-base-invalid")
      return {
        jobId: producer.id,
        imageId: producer.imageId,
        imageName: producer.imageName,
        configDigest: producer.configDigest,
        manifestDigest: producer.manifestDigest,
        manifestMediaType: producer.manifestMediaType,
        localReference: producer.localReference,
        platform: producer.effectiveRecipe.platform,
        scanSha256: producer.scanSha256,
        sbomSha256: producer.sbomSha256,
        gate: producer.gate,
      }
    })
  }

  private async preflightBases(job: Job, recipe: typeof Recipe.Type, dockerfile: string) {
    if (!job.localBases?.length) {
      // Reserved executor names require explicit dependencies; never silently pull them.
      if (/positronic-build\//i.test(dockerfile)) throw new MaintenanceError("local-base-invalid")
      return
    }
    if ("BUILDKIT_SYNTAX" in recipe.buildArgs) throw new MaintenanceError("local-base-invalid")
    ImageReference.validateDockerfile(dockerfile, job.localBases)
    for (const base of job.localBases) {
      const producer = this.get(base.jobId)
      if (
        producer.state !== "succeeded" ||
        producer.projectKey !== job.projectKey ||
        producer.input.project !== job.input.project ||
        producer.imageId !== base.imageId ||
        producer.manifestDigest !== base.manifestDigest ||
        producer.scanSha256 !== base.scanSha256 ||
        producer.sbomSha256 !== base.sbomSha256 ||
        recipe.rejectSeverities.some((severity) => !base.gate.includes(severity))
      )
        throw new MaintenanceError("policy-denied")
      const named = await ImageReference.inspect(base.imageName, this.policy.stateDirectory)
      const pinned = await ImageReference.inspect(base.localReference, this.policy.stateDirectory)
      if (named?.hasOnBuild || pinned?.hasOnBuild) throw new MaintenanceError("local-base-invalid")
      if (
        !named ||
        !pinned ||
        [named, pinned].some(
          (image) =>
            image.imageId !== base.imageId ||
            image.configDigest !== base.configDigest ||
            image.manifestDigest !== base.manifestDigest ||
            image.manifestMediaType !== base.manifestMediaType ||
            image.platform !== recipe.platform,
        )
      ) {
        job.diagnostic = { reason: "base-unavailable", stage: "bases", expectedReference: base.localReference }
        await this.persist(job)
        throw new MaintenanceError("base-unavailable")
      }
    }
  }

  private async reconcileOutput(job: Job, platform?: typeof Recipe.Type.platform) {
    if (!job.imageName) return
    job.imageResolution = "unverified"
    delete job.localReference
    const directory = join(this.policy.stateDirectory, job.id)
    const iid = (await readFile(join(directory, "image.id"), "utf8").catch(() => "")).trim()
    if (!pinned.test(iid) || (job.imageId && job.imageId !== iid)) {
      await this.persist(job)
      return
    }
    job.imageId = iid
    const named = await ImageReference.inspect(job.imageName, this.policy.stateDirectory)
    if (
      !named ||
      named.imageId !== iid ||
      (job.manifestDigest && job.manifestDigest !== named.manifestDigest) ||
      (job.configDigest && job.configDigest !== named.configDigest)
    ) {
      await this.persist(job)
      return
    }
    job.configDigest = named.configDigest
    job.manifestDigest = named.manifestDigest
    job.manifestMediaType = named.manifestMediaType
    await this.persist(job)
    const metadataFile = join(directory, "metadata.json")
    const info = await lstat(metadataFile).catch(() => undefined)
    if (!info || !info.isFile() || info.isSymbolicLink() || info.size > 64 * 1024)
      throw new ImageReference.IdentityError("image-identity-unverified")
    const metadata = ImageReference.metadata(await readFile(metadataFile, "utf8"))
    const descriptor = metadata["containerimage.descriptor"]
    const expectedPlatform = platform ?? job.effectiveRecipe?.platform
    if (
      ![named.manifestDigest, named.configDigest].includes(iid) ||
      !expectedPlatform ||
      named.platform !== expectedPlatform ||
      metadata["containerimage.digest"] !== named.manifestDigest ||
      descriptor.mediaType !== named.manifestMediaType ||
      (metadata["containerimage.config.digest"] && metadata["containerimage.config.digest"] !== named.configDigest) ||
      (descriptor.platform && `${descriptor.platform.os}/${descriptor.platform.architecture}` !== expectedPlatform)
    )
      throw new ImageReference.IdentityError("image-identity-unverified")
    const reference = `${job.imageName}@${named.manifestDigest}`
    const resolved = await ImageReference.inspect(reference, this.policy.stateDirectory)
    if (!resolved || !isDeepStrictEqual(named, resolved))
      throw new ImageReference.IdentityError("image-identity-unverified")
    job.localReference = reference
    job.imageResolution = "verified"
    await this.persist(job)
  }

  private async scan(job: Job, directory: string, recipe: typeof Recipe.Type) {
    if (!job.imageId) throw new MaintenanceError("policy-denied")
    const imageId = job.imageId
    job.gate = recipe.rejectSeverities
    job.phase = "scanner-version"
    await this.persist(job)
    await this.command(job, ["trivy", "--version"], directory, join(directory, "scanner.txt"))
    const scannerOutput = (await readFile(join(directory, "scanner.txt"))).toString()
    job.scannerSha256 = digest(scannerOutput)
    job.scannerVersion = scannerOutput.match(/^Version:\s*(\S+)/m)?.[1]
    const vulnerabilityDbVersion = scannerOutput.match(/Vulnerability DB:\s*\n\s*Version:\s*(\d+)/m)?.[1]
    if (vulnerabilityDbVersion) job.vulnerabilityDbVersion = Number(vulnerabilityDbVersion)
    job.vulnerabilityDbUpdatedAt = scannerOutput.match(/^\s*UpdatedAt:\s*(.+)$/m)?.[1]?.trim()
    job.vulnerabilityDbNextUpdate = scannerOutput.match(/^\s*NextUpdate:\s*(.+)$/m)?.[1]?.trim()
    job.vulnerabilityDbDownloadedAt = scannerOutput.match(/^\s*DownloadedAt:\s*(.+)$/m)?.[1]?.trim()
    await this.persist(job)
    job.phase = "scan"
    await this.persist(job)
    await this.command(
      job,
      [
        "trivy",
        "image",
        "--quiet",
        "--scanners",
        "vuln",
        "--format",
        "json",
        "--exit-code",
        recipe.rejectSeverities.length ? "1" : "0",
        ...(recipe.rejectSeverities.length ? ["--severity", recipe.rejectSeverities.join(",")] : []),
        imageId,
      ],
      directory,
      join(directory, "scan.json"),
      [0, 1],
    )
    const gateRejected = job.exitCode === 1
    const scan = await readFile(join(directory, "scan.json"))
    job.scanSha256 = digest(scan)
    const findings = Schema.decodeUnknownSync(
      Schema.Struct({
        Results: Schema.optional(
          Schema.Array(Schema.Struct({ Vulnerabilities: Schema.optional(Schema.Array(Schema.Unknown)) })),
        ),
      }),
    )(JSON.parse(scan.toString()))
    job.findings = findings.Results?.reduce((count, result) => count + (result.Vulnerabilities?.length ?? 0), 0) ?? 0
    job.phase = "sbom"
    await this.persist(job)
    await this.command(
      job,
      ["trivy", "image", "--quiet", "--format", "cyclonedx", imageId],
      directory,
      join(directory, "sbom.json"),
    )
    job.sbomSha256 = digest(await readFile(join(directory, "sbom.json")))
    await this.persist(job)
    if (gateRejected) {
      job.phase = "scan"
      job.exitCode = 1
      throw new Error("scan-gate-rejected")
    }
  }

  authorize(id: string) {
    return this.exclusive(() => this.authorizeImage(id))
  }

  private async authorizeImage(id: string) {
    await this.current()
    const job = this.get(id)
    if (job.operation === "scan" || job.state !== "succeeded" || !job.imageId || !job.scanSha256 || !job.sbomSha256)
      throw new MaintenanceError("policy-denied")
    const recipe = this.grant(job)
    if (job.imageName) {
      await this.reconcileOutput(job, recipe.platform)
      if (job.imageResolution !== "verified" || job.removal) throw new MaintenanceError("image-identity-unverified")
    }
    const serverId = recipe.serverId
    if (!serverId) throw new MaintenanceError("policy-denied")
    if (
      !(await this.managed.registry()).servers.some(
        (server) =>
          server.id === serverId &&
          server.source.type === "local-image" &&
          (server.scope === "global" ||
            server.allowedProjects.some(
              (project) =>
                project.projectKey === Paths.projectKeyForPath(recipe.hostRoot) &&
                project.projectRoot === recipe.hostRoot,
            )),
      )
    )
      throw new MaintenanceError("policy-denied")
    const registry = await this.managed.localImageAuthorizations()
    await this.managed.authorizeLocalImage(job.imageId, registry.revision)
    return { imageId: job.imageId, serverId }
  }

  allows(command: readonly string[], approved: readonly (readonly string[])[], serverId: string) {
    const recipe = this.policy.recipes.find((item) => item.serverId === serverId)
    if (!recipe || !command.includes(`io.positronic.server-name=${serverId}`)) return false
    const normalize = (input: readonly string[]) =>
      JSON.stringify(
        input
          .slice(0, -1)
          .map((part) =>
            /^io\.positronic\.server=[a-f0-9]{64}$/.test(part) ? "io.positronic.server=<saved-profile>" : part,
          ),
      )
    const templates = approved.filter(
      (item) => item.includes(`io.positronic.server-name=${serverId}`) && normalize(item) === normalize(command),
    )
    if (!templates.length) return false
    return (
      templates.some((item) => item.at(-1) === command.at(-1)) ||
      [...this.jobs.values()].some(
        (job) =>
          job.operation !== "scan" &&
          job.state === "succeeded" &&
          job.recipeSha256 === digest(JSON.stringify(recipe)) &&
          job.input.project === recipe.project &&
          job.input.recipe === recipe.id &&
          job.imageId === command.at(-1),
      )
    )
  }

  remove(id: string) {
    return this.exclusive(() => this.removeImage(id))
  }

  private async removeImage(id: string) {
    await this.current()
    const job = this.get(id)
    this.grant(job)
    if (
      job.operation === "scan" ||
      !job.imageId ||
      !pinned.test(job.imageId) ||
      this.active ||
      [...this.jobs.values()].some(
        (consumer) =>
          ["queued", "running"].includes(consumer.state) && consumer.localBases?.some((base) => base.jobId === id),
      )
    )
      throw new MaintenanceError("policy-denied")
    if (job.removal?.state === "completed") return job.removal
    if (
      (await this.managed.registry()).servers.some(
        (server) => server.source.type === "local-image" && server.source.imageId === job.imageId,
      ) ||
      (await this.managed.localImageAuthorizations()).images.some((image) => image.imageId === job.imageId)
    )
      throw new MaintenanceError("image-in-use")
    if (await ImageReference.inUse(job.imageId, this.policy.stateDirectory)) throw new MaintenanceError("image-in-use")
    const target = job.imageName ?? job.imageId
    const present = await ImageReference.imageId(target, this.policy.stateDirectory)
    if (present && present !== job.imageId) throw new MaintenanceError("image-name-conflict")
    if (present && job.imageName) {
      const identity = await ImageReference.inspect(target, this.policy.stateDirectory)
      if (!identity || identity.manifestDigest !== job.manifestDigest || identity.configDigest !== job.configDigest)
        throw new MaintenanceError("image-identity-unverified")
    }
    // An intent surviving a lost response is observed, never replayed.
    const recovering = job.removal !== undefined
    job.removal = {
      state: "pending",
      imageId: job.imageId,
      ...(job.imageName ? { imageName: job.imageName } : {}),
      ...(job.manifestDigest ? { manifestDigest: job.manifestDigest } : {}),
      referenceRemoved: false,
      contentRemoved: false,
    }
    await this.persist(job)
    await this.current()
    this.grant(job)
    if (present && !recovering) {
      if ((await ImageReference.imageId(target, this.policy.stateDirectory)) !== job.imageId)
        throw new MaintenanceError("image-name-conflict")
      await ImageReference.remove(target, this.policy.stateDirectory)
    }
    const remainingReference = await ImageReference.imageId(target, this.policy.stateDirectory)
    const remainingContent = await ImageReference.imageId(job.imageId, this.policy.stateDirectory)
    job.removal = {
      ...job.removal,
      state: remainingReference ? "uncertain" : "completed",
      ...(remainingReference ? {} : { removed: job.imageId }),
      referenceRemoved: remainingReference === undefined,
      contentRemoved: remainingContent === undefined,
    }
    await this.persist(job)
    return job.removal
  }

  async close() {
    this.closed = true
    if (this.active) await this.cancel(this.active.id)
    await this.serial
  }
}

export * as MaintenanceJobs from "./maintenance"
