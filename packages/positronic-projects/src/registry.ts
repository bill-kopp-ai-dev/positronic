import { Effect, Layer, Schema, Context, Semaphore, Option } from "effect"
import { resolve, join, relative, sep, isAbsolute, dirname, basename } from "node:path"
import { lstat, realpath, rename, writeFile as fsWriteFile } from "node:fs/promises"
import { isDeepStrictEqual } from "node:util"
import { createHash } from "node:crypto"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import * as Capsule from "./capsule"
import * as Clone from "./clone"
import * as Paths from "./paths"
import * as State from "./state"
import * as Git from "./git"
import * as Tree from "./tree"
import * as Stats from "./stats"
import * as Inventory from "./inventory"

/**
 * Pre-computed project activity counters. The TUI renders these in the
 * Identity / Files cards so the operator can tell at a glance whether a
 * capsule is being used or has been abandoned. All counts are derived
 * server-side from the on-disk tree so the layout never has to call
 * `/tree` just to render a single number.
 *
 *  - `lastActivityAt` is the most recent `mtime` of any node under the
 *    project root (excluding `.positronic/journal/**`). `undefined`
 *    means the operator never recorded activity; the TUI renders it as
 *    `no activity recorded`.
 *  - `entryCount` is absent without an authorized journal projection; never inferred from files
 *    by Projects. The journal preview uses a separately authorized adapter.
 *  - `fileCount` counts non-directory nodes (recursively, depth-bounded).
 *  - `dirCount` counts directory nodes.
 *  - `sensitiveCount` counts nodes flagged as sensitive by the project's
 *    policy.
 *  - `treeTruncated` mirrors the bound `summarizeTree` walk: when true,
 *    the counts are lower bounds and the TUI should surface a
 *    `truncated, press R to refresh` hint.
 *  - `branch` is the current git branch when `git: true`. `undefined`
 *    means `.git/` exists but the branch could not be resolved (e.g.
 *    detached HEAD, corrupt repo).
 */
export const ProjectStats = Schema.Struct({
  lastActivityAt: Schema.optional(Schema.Number),
  entryCount: Schema.optional(Schema.Number),
  fileCount: Schema.Number,
  dirCount: Schema.Number,
  sensitiveCount: Schema.Number,
  treeTruncated: Schema.Boolean,
  branch: Schema.optional(Schema.String),
})
export interface ProjectStats extends Schema.Schema.Type<typeof ProjectStats> {}

export const ProjectSummary = Schema.Struct({
  name: Schema.String,
  displayName: Schema.String,
  projectKey: Schema.String,
  projectRoot: Schema.String,
  createdAt: Schema.Number,
  description: Schema.optional(Schema.String),
  trust: Schema.Literals(["full", "minimal", "default"]),
  open: Schema.Boolean,
  git: Schema.Boolean,
  stats: ProjectStats,
})
export interface ProjectSummary extends Schema.Schema.Type<typeof ProjectSummary> {}

export const ProjectListItem = Schema.Struct({
  summary: Schema.optional(ProjectSummary),
  issue: Schema.optional(Schema.String),
  projectRoot: Schema.String,
})
export interface ProjectListItem extends Schema.Schema.Type<typeof ProjectListItem> {}

export const TreeNode = Tree.TreeNode
export type TreeResult = Tree.TreeResponse
export type TreeOptions = Tree.WalkOptions
export type FileResponse = Tree.FileResponse

// Serialize CAS admissions across registry instances in this server process.
const fileWrites = Semaphore.makeUnsafe(1)
const inventoryMeasurements = Semaphore.makeUnsafe(1)

export class RegistryError extends Schema.TaggedErrorClass<RegistryError>()("ProjectRegistryError", {
  reason: Schema.Literals(["outside-root", "already-exists", "not-found", "io"]),
  path: Schema.optional(Schema.String),
  message: Schema.optional(Schema.String),
}) {}

export interface CreateInput {
  readonly name: string
  readonly displayName?: string
  readonly instructions?: string
  readonly trust?: "full" | "minimal" | "default"
  readonly operations?: Capsule.ProjectOperations
  readonly git?: Git.GitInitOptions
}

export type Requirements = FSUtil.Service

export type RegistryErrorOrFs = RegistryError | Clone.CloneError | FSUtil.Error | string

/** Trusted host placement resolved by the upstream Project service. */
export interface SessionSelection {
  readonly directory?: string
  readonly commonDirectory?: string
  /** A server-validated capsule identity. It suppresses env/operator fallback. */
  readonly projectRoot?: string
  readonly scope?: "global"
}

export const ProjectProjection = Schema.Struct({
  projectKey: Schema.String,
  label: Schema.String,
})
export interface ProjectProjection extends Schema.Schema.Type<typeof ProjectProjection> {}

export const ProjectProjectionPage = Schema.Struct({
  items: Schema.Array(ProjectProjection),
  offset: Schema.Number,
  limit: Schema.Number,
  total: Schema.Number,
})
export interface ProjectProjectionPage extends Schema.Schema.Type<typeof ProjectProjectionPage> {}

const SessionProjects = Context.Reference<ReadonlyMap<RegistryImpl, readonly ProjectSummary[]>>(
  "@positronic/SessionProjects",
  {
    defaultValue: () => new Map(),
  },
)

export interface Interface {
  /** Runs with a transient selection; never persists session/env choices (ADR 0007 §6). */
  readonly withSession: <A, E, R>(
    input: SessionSelection,
    effect: Effect.Effect<A, E, R>,
  ) => Effect.Effect<A, E, R | Requirements>
  /** Lists canonical capsule identities without presentation/tree/journal statistics. */
  readonly owners: () => Effect.Effect<
    readonly { projectKey: string; projectRoot: string }[],
    RegistryErrorOrFs,
    Requirements
  >
  /** Lists only registered project identities and labels; never walks project trees or resolves Git. */
  readonly projection: (input?: { offset?: number; limit?: number }) => Effect.Effect<ProjectProjectionPage, RegistryErrorOrFs, Requirements>
  /** Measures the visible project-tree subset for an authorized registry key. */
  readonly measureInventory: (
    projectKey: string,
    options?: Inventory.InventoryOptions,
  ) => Effect.Effect<{ status: "busy" } | { status: "measured"; result: Inventory.InventoryResult; durationMs: number }, RegistryErrorOrFs, Requirements>
  /** Resolves validated capsule ownership without collecting tree/journal presentation statistics. */
  readonly owner: (
    keyOrName: string,
  ) => Effect.Effect<{ projectKey: string; projectRoot: string }, RegistryErrorOrFs, Requirements>
  /**
   * Lista capsulas em $POSITRONIC_PROJECTS/Projects (padrao $HOME/Projects em dev e prod),
   * reportando capsulas ilegiveis em cada item sem interromper a listagem.
   *
   * @capability experimental.positronic.project.list
   * @invoker operator, agent
   * @input none
   * @output readonly ProjectListItem[]
   * @example const projects = yield* registry.list()
   * @adr 0007
   */
  readonly list: () => Effect.Effect<readonly ProjectListItem[], RegistryErrorOrFs, Requirements>
  /**
   * Lists existing project directories whose capsule cannot be loaded.
   * Missing project paths are not discovered; this reports only directories
   * present in the configured registry.
   *
   * @capability experimental.positronic.project.list.orphans
   * @invoker operator, agent
   * @input none
   * @output readonly { projectRoot: string, issue: string }[]
   * @example const orphans = yield* registry.orphans()
   * @adr 0007
   */
  readonly orphans: () => Effect.Effect<
    readonly { projectRoot: string; issue: string }[],
    RegistryErrorOrFs,
    Requirements
  >
  /**
   * Resolves a project name, key, or absolute path and returns its capsule summary.
   *
   * @capability experimental.positronic.project.info
   * @invoker operator, agent
   * @input { projectKeyOrName: string }
   * @output ProjectSummary
   * @example const project = yield* registry.info("alternative-positronic")
   * @adr 0007
   */
  readonly info: (projectKeyOrName: string) => Effect.Effect<ProjectSummary, RegistryErrorOrFs, Requirements>
  /**
   * Cria uma capsula em $HOME/Projects/<name> por padrao, tanto em dev quanto em prod.
   * POSITRONIC_PROJECTS explicito substitui o diretorio pai: $POSITRONIC_PROJECTS/Projects/<name>.
   * Recusa diretorios existentes; nao importa, sobrescreve ou move repositorios automaticamente.
   *
   * Fase A da experiencia `/project-create`: cria a capsula e — desde
   * F3.2 — tambem inicializa um repositorio git dentro dela
   * (`Git.initGit`, fail-open). A customizacao interativa (display
   * name, description, trust, stack, verify, MCPs do projeto, local
   * skills, git state) acontece na Fase B conduzida pela skill global
   * `project-bootstrap` no mesmo turno do agente. O slash command
   * `/project-create $ARGUMENTS` delega a Fase B automaticamente; a CLI
   * `projects create [<name>]` aceita `--skip-bootstrap` para pular a
   * Fase B e `--bootstrap-only` para entrar na Fase B sem criar a
   * capsula. Para o git init, a CLI expoe `--skip-git`,
   * `--git-commit`, `--git-author-name`, `--git-author-email` e
   * `--git-branch`. O yargs trata `--no-X` como negacao implicita,
   * entao os flags publicos foram renomeados para `--skip-bootstrap` /
   * `--skip-git` (caveat documentado em
   * `POSITRONIC_CAPABILITY_PROJECTS_INTERACTIVE_PLAN.md` item 6 e
   * `POSITRONIC_CAPABILITY_PROJECTS_GIT_INIT_PLAN.md`).
   *
   * @capability experimental.positronic.project.create
   * @invoker operator
   * @input CreateInput {
   *   name,
   *   displayName?,
   *   instructions?,
   *   trust?,
   *   git?: {
   *     enabled?: boolean,
   *     commitInitial?: boolean,
   *     authorName?: string,
   *     authorEmail?: string,
   *     gitignore?: string,
   *     branch?: string,
   *   },
   * }
   * @output ProjectSummary (inclui `git: boolean`)
   * @example const project = yield* registry.create({ name: "demo", trust: "full" })
   * @adr 0007
   */
  readonly create: (input: CreateInput) => Effect.Effect<ProjectSummary, RegistryErrorOrFs, Requirements>
  /**
   * Clones a remote git repository into a fresh Positronic project
   * capsule. The clone happens first; the capsule is scaffolded on
   * top of the cloned tree. The optional bootstrap commit is added
   * with the same fail-open contract as F3.2 (only `--no-verify`
   * bypasses `pre-commit`).
   *
   * Phase A of the `/projects-clone` experience: deterministic. Phase
   * B (interactive) is driven by the `project-bootstrap` skill.
   *
   * Fail-closed by design: a non-zero `git clone` exit, an invalid
   * URL, or a pre-existing non-empty target directory yields
   * `RegistryError` / `CloneError` and **never** leaves a
   * half-cloned directory under
   * `$POSITRONIC_PROJECTS/Projects/<name>/` — `cloneRepo` removes
   * the partial directory on failure. `overwriteEmpty: true`
   * explicitly permits an existing empty target and gives it the
   * same cleanup contract. The capsule step
   * (after a successful clone) does **not** undo the clone on
   * failure: the operator is left with the cloned tree + a
   * partially-scaffolded capsule so they can inspect the cause
   * without re-running a long network operation.
   *
   * @capability experimental.positronic.project.clone
   * @invoker operator
   * @input CloneInput { url, name?, displayName?, instructions?, trust?, git?: { enabled?, commitInitial?, authorName?, authorEmail?, branch?, recurseSubmodules? }, analyze?, skipBootstrap?, overwriteEmpty? }
   * @output ProjectSummary (inclui `git: boolean`; the cloned repo always has `.git/`)
   * @example const project = yield* registry.clone({ url: "https://github.com/anomalyco/opencode" })
   * @adr 0007
   */
  readonly clone: (input: Clone.CloneInput) => Effect.Effect<ProjectSummary, RegistryErrorOrFs, Requirements>
  /**
   * Read-only introspection of a project directory directly under the
   * configured `$POSITRONIC_PROJECTS/Projects/` registry. Missing
   * direct-child paths retain the empty `CloneAnalysis` fallback; paths
   * outside the registry and symlink targets are rejected. Produces a
   * `CloneAnalysis` used by the
   * `project-bootstrap` skill to pre-fill questions 5 (stack) and 6
   * (verify commands) when the slash was `/projects-clone`.
   *
   * @capability experimental.positronic.project.clone.analyze
   * @invoker agent
   * @input { projectRoot: string }
   * @output CloneAnalysis
   * @example const analysis = yield* registry.analyzeClone({ projectRoot })
   * @adr 0007
   */
  readonly analyzeClone: (input: {
    projectRoot: string
  }) => Effect.Effect<Clone.CloneAnalysis, RegistryErrorOrFs, Requirements>
  /**
   * Marks one resolved project as active in the process-local registry.
   *
   * @capability experimental.positronic.project.open
   * @invoker operator
   * @input { projectKeyOrName: string }
   * @output ProjectSummary
   * @example const project = yield* registry.open("demo")
   * @adr 0007
   */
  readonly open: (projectKeyOrName: string) => Effect.Effect<ProjectSummary, RegistryErrorOrFs, Requirements>
  /**
   * Removes a project from the process-local active registry.
   *
   * @capability experimental.positronic.project.close
   * @invoker operator
   * @input { projectKeyOrName: string }
   * @output boolean
   * @example const wasOpen = yield* registry.close("demo")
   * @adr 0007
   */
  readonly close: (projectKeyOrName: string) => Effect.Effect<boolean, RegistryErrorOrFs, Requirements>
  /**
   * Recursively deletes the project directory under
   * `$POSITRONIC_PROJECTS/Projects/<name>/`. Refuses with
   * `RegistryError { reason: "io", message: "project is currently open" }`
   * if the project is in the active registry; the caller must close
   * the project first.
   *
   * @capability experimental.positronic.project.delete
   * @invoker operator
   * @input { projectKeyOrName: string }
   * @output { deleted: true, path: string }
   * @example const result = yield* registry.delete("demo")
   * @adr 0007
   */
  readonly delete: (
    projectKeyOrName: string,
  ) => Effect.Effect<{ deleted: true; path: string }, RegistryErrorOrFs, Requirements>
  readonly isOpen: (projectKeyOrName: string) => Effect.Effect<boolean, RegistryErrorOrFs, Requirements>
  readonly opened: () => Effect.Effect<readonly ProjectSummary[]>
  readonly restore: () => Effect.Effect<readonly ProjectSummary[], never, Requirements>
  readonly resolveKey: (projectKeyOrName: string) => Effect.Effect<string, RegistryErrorOrFs, Requirements>
  readonly updateInstructions: (
    projectKeyOrName: string,
    instructions: string,
  ) => Effect.Effect<void, RegistryErrorOrFs, Requirements>
  readonly updateMetadata: (
    projectKeyOrName: string,
    input: { metadata: Capsule.ProjectMetadata; expectedMtime: number },
  ) => Effect.Effect<FileResponse, RegistryErrorOrFs, Requirements>
  readonly updatePolicy: (
    projectKeyOrName: string,
    policy: Capsule.ProjectPolicy,
  ) => Effect.Effect<void, RegistryErrorOrFs, Requirements>
  readonly initGit: (
    projectKeyOrName: string,
    options?: Git.GitInitOptions,
  ) => Effect.Effect<Git.GitInitResult, RegistryErrorOrFs, Requirements>
  /**
   * Returns a directory listing of `projectRoot` for the file tree UI.
   * Hidden files are filtered out unless `includeHidden` is set; never
   * returns nodes inside hard excludes (`.git`, `node_modules`,
   * `.positronic/journal`). Sensitive files (matched by the project's
   * `policy.sensitivePaths`) are flagged but still included.
   *
   * @capability experimental.positronic.project.tree
   * @invoker operator, agent
   * @input { projectKeyOrName: string, options?: TreeOptions }
   * @output TreeResult
   * @example const tree = yield* registry.tree("demo", { depth: 2 })
   * @adr 0007
   */
  readonly tree: (
    projectKeyOrName: string,
    options?: TreeOptions,
  ) => Effect.Effect<TreeResult, RegistryErrorOrFs, Requirements>
  /**
   * Reads a single file from the project root. Returns 409 for missing
   * files, refused paths (absolute, `..`, NUL), and 1 MiB-overflow.
   *
   * @capability experimental.positronic.project.file.read
   * @invoker operator, agent
   * @input { projectKeyOrName: string, relpath: string }
   * @output FileResponse
   * @example const file = yield* registry.readFile("demo", "README.md")
   * @adr 0007
   */
  readonly readFile: (
    projectKeyOrName: string,
    relpath: string,
  ) => Effect.Effect<FileResponse, RegistryErrorOrFs, Requirements>
  /**
   * Writes a single file under the project root. Compares
   * `expectedMtime` before the atomic rename and surfaces a 409
   * conflict when the file changed in the meantime. Structured project.json
   * edits validate the capsule and permit only displayName/description/operations
   * changes, preserving identity, timestamps and author fields. CAS writers in the same
   * server process are serialized; external editors do not share that lock.
   *
   * @capability experimental.positronic.project.file.write
   * @invoker operator, agent
   * @input { projectKeyOrName: string, input: { relpath: string, content: string, expectedMtime: number } }
   * @output FileResponse
   * @example const file = yield* registry.writeFile("demo", { relpath: "README.md", content: "Hello", expectedMtime: 0 })
   * @adr 0007
   */
  readonly writeFile: (
    projectKeyOrName: string,
    input: { relpath: string; content: string; expectedMtime: number },
  ) => Effect.Effect<FileResponse, RegistryErrorOrFs, Requirements>
}

export class Service extends Context.Service<Service, Interface>()("@positronic/Registry") {}

const PROJECT_KEY_REGEX = /^[A-Za-z0-9_-]{43}$/

function toMessage(cause: unknown): string {
  if (cause instanceof Error) return cause.message
  return String(cause)
}

function ioError(projectRoot: string, cause: unknown): RegistryError {
  return new RegistryError({
    reason: "io",
    path: projectRoot,
    message: toMessage(cause),
  })
}

export class RegistryImpl implements Interface {
  private readonly paths: Paths.PositronicPaths
  private readonly openedProjects = new Map<string, ProjectSummary>()

  constructor(
    paths: Paths.PositronicPaths,
    private readonly env: Readonly<Record<string, string | undefined>> = process.env,
  ) {
    this.paths = paths
  }

  private persistActiveProject(active: string | undefined): Effect.Effect<void, never, Requirements> {
    return State.writeActiveState({
      home: this.paths.home,
      state: { schemaVersion: State.STATE_SCHEMA_VERSION, ...(active ? { activeProjectPath: active } : {}) },
    }).pipe(Effect.ignore)
  }

  private loadPersistedActive(): Effect.Effect<string | undefined, never, Requirements> {
    return State.readActiveState(this.paths.home).pipe(
      Effect.map((state) => state.activeProjectPath),
      Effect.catch(() => Effect.succeed(undefined)),
    )
  }

  list(): Effect.Effect<readonly ProjectListItem[], RegistryErrorOrFs, Requirements> {
    const projectsRoot = Paths.projectsRoot(this.paths)
    const self = this
    return Effect.gen(function* () {
      const fs = yield* FSUtil.Service
      const exists = yield* fs.existsSafe(projectsRoot)
      if (!exists) return [] as ProjectListItem[]
      const entries = yield* fs.readDirectoryEntries(projectsRoot)
      const items: ProjectListItem[] = []
      for (const entry of entries) {
        if (entry.type !== "directory") continue
        const projectRoot = resolve(projectsRoot, entry.name)
        const item: ProjectListItem = yield* self.summaryFor(projectRoot).pipe(
          Effect.map((summary) => ({ summary, projectRoot })),
          Effect.catch((cause) =>
            Effect.succeed({
              issue: toMessage(cause),
              projectRoot,
            }),
          ),
        )
        items.push(item)
      }
      items.sort((a, b) => a.projectRoot.localeCompare(b.projectRoot))
      return items
    })
  }

  orphans(): Effect.Effect<readonly { projectRoot: string; issue: string }[], RegistryErrorOrFs, Requirements> {
    return this.list().pipe(
      Effect.map((items) =>
        items.flatMap((item) =>
          item.issue !== undefined ? [{ projectRoot: item.projectRoot, issue: item.issue }] : [],
        ),
      ),
    )
  }

  owners(): Effect.Effect<readonly { projectKey: string; projectRoot: string }[], RegistryErrorOrFs, Requirements> {
    const self = this
    return Effect.gen(function* () {
      const fs = yield* FSUtil.Service
      const root = Paths.projectsRoot(self.paths)
      if (!(yield* fs.existsSafe(root))) return []
      const entries = yield* fs.readDirectoryEntries(root)
      const owners = yield* Effect.forEach(
        entries.filter((entry) => entry.type === "directory"),
        (entry) => self.owner(resolve(root, entry.name)).pipe(Effect.catch(() => Effect.succeed(undefined))),
      )
      return owners.filter((owner) => owner !== undefined).toSorted((a, b) => a.projectKey.localeCompare(b.projectKey))
    })
  }

  projection(input: { offset?: number; limit?: number } = {}): Effect.Effect<ProjectProjectionPage, RegistryErrorOrFs, Requirements> {
    const offset = Math.max(0, Math.floor(input.offset ?? 0))
    const limit = Math.min(64, Math.max(1, Math.floor(input.limit ?? 32)))
    const self = this
    return Effect.gen(function* () {
      const fs = yield* FSUtil.Service
      const root = Paths.projectsRoot(self.paths)
      if (!(yield* fs.existsSafe(root))) return { items: [], offset, limit, total: 0 }
      const entries = yield* fs.readDirectoryEntries(root)
      const registered = yield* Effect.forEach(
        entries.filter((entry) => entry.type === "directory").toSorted((a, b) => a.name.localeCompare(b.name)),
        (entry) => Effect.gen(function* () {
          const projectRoot = yield* self.resolveKey(resolve(root, entry.name))
          const capsule = yield* Capsule.readCapsule(projectRoot)
          return { projectKey: Paths.projectKeyForPath(projectRoot), label: capsule.config.displayName }
        }).pipe(Effect.catch(() => Effect.succeed(undefined))),
      )
      const items = registered.filter((item) => item !== undefined)
      return {
        items: items.slice(offset, offset + limit),
        offset,
        limit,
        total: items.length,
      }
    })
  }

  measureInventory(
    projectKey: string,
    options: Inventory.InventoryOptions = {},
  ): Effect.Effect<{ status: "busy" } | { status: "measured"; result: Inventory.InventoryResult; durationMs: number }, RegistryErrorOrFs, Requirements> {
    const self = this
    const measurement = Effect.gen(function* () {
      if (!PROJECT_KEY_REGEX.test(projectKey))
        return yield* new RegistryError({ reason: "not-found", message: "project key is not registered" })
      const startedAt = performance.now()
      const target = yield* self.measurementTarget(projectKey).pipe(
        Effect.match({
          onFailure: () => undefined,
          onSuccess: (value) => value,
        }),
      )
      if (!target) return { status: "measured" as const, result: Inventory.unavailable("root-invalid"), durationMs: performance.now() - startedAt }
      const protectedPaths = yield* Effect.forEach(
        [self.env.HOME, self.paths.home, ...(options.protectedPaths ?? [])].filter((path): path is string => Boolean(path)),
        (path) => Effect.tryPromise({ try: () => realpath(path), catch: () => path }),
      )
      const measured = yield* Effect.tryPromise({
        try: () => Inventory.measure(target, {
          ...options,
          maxEntries: Math.min(50_000, options.maxEntries ?? 50_000),
          maxDepth: Math.min(64, options.maxDepth ?? 64),
          maxDurationMs: Math.min(3000, options.maxDurationMs ?? 3000),
          protectedPaths,
        }),
        catch: (cause) => ioError("project inventory", cause),
      })
      const current = yield* self.measurementTarget(projectKey).pipe(
        Effect.match({ onFailure: () => undefined, onSuccess: (value) => value }),
      )
      if (!current) return { status: "measured" as const, result: Inventory.unavailable("root-changed"), durationMs: performance.now() - startedAt }
      if (current.projectRoot !== target.projectRoot || current.rootDevice !== target.rootDevice || current.rootInode !== target.rootInode)
        return { status: "measured" as const, result: Inventory.unavailable("root-changed"), durationMs: performance.now() - startedAt }
      if (current.policyRevision !== target.policyRevision)
        return { status: "measured" as const, result: Inventory.unavailable("policy-changed"), durationMs: performance.now() - startedAt }
      return { status: "measured" as const, result: measured, durationMs: performance.now() - startedAt }
    })
    return inventoryMeasurements.withPermitsIfAvailable(1)(measurement).pipe(
      Effect.map(Option.match({ onNone: () => ({ status: "busy" as const }), onSome: (value) => value })),
    )
  }

  private measurementTarget(projectKey: string): Effect.Effect<Inventory.InventoryTarget, RegistryErrorOrFs, Requirements> {
    const self = this
    return Effect.gen(function* () {
      const projectRoot = yield* self.resolveKey(projectKey)
      if (Paths.projectKeyForPath(projectRoot) !== projectKey)
        return yield* new RegistryError({ reason: "not-found", message: "project key is not registered" })
      const canonicalRoot = yield* Effect.tryPromise({
        try: () => realpath(projectRoot),
        catch: (cause) => ioError(projectRoot, cause),
      })
      const stat = yield* Effect.tryPromise({
        try: () => lstat(canonicalRoot, { bigint: true }),
        catch: (cause) => ioError(projectRoot, cause),
      })
      if (!stat.isDirectory() || stat.isSymbolicLink())
        return yield* new RegistryError({ reason: "outside-root", path: projectRoot, message: "project root identity is invalid" })
      const policy = yield* Effect.tryPromise({
        try: () => Inventory.readPolicy(canonicalRoot),
        catch: (cause) => ioError(projectRoot, cause),
      })
      return {
        projectKey,
        projectRoot: canonicalRoot,
        rootDevice: stat.dev.toString(),
        rootInode: stat.ino.toString(),
        policy,
        policyRevision: createHash("sha256").update(JSON.stringify(policy)).digest("hex"),
      } satisfies Inventory.InventoryTarget
    })
  }

  owner(
    keyOrName: string,
  ): Effect.Effect<{ projectKey: string; projectRoot: string }, RegistryErrorOrFs, Requirements> {
    const self = this
    return Effect.gen(function* () {
      const root = yield* self.resolveKey(keyOrName)
      yield* Capsule.readCapsule(root).pipe(Effect.mapError((cause) => ioError(root, cause)))
      const canonical = yield* Effect.tryPromise({ try: () => realpath(root), catch: (cause) => ioError(root, cause) })
      return { projectRoot: canonical, projectKey: Paths.projectKeyForPath(root) }
    })
  }

  info(projectKeyOrName: string): Effect.Effect<ProjectSummary, RegistryErrorOrFs, Requirements> {
    const self = this
    return Effect.gen(function* () {
      const resolved = yield* self.resolveKey(projectKeyOrName)
      return yield* self.summaryFor(resolved)
    })
  }

  updateInstructions(
    projectKeyOrName: string,
    instructions: string,
  ): Effect.Effect<void, RegistryErrorOrFs, Requirements> {
    const self = this
    return Effect.gen(function* () {
      const projectRoot = yield* self.resolveKey(projectKeyOrName)
      if (!instructions.trim() || Buffer.byteLength(instructions, "utf8") > Tree.MAX_FILE_BYTES) {
        return yield* new RegistryError({
          reason: "io",
          path: projectRoot,
          message: "instructions must be non-empty and at most 1 MiB",
        })
      }
      yield* Capsule.updateInstructions({ projectRoot, instructions }).pipe(
        Effect.mapError((cause) => ioError(projectRoot, cause)),
      )
    })
  }

  updatePolicy(
    projectKeyOrName: string,
    policy: Capsule.ProjectPolicy,
  ): Effect.Effect<void, RegistryErrorOrFs, Requirements> {
    const self = this
    return Effect.gen(function* () {
      const projectRoot = yield* self.resolveKey(projectKeyOrName)
      const invalidPattern = policy.sensitivePaths && Capsule.validateSensitivePaths(policy.sensitivePaths)
      if (invalidPattern) {
        return yield* new RegistryError({ reason: "io", path: projectRoot, message: invalidPattern.message })
      }
      yield* Capsule.updatePolicy({ projectRoot, policy }).pipe(Effect.mapError((cause) => ioError(projectRoot, cause)))
    })
  }

  initGit(
    projectKeyOrName: string,
    options?: Git.GitInitOptions,
  ): Effect.Effect<Git.GitInitResult, RegistryErrorOrFs, Requirements> {
    const self = this
    return Effect.gen(function* () {
      const projectRoot = yield* self.resolveKey(projectKeyOrName)
      const fs = yield* FSUtil.Service
      if (yield* fs.existsSafe(join(projectRoot, ".git"))) {
        return { initialized: true, committed: false, reason: "already-initialized" }
      }
      return yield* Git.initGit({ projectRoot, ...(options ? { options } : {}) })
    })
  }

  create(input: CreateInput): Effect.Effect<ProjectSummary, RegistryErrorOrFs, Requirements> {
    const self = this
    return Effect.gen(function* () {
      const fs = yield* FSUtil.Service
      const projectsRoot = Paths.projectsRoot(self.paths)
      const canonical = resolve(projectsRoot, input.name)
      if (!Paths.isDirectChild(projectsRoot, canonical)) {
        return yield* new RegistryError({
          reason: "outside-root",
          path: canonical,
          message: `project must be created directly under ${projectsRoot}`,
        })
      }
      const exists = yield* fs.existsSafe(canonical)
      if (exists) {
        return yield* new RegistryError({
          reason: "already-exists",
          path: canonical,
          message: `project already exists: ${canonical}`,
        })
      }
      yield* fs.ensureDir(canonical)
      yield* validateOperationPaths(canonical, input.operations)
      yield* Capsule.createCapsule({
        projectRoot: canonical,
        options: {
          ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
          ...(input.instructions !== undefined ? { instructions: input.instructions } : {}),
          ...(input.trust !== undefined ? { policy: { trust: input.trust } } : {}),
          ...(input.operations !== undefined ? { operations: input.operations } : {}),
        },
      }).pipe(Effect.mapError((cause) => ioError(canonical, cause)))
      // `initGit` is fail-open (`Effect<_, never, FSUtil.Service>`);
      // it returns `{ initialized: false, committed: false, reason }`
      // when `git` is missing or any step fails, and never throws.
      // The outcome is reflected via `summary.git` so the CLI and
      // the project-bootstrap skill can surface it to the operator.
      yield* Git.initGit({ projectRoot: canonical, ...(input.git !== undefined ? { options: input.git } : {}) })
      return yield* self.summaryFor(canonical)
    })
  }

  clone(input: Clone.CloneInput): Effect.Effect<ProjectSummary, RegistryErrorOrFs, Requirements> {
    const self = this
    return Effect.gen(function* () {
      // 0) Validate the URL and derive the project slug. The pure
      // helper throws `CloneError(invalid-url)` on bad URLs /
      // unrecognised schemes / a slug that does not match the
      // project-name shape. We surface that error verbatim because
      // `clone` is fail-closed — no directory is created until we
      // know we have a usable slug and a usable URL.
      const validatedInput: Clone.CloneInput = yield* Effect.try({
        try: () => {
          const decoded = Schema.decodeUnknownOption(Clone.CloneInput)(input)
          if (decoded._tag === "None") {
            throw new Clone.CloneError({ reason: "invalid-url", message: "invalid clone input" })
          }
          return decoded.value
        },
        catch: (cause) =>
          cause instanceof Clone.CloneError
            ? cause
            : new Clone.CloneError({ reason: "invalid-url", message: String(cause) }),
      })
      const derivedName: string = yield* Effect.try({
        try: () => Clone.deriveProjectNameFromUrl(validatedInput.url),
        catch: (cause) =>
          cause instanceof Clone.CloneError
            ? cause
            : new Clone.CloneError({ reason: "invalid-url", message: String(cause) }),
      })

      const projectsRoot = Paths.projectsRoot(self.paths)
      const name = validatedInput.name ?? derivedName
      const canonical = resolve(projectsRoot, name)
      if (!Paths.isDirectChild(projectsRoot, canonical)) {
        return yield* new RegistryError({
          reason: "outside-root",
          path: canonical,
          message: `project must be created directly under ${projectsRoot}`,
        })
      }

      const fs = yield* FSUtil.Service
      const exists = yield* fs.existsSafe(canonical)
      if (exists && !validatedInput.overwriteEmpty) {
        // Fail-closed: never touch a directory that pre-existed.
        return yield* new RegistryError({
          reason: "already-exists",
          path: canonical,
          message: `project already exists: ${canonical} (pick a different --name or remove it first)`,
        })
      }
      if (exists) {
        yield* self.assertProjectDirectory(canonical)
        const entries = yield* fs.readDirectoryEntries(canonical)
        if (entries.length > 0) {
          return yield* new RegistryError({
            reason: "already-exists",
            path: canonical,
            message: `project already exists: ${canonical} is not empty`,
          })
        }
      }

      // 1) git clone (creates <canonical>/.git/ + working tree).
      // `cloneRepo` removes the partial directory on failure and
      // yields a `CloneError` that we surface verbatim.
      yield* Clone.cloneRepo({
        url: validatedInput.url.trim(),
        target: canonical,
        ...(validatedInput.git?.recurseSubmodules === true ? { recurseSubmodules: true } : {}),
        ...(typeof validatedInput.git?.branch === "string" && validatedInput.git.branch.length > 0
          ? { branch: validatedInput.git.branch }
          : {}),
      })
      yield* validateOperationPaths(canonical, validatedInput.operations)

      // 2) Scaffold the capsule on top of the cloned tree. We do
      // **not** call `Git.initGit` here — `.git/` is already
      // present from the clone. The optional `.gitignore` write
      // and bootstrap commit are added in step 3. A capsule failure
      // here leaves the cloned tree in place so the operator can
      // inspect / fix / finish manually; the clone itself is the
      // recoverable artifact.
      yield* Capsule.createCapsule({
        projectRoot: canonical,
        options: {
          ...(validatedInput.displayName !== undefined ? { displayName: validatedInput.displayName } : {}),
          ...(validatedInput.instructions !== undefined ? { instructions: validatedInput.instructions } : {}),
          ...(validatedInput.trust !== undefined ? { policy: { trust: validatedInput.trust } } : {}),
          ...(validatedInput.operations !== undefined ? { operations: validatedInput.operations } : {}),
        },
      }).pipe(Effect.mapError((cause) => ioError(canonical, cause)))

      // 3) When the operator passed `--skip-git`, do nothing else:
      //   the cloned repo's `.git/` and `.gitignore` are kept as
      //   upstream shipped them, and no bootstrap commit is added.
      //   Otherwise, write our baseline `.gitignore` (only when
      //   upstream lacks one) and — if `--git-commit` was passed —
      //   add the optional `chore(positronic): bootstrap project
      //   <name>` commit on top of upstream HEAD.
      if (validatedInput.git?.enabled !== false) {
        yield* Git.writeGitignore({ projectRoot: canonical })
        if (validatedInput.git?.commitInitial === true) {
          yield* Git.commitBootstrap({
            projectRoot: canonical,
            authorName: validatedInput.git.authorName ?? Git.DEFAULT_AUTHOR_NAME,
            authorEmail: validatedInput.git.authorEmail ?? Git.DEFAULT_AUTHOR_EMAIL,
          }).pipe(Effect.ignore)
        }
      }

      return yield* self.summaryFor(canonical)
    })
  }

  analyzeClone(input: { projectRoot: string }): Effect.Effect<Clone.CloneAnalysis, RegistryErrorOrFs, Requirements> {
    const projectsRoot = Paths.projectsRoot(this.paths)
    const projectRoot = resolve(input.projectRoot)
    if (!Paths.isDirectChild(projectsRoot, projectRoot)) {
      return Effect.fail(
        new RegistryError({
          reason: "outside-root",
          path: projectRoot,
          message: `project analysis must stay directly under ${projectsRoot}`,
        }),
      )
    }

    // Remote callers may request analysis for a missing directory; the
    // analyzer intentionally returns its empty fallback for that case.
    // Existing targets must be real, direct registry children so a symlink
    // cannot turn this read-only API into arbitrary filesystem inspection.
    return Effect.gen(function* () {
      const canonical = yield* Effect.tryPromise({
        try: async () => {
          const stat = await lstat(projectRoot)
          if (stat.isSymbolicLink()) {
            throw new RegistryError({
              reason: "outside-root",
              path: projectRoot,
              message: "symlink paths are rejected",
            })
          }
          const [root, target] = await Promise.all([realpath(projectsRoot), realpath(projectRoot)])
          if (!Paths.isDirectChild(root, target)) {
            throw new RegistryError({
              reason: "outside-root",
              path: projectRoot,
              message: "path is outside project root",
            })
          }
          return target
        },
        catch: (cause) => cause,
      }).pipe(
        Effect.catch((cause) => {
          if (cause instanceof RegistryError) return Effect.fail(cause)
          if (cause && typeof cause === "object" && "code" in cause && cause.code === "ENOENT") {
            return Effect.succeed(projectRoot)
          }
          return Effect.fail(ioError(projectRoot, cause))
        }),
      )
      return yield* Clone.analyzeClonedRepo({ projectRoot: canonical })
    })
  }

  open(projectKeyOrName: string): Effect.Effect<ProjectSummary, RegistryErrorOrFs, Requirements> {
    const self = this
    return Effect.gen(function* () {
      const resolved = yield* self.resolveKey(projectKeyOrName)
      const summary = yield* self.summaryFor(resolved)
      const open: ProjectSummary = { ...summary, open: true }
      self.openedProjects.clear()
      self.openedProjects.set(resolved, open)
      yield* self.persistActiveProject(resolved)
      return open
    })
  }

  close(projectKeyOrName: string): Effect.Effect<boolean, RegistryErrorOrFs, Requirements> {
    const self = this
    return Effect.gen(function* () {
      const resolved = yield* self.resolveKey(projectKeyOrName)
      const removed = self.openedProjects.delete(resolved)
      if (removed) yield* self.persistActiveProject(undefined)
      return removed
    })
  }

  delete(projectKeyOrName: string): Effect.Effect<{ deleted: true; path: string }, RegistryErrorOrFs, Requirements> {
    const self = this
    return Effect.gen(function* () {
      const resolved = yield* self.resolveKey(projectKeyOrName)
      // Guard rail: refuse if currently open. The TUI already blocks
      // this at the UI level (`shift+d` is a no-op if open) but the
      // server enforces it too so the HTTP surface stays safe under
      // concurrent invocations (e.g. two terminals + a script).
      // We reuse `reason: "io"` with a specific message rather than
      // adding a new tag to the `RegistryError` Schema.Literals; the
      // HTTP handler detects the substring (see asConflictOrInternal).
      if (self.openedProjects.has(resolved) || (yield* self.isOpen(resolved))) {
        return yield* new RegistryError({
          reason: "io",
          path: resolved,
          message: "project is currently open — close it first (delete refused)",
        })
      }
      const fs = yield* FSUtil.Service
      yield* fs.remove(resolved, { recursive: true, force: true })
      return { deleted: true, path: resolved }
    })
  }

  restore(): Effect.Effect<readonly ProjectSummary[], never, Requirements> {
    const self = this
    return Effect.gen(function* () {
      const selection = (yield* SessionProjects).get(self)
      if (selection) return selection
      const persisted = yield* self.loadPersistedActive()
      if (!persisted) return yield* self.opened()
      const projectsRoot = Paths.projectsRoot(self.paths)
      if (!Paths.isDirectChild(projectsRoot, persisted)) {
        self.openedProjects.clear()
        yield* self.persistActiveProject(undefined)
        return []
      }
      const fs = yield* FSUtil.Service
      const exists = yield* fs.existsSafe(persisted)
      if (!exists) {
        self.openedProjects.clear()
        yield* self.persistActiveProject(undefined)
        return []
      }
      const directory = yield* self.assertProjectDirectory(persisted).pipe(
        Effect.map(() => true),
        Effect.catch(() => Effect.succeed(false)),
      )
      if (!directory) {
        self.openedProjects.clear()
        yield* self.persistActiveProject(undefined)
        return []
      }
      const restored = yield* self.summaryFor(persisted).pipe(
        Effect.map((summary) => ({ ...summary, open: true })),
        Effect.catch(() => Effect.succeed(undefined)),
      )
      if (!restored) {
        self.openedProjects.clear()
        yield* self.persistActiveProject(undefined)
        return []
      }
      self.openedProjects.clear()
      self.openedProjects.set(persisted, restored)
      return [restored]
    })
  }

  isOpen(projectKeyOrName: string): Effect.Effect<boolean, RegistryErrorOrFs, Requirements> {
    const self = this
    return Effect.gen(function* () {
      const resolved = yield* self.resolveKey(projectKeyOrName)
      return (yield* self.opened()).some((project) => project.projectRoot === resolved)
    })
  }

  opened(): Effect.Effect<readonly ProjectSummary[]> {
    return Effect.map(SessionProjects, (selections) => selections.get(this) ?? Array.from(this.openedProjects.values()))
  }

  withSession<A, E, R>(input: SessionSelection, effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R | Requirements> {
    const self = this
    return Effect.gen(function* () {
      if (!input.directory && !input.scope && (yield* SessionProjects).has(self)) return yield* effect
      const selected = yield* self.sessionSelection(input)
      const selections = new Map(yield* SessionProjects)
      selections.set(self, selected ? [{ ...selected, open: true }] : [])
      return yield* effect.pipe(Effect.provideService(SessionProjects, selections))
    })
  }

  private sessionSelection(input: SessionSelection): Effect.Effect<ProjectSummary | undefined, never, Requirements> {
    const self = this
    const valid = (key: string) => self.info(key).pipe(Effect.catch(() => Effect.succeed(undefined)))
    const canonical = (path: string) =>
      Effect.tryPromise({ try: () => realpath(path), catch: () => undefined }).pipe(
        Effect.catch(() => Effect.succeed(undefined)),
      )
    return Effect.gen(function* () {
      if (input.scope === "global") return
      if (input.projectRoot) return yield* valid(input.projectRoot)
      if (input.directory) {
        const directory = yield* canonical(input.directory)
        const home = yield* canonical(self.paths.home)
        if (resolve(input.directory) === self.paths.home || (directory && directory === home)) return

        const root = Paths.projectsRoot(self.paths)
        const canonicalRoot = yield* canonical(root)
        const lexical = relative(root, resolve(input.directory))
        // A symlink used as a registry root must not select its target capsule.
        const lexicalRoot =
          lexical && !lexical.startsWith(`..${sep}`) && !isAbsolute(lexical) && lexical !== ".."
            ? resolve(root, lexical.split(sep)[0])
            : undefined
        const allowed =
          !lexicalRoot ||
          (yield* self.assertProjectDirectory(lexicalRoot).pipe(
            Effect.as(true),
            Effect.catch(() => Effect.succeed(false)),
          ))
        if (allowed && directory && canonicalRoot) {
          const rel = relative(canonicalRoot, directory)
          if (rel && rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)) {
            const selected = yield* valid(resolve(root, rel.split(sep)[0]))
            if (selected) return selected
          }
        }
        // The host obtained this commonDirectory from upstream Git discovery,
        // not from a project ID (which can be shared by independent clones).
        if (allowed && directory && input.commonDirectory) {
          const store = yield* canonical(input.commonDirectory)
          if (
            store &&
            basename(store) === ".git" &&
            canonicalRoot &&
            Paths.isDirectChild(canonicalRoot, dirname(store))
          ) {
            const selected = yield* valid(resolve(root, basename(dirname(store))))
            if (selected) return selected
          }
        }
      }
      if (self.env.OPENCODE_PROJECT !== undefined) {
        const selected = self.env.OPENCODE_PROJECT ? yield* valid(self.env.OPENCODE_PROJECT) : undefined
        if (selected) return selected
        yield* Effect.logWarning("Ignoring invalid OPENCODE_PROJECT; falling back to persisted project selection")
      }
      const persisted = yield* self.loadPersistedActive()
      return persisted && isAbsolute(persisted) ? yield* valid(persisted) : undefined
    })
  }

  resolveKey(projectKeyOrName: string): Effect.Effect<string, RegistryErrorOrFs, Requirements> {
    const self = this
    return Effect.gen(function* () {
      const fs = yield* FSUtil.Service
      if (projectKeyOrName === "global") {
        return yield* new RegistryError({ reason: "not-found", message: "global is not a project" })
      }
      if (projectKeyOrName.startsWith("/")) {
        const canonical = resolve(projectKeyOrName)
        const projectsRoot = Paths.projectsRoot(self.paths)
        if (!Paths.isDirectChild(projectsRoot, canonical)) {
          return yield* new RegistryError({
            reason: "outside-root",
            path: canonical,
            message: "project path is outside Projects",
          })
        }
        const exists = yield* fs.existsSafe(canonical)
        if (!exists) {
          return yield* new RegistryError({
            reason: "not-found",
            path: canonical,
            message: `project does not exist: ${canonical}`,
          })
        }
        yield* self.assertProjectDirectory(canonical)
        return canonical
      }
      if (PROJECT_KEY_REGEX.test(projectKeyOrName)) {
        const root = Paths.projectsRoot(self.paths)
        const entries = yield* fs.readDirectoryEntries(root)
        const match = entries
          .filter((entry) => entry.type === "directory")
          .map((entry) => resolve(root, entry.name))
          .find((path) => Paths.projectKeyForPath(path) === projectKeyOrName)
        if (!match)
          return yield* new RegistryError({
            reason: "not-found",
            message: `no project matches key ${projectKeyOrName}`,
          })
        yield* self.assertProjectDirectory(match)
        return match
      }
      const projectsRoot = Paths.projectsRoot(self.paths)
      const candidate = resolve(projectsRoot, projectKeyOrName)
      if (!Paths.isDirectChild(projectsRoot, candidate)) {
        return yield* new RegistryError({
          reason: "outside-root",
          path: candidate,
          message: "project path is outside Projects",
        })
      }
      const exists = yield* fs.existsSafe(candidate)
      if (exists) {
        yield* self.assertProjectDirectory(candidate)
        return candidate
      }
      const list = yield* self.list()
      const match = list.find((item) => item.summary?.name === projectKeyOrName)
      if (!match || !match.summary) {
        return yield* new RegistryError({
          reason: "not-found",
          message: `no project matches name ${projectKeyOrName}`,
        })
      }
      return match.projectRoot
    })
  }

  private summaryFor(projectRoot: string): Effect.Effect<ProjectSummary, RegistryErrorOrFs, Requirements> {
    const self = this
    return Effect.gen(function* () {
      const fs = yield* FSUtil.Service
      const capsule = yield* Capsule.readCapsule(projectRoot).pipe(
        Effect.mapError((cause) => ioError(projectRoot, cause)),
      )
      const name = projectRoot.split("/").pop() ?? projectRoot
      const git = yield* fs.existsSafe(join(projectRoot, ".git"))
      // Stats are intentionally derived with bounded cost: a single
      // directory walk that respects the same sensitive/ignore rules
      // as `Tree.walk`. Failures (e.g. unreadable subdir) are caught
      // because the operator still wants a usable summary even when a
      // corner of the tree is broken. Journal counts require separate grants
      // and are not inferred from legacy files or raw bundle contents.
      const treeStats = yield* Stats.summarizeTree({ projectRoot, policy: capsule.policy }).pipe(
        Effect.orElseSucceed(
          () =>
            ({
              fileCount: 0,
              dirCount: 0,
              sensitiveCount: 0,
              lastActivityAt: undefined,
              truncated: false,
            }) satisfies Stats.TreeStats,
        ),
      )
      const journalStats = yield* Stats.summarizeJournal(projectRoot)
      const branch = yield* Stats.resolveBranch(projectRoot, git)
      const stats = Stats.finalizeStats(treeStats, journalStats, branch) satisfies ProjectStats
      const base = {
        name,
        displayName: capsule.config.displayName,
        projectKey: Paths.projectKeyForPath(projectRoot),
        projectRoot,
        createdAt: capsule.config.createdAt,
        trust: capsule.policy.trust ?? "default",
        open: (yield* self.opened()).some((project) => project.projectRoot === projectRoot),
        git,
        stats,
      } satisfies Omit<ProjectSummary, "description">
      return {
        ...base,
        ...(capsule.config.description !== undefined ? { description: capsule.config.description } : {}),
      } satisfies ProjectSummary
    })
  }

  private assertProjectDirectory(projectRoot: string): Effect.Effect<void, RegistryError> {
    const projectsRoot = Paths.projectsRoot(this.paths)
    return Effect.tryPromise({
      try: async () => {
        const [entry, root] = await Promise.all([lstat(projectRoot), realpath(projectsRoot)])
        if (!entry.isDirectory() || entry.isSymbolicLink()) {
          throw new RegistryError({
            reason: "outside-root",
            path: projectRoot,
            message: "project path must be a real directory directly under Projects",
          })
        }
        const canonical = await realpath(projectRoot)
        if (!Paths.isDirectChild(root, canonical)) {
          throw new RegistryError({
            reason: "outside-root",
            path: projectRoot,
            message: "project path is outside Projects",
          })
        }
      },
      catch: (cause) => (cause instanceof RegistryError ? cause : ioError(projectRoot, cause)),
    })
  }

  tree(projectKeyOrName: string, options?: TreeOptions): Effect.Effect<TreeResult, RegistryErrorOrFs, Requirements> {
    const self = this
    return Effect.gen(function* () {
      const projectRoot = yield* self.resolveKey(projectKeyOrName)
      const capsule = yield* Capsule.readCapsule(projectRoot).pipe(Effect.orElseSucceed(() => null))
      const policy = capsule?.policy ?? { schemaVersion: 1 as const }
      return yield* Tree.walk({ projectRoot, policy, options }).pipe(
        Effect.mapError((cause) =>
          cause instanceof FSUtil.FileSystemError
            ? new RegistryError({ reason: "io", path: projectRoot, message: cause.message })
            : new RegistryError({ reason: "io", path: projectRoot, message: String(cause) }),
        ),
      )
    })
  }

  readFile(projectKeyOrName: string, relpath: string): Effect.Effect<FileResponse, RegistryErrorOrFs, Requirements> {
    const self = this
    return Effect.gen(function* () {
      const projectRoot = yield* self.resolveKey(projectKeyOrName)
      const safeRel = yield* sanitizedRelpath(relpath)
      const { absolute, stat } = yield* self.existingRegularFile(projectRoot, safeRel)
      if (stat.size > Tree.MAX_FILE_BYTES) {
        return yield* new RegistryError({
          reason: "io",
          path: absolute,
          message: `file exceeds ${Tree.MAX_FILE_BYTES} bytes`,
        })
      }
      const content = yield* Effect.tryPromise({
        try: async () => await Bun.file(absolute).text(),
        catch: (cause) => new RegistryError({ reason: "io", path: absolute, message: toMessage(cause) }),
      })
      return {
        path: safeRel,
        content,
        size: Number(stat.size),
        mtime: Number(stat.mtimeMs),
      } satisfies FileResponse
    })
  }

  updateMetadata(
    projectKeyOrName: string,
    input: { metadata: Capsule.ProjectMetadata; expectedMtime: number },
  ): Effect.Effect<FileResponse, RegistryErrorOrFs, Requirements> {
    const self = this
    return Effect.gen(function* () {
      const metadata = yield* Schema.decodeUnknownEffect(Capsule.ProjectMetadata)(input.metadata).pipe(
        Effect.mapError((cause) => ioError(projectKeyOrName, cause)),
      )
      const file = yield* self.readFile(projectKeyOrName, ".positronic/project.json")
      const current = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)),
      )(file.content).pipe(Effect.mapError((cause) => ioError(projectKeyOrName, cause)))
      const next = { ...current, ...metadata }
      if (metadata.description === null) delete next.description
      if (metadata.operations === null) delete next.operations
      return yield* self.writeFile(projectKeyOrName, {
        relpath: ".positronic/project.json",
        content: JSON.stringify(next, null, 2) + "\n",
        expectedMtime: input.expectedMtime,
      })
    })
  }

  writeFile(
    projectKeyOrName: string,
    input: { relpath: string; content: string; expectedMtime: number },
  ): Effect.Effect<FileResponse, RegistryErrorOrFs, Requirements> {
    const self = this
    return Effect.gen(function* () {
      const projectRoot = yield* self.resolveKey(projectKeyOrName)
      const safeRel = yield* sanitizedRelpath(input.relpath)
      const { absolute, stat: currentStat } = yield* self.existingRegularFile(projectRoot, safeRel)
      const bytes = Buffer.byteLength(input.content, "utf8")
      if (bytes > Tree.MAX_FILE_BYTES) {
        return yield* new RegistryError({
          reason: "io",
          path: absolute,
          message: `write exceeds ${Tree.MAX_FILE_BYTES} bytes`,
        })
      }
      if (Number(currentStat.mtimeMs) !== input.expectedMtime) {
        return yield* new RegistryError({
          reason: "io",
          path: absolute,
          message: `mtime conflict: expected ${input.expectedMtime}, got ${Number(currentStat.mtimeMs)}`,
        })
      }
      // Structured capsule files have their own atomic writers and policy
      // validation. Do not bypass them through the generic file endpoint.
      if (safeRel === ".positronic/PROJECT.md") {
        yield* Capsule.updateInstructions({ projectRoot, instructions: input.content }).pipe(
          Effect.mapError((cause) => ioError(absolute, cause)),
        )
      } else if (safeRel === ".positronic/policy.json") {
        const policy = yield* Effect.tryPromise({
          try: async () => Schema.decodeUnknownSync(Schema.fromJsonString(Capsule.ProjectPolicy))(input.content),
          catch: (cause) =>
            new RegistryError({ reason: "io", path: absolute, message: `invalid policy: ${toMessage(cause)}` }),
        })
        const invalidPattern = policy.sensitivePaths && Capsule.validateSensitivePaths(policy.sensitivePaths)
        if (invalidPattern) {
          return yield* new RegistryError({ reason: "io", path: absolute, message: invalidPattern.message })
        }
        yield* Capsule.updatePolicy({ projectRoot, policy }).pipe(Effect.mapError((cause) => ioError(absolute, cause)))
      } else if (safeRel === ".positronic/project.json") {
        const record = Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown))
        const current = yield* self.readFile(projectKeyOrName, safeRel)
        const before = yield* Schema.decodeUnknownEffect(record)(current.content).pipe(
          Effect.mapError((cause) => ioError(absolute, cause)),
        )
        const next = yield* Schema.decodeUnknownEffect(record)(input.content).pipe(
          Effect.mapError((cause) => ioError(absolute, cause)),
        )
        const config = yield* Schema.decodeUnknownEffect(Capsule.ProjectConfig)(next).pipe(
          Effect.mapError((cause) => ioError(absolute, cause)),
        )
        yield* validateOperationPaths(projectRoot, config.operations)
        const protectedFields = (value: Record<string, unknown>) =>
          Object.fromEntries(
            Object.entries(value).filter(([key]) => !["displayName", "description", "operations"].includes(key)),
          )
        if (!isDeepStrictEqual(protectedFields(before), protectedFields(next))) {
          return yield* ioError(absolute, "only displayName, description and validated operations may be edited")
        }
        yield* self.writeRegularFileAtomically(absolute, input.content)
      } else {
        yield* self.writeRegularFileAtomically(absolute, input.content)
      }
      const finalStat = yield* Effect.tryPromise({
        try: async () => await lstat(absolute),
        catch: (cause) => new RegistryError({ reason: "io", path: absolute, message: toMessage(cause) }),
      })
      return {
        path: safeRel,
        content: input.content,
        size: Number(finalStat.size),
        mtime: Number(finalStat.mtimeMs),
      } satisfies FileResponse
    }).pipe(fileWrites.withPermits(1))
  }

  private existingRegularFile(
    projectRoot: string,
    safeRel: string,
  ): Effect.Effect<{ absolute: string; stat: Awaited<ReturnType<typeof lstat>> }, RegistryError> {
    const absolute = join(projectRoot, safeRel)
    return Effect.tryPromise({
      try: async () => {
        // `lstat(absolute)` alone does not detect `dir` in `dir/file` being
        // a symlink. Check every path component, then realpath the target as
        // a final confinement guard against races and platform edge cases.
        let current = projectRoot
        for (const segment of safeRel.split("/")) {
          current = join(current, segment)
          const entry = await lstat(current)
          if (entry.isSymbolicLink()) {
            throw new RegistryError({ reason: "outside-root", path: current, message: "symlink paths are rejected" })
          }
        }
        const stat = await lstat(absolute)
        if (!stat.isFile()) {
          throw new RegistryError({ reason: "not-found", path: absolute, message: "path is not a regular file" })
        }
        const [root, target] = await Promise.all([realpath(projectRoot), realpath(absolute)])
        const rel = relative(root, target)
        if (rel.startsWith("..") || isAbsolute(rel)) {
          throw new RegistryError({ reason: "outside-root", path: absolute, message: "path is outside project root" })
        }
        return { absolute, stat }
      },
      catch: (cause) =>
        cause instanceof RegistryError
          ? cause
          : new RegistryError({ reason: "not-found", path: absolute, message: toMessage(cause) }),
    })
  }

  private writeRegularFileAtomically(absolute: string, content: string): Effect.Effect<void, RegistryError> {
    const tmp = `${absolute}.${crypto.randomUUID()}.tmp`
    return Effect.gen(function* () {
      yield* Effect.tryPromise({
        try: async () => await fsWriteFile(tmp, content, "utf8"),
        catch: (cause) => new RegistryError({ reason: "io", path: tmp, message: toMessage(cause) }),
      }).pipe(
        Effect.tapError(() =>
          Effect.tryPromise({
            try: async () => {
              await Bun.file(tmp).delete()
            },
            catch: () => undefined,
          }).pipe(Effect.orElseSucceed(() => undefined)),
        ),
      )
      yield* Effect.tryPromise({
        try: async () => await rename(tmp, absolute),
        catch: (cause) => new RegistryError({ reason: "io", path: absolute, message: toMessage(cause) }),
      }).pipe(
        Effect.tapError(() =>
          Effect.tryPromise({
            try: async () => await Bun.file(tmp).delete(),
            catch: () => undefined,
          }).pipe(Effect.orElseSucceed(() => undefined)),
        ),
      )
    })
  }
}

function validateOperationPaths(
  projectRoot: string,
  operations: Capsule.ProjectOperations | undefined,
): Effect.Effect<void, RegistryError> {
  const image = operations?.image
  if (!image) return Effect.void
  const paths = [
    ...(image.dockerfile ? [{ value: image.dockerfile, kind: "file" as const }] : []),
    ...(image.context ? [{ value: image.context, kind: "directory" as const }] : []),
  ]
  return Effect.tryPromise({
    try: async () => {
      const root = await realpath(projectRoot)
      for (const path of paths) {
        let current = root
        let missing = false
        for (const [index, segment] of path.value.split("/").entries()) {
          if (segment !== ".") current = join(current, segment)
          let entry
          try {
            entry = await lstat(current)
          } catch (cause) {
            if (cause && typeof cause === "object" && "code" in cause && cause.code === "ENOENT") {
              missing = true
              break
            }
            throw cause
          }
          if (entry.isSymbolicLink()) {
            throw new RegistryError({ reason: "outside-root", path: current, message: "operation paths reject symlinks" })
          }
          if (index === path.value.split("/").length - 1 && (path.kind === "file" ? !entry.isFile() : !entry.isDirectory())) {
            throw new RegistryError({ reason: "io", path: current, message: `configured ${path.kind} has the wrong type` })
          }
        }
        if (!missing) {
          const target = await realpath(current)
          const rel = relative(root, target)
          if (rel.startsWith("..") || isAbsolute(rel)) {
            throw new RegistryError({ reason: "outside-root", path: current, message: "operation path escapes project root" })
          }
        }
      }
    },
    catch: (cause) =>
      cause instanceof RegistryError
        ? cause
        : new RegistryError({ reason: "io", path: projectRoot, message: toMessage(cause) }),
  })
}

function sanitizedRelpath(relpath: string): Effect.Effect<string, RegistryError> {
  return Effect.try({
    try: () => sanitizeRelpath(relpath),
    catch: (cause) =>
      cause instanceof RegistryError
        ? cause
        : new RegistryError({ reason: "outside-root", path: String(relpath), message: toMessage(cause) }),
  })
}

function sanitizeRelpath(relpath: string): string {
  if (typeof relpath !== "string") {
    throw new RegistryError({ reason: "outside-root", message: "relpath must be a string" })
  }
  if (relpath.length === 0 || relpath.includes("\0")) {
    throw new RegistryError({ reason: "outside-root", path: relpath, message: "invalid path" })
  }
  const normalized = relpath.replace(/\\/g, "/")
  if (normalized.startsWith("/") || /^[A-Za-z]:\//.test(normalized)) {
    throw new RegistryError({ reason: "outside-root", path: relpath, message: "absolute path rejected" })
  }
  const segments = normalized.split("/")
  if (segments.some((segment) => segment === "..")) {
    throw new RegistryError({ reason: "outside-root", path: relpath, message: "traversal rejected" })
  }
  if (segments.some((segment) => segment === "" && segments.length > 1)) {
    throw new RegistryError({ reason: "outside-root", path: relpath, message: "empty segment rejected" })
  }
  return segments.join("/")
}

export const make = (paths: Paths.PositronicPaths): RegistryImpl => new RegistryImpl(paths)

export const makeLayer = (paths: Paths.PositronicPaths): Layer.Layer<Service> => Layer.succeed(Service, make(paths))

export const layer: Layer.Layer<Service, never, FSUtil.Service> = makeLayer(Paths.resolvePositronicPaths())

export * as Registry from "./registry"
