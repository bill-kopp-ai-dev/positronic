import { Effect, Layer, Schema, Context } from "effect"
import { resolve, join, relative, sep } from "node:path"
import { lstat, realpath } from "node:fs/promises"
import { FSUtil } from "@opencode-ai/core/fs-util"
import * as Capsule from "./capsule"
import * as Clone from "./clone"
import * as Paths from "./paths"
import * as State from "./state"
import * as Git from "./git"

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
})
export interface ProjectSummary extends Schema.Schema.Type<typeof ProjectSummary> {}

export const ProjectListItem = Schema.Struct({
  summary: Schema.optional(ProjectSummary),
  issue: Schema.optional(Schema.String),
  projectRoot: Schema.String,
})
export interface ProjectListItem extends Schema.Schema.Type<typeof ProjectListItem> {}

export const TreeNode = Schema.Struct({
  path: Schema.String,
  type: Schema.Literals(["dir", "file"]),
  size: Schema.Number,
  mtime: Schema.Number,
  sensitive: Schema.Boolean,
})
export interface TreeNode extends Schema.Schema.Type<typeof TreeNode> {}

export const TreeResult = Schema.Struct({
  projectRoot: Schema.String,
  depth: Schema.Number,
  nodes: Schema.Array(TreeNode),
  truncated: Schema.Boolean,
})
export interface TreeResult extends Schema.Schema.Type<typeof TreeResult> {}

export interface TreeOptions {
  readonly depth?: number
  readonly includeHidden?: boolean
  readonly includeIgnored?: boolean
}

const DEFAULT_DEPTH = 2
const MAX_DEPTH = 8
const HARD_EXCLUDES = [".git", "node_modules", ".positronic/journal"]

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
  readonly git?: Git.GitInitOptions
}

export type Requirements = FSUtil.Service

export type RegistryErrorOrFs = RegistryError | Clone.CloneError | FSUtil.Error | string

export interface Interface {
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
    * Read-only introspection of a freshly-cloned (or any) Positronic
    * project tree. Produces a `CloneAnalysis` used by the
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
  readonly analyzeClone: (input: { projectRoot: string }) => Effect.Effect<Clone.CloneAnalysis, RegistryErrorOrFs, Requirements>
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
  readonly isOpen: (projectKeyOrName: string) => Effect.Effect<boolean, RegistryErrorOrFs, Requirements>
  readonly opened: () => Effect.Effect<readonly ProjectSummary[]>
  readonly restore: () => Effect.Effect<readonly ProjectSummary[], never, Requirements>
  readonly resolveKey: (projectKeyOrName: string) => Effect.Effect<string, RegistryErrorOrFs, Requirements>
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
   */
  readonly tree: (
    projectKeyOrName: string,
    options?: TreeOptions,
  ) => Effect.Effect<TreeResult, RegistryErrorOrFs, Requirements>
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

  constructor(paths: Paths.PositronicPaths) {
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

  info(projectKeyOrName: string): Effect.Effect<ProjectSummary, RegistryErrorOrFs, Requirements> {
    const self = this
    return Effect.gen(function* () {
      const resolved = yield* self.resolveKey(projectKeyOrName)
      const summary = yield* self.summaryFor(resolved)
      return { ...summary, open: self.openedProjects.has(resolved) }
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
      yield* Capsule.createCapsule({
        projectRoot: canonical,
        options: {
          ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
          ...(input.instructions !== undefined ? { instructions: input.instructions } : {}),
          ...(input.trust !== undefined ? { policy: { trust: input.trust } } : {}),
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
    // `analyzeClonedRepo` is total (`Effect<_, never, FSUtil.Service>`):
    // every code path returns a `CloneAnalysis` even when the tree
    // looks nothing like any known stack or the repo is corrupt.
    // We expose this method as `Effect<_, RegistryErrorOrFs, _>` so
    // callers stay symmetric with the other capability methods.
    return Clone.analyzeClonedRepo(input)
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

  restore(): Effect.Effect<readonly ProjectSummary[], never, Requirements> {
    const self = this
    return Effect.gen(function* () {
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
      return self.openedProjects.has(resolved)
    })
  }

  opened(): Effect.Effect<readonly ProjectSummary[]> {
    return Effect.sync(() => Array.from(this.openedProjects.values()))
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
        const list = yield* self.list()
        const match = list.find((item) => item.summary?.projectKey === projectKeyOrName)
        if (!match) {
          return yield* new RegistryError({
            reason: "not-found",
            message: `no project matches key ${projectKeyOrName}`,
          })
        }
        return match.projectRoot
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
      const base = {
        name,
        displayName: capsule.config.displayName,
        projectKey: Paths.projectKeyForPath(projectRoot),
        projectRoot,
        createdAt: capsule.config.createdAt,
        trust: capsule.policy.trust ?? "default",
        open: self.openedProjects.has(projectRoot),
        git,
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
      catch: (cause) =>
        cause instanceof RegistryError ? cause : ioError(projectRoot, cause),
    })
  }

  tree(
    projectKeyOrName: string,
    options?: TreeOptions,
  ): Effect.Effect<TreeResult, RegistryErrorOrFs, Requirements> {
    const depth = clampDepth(options?.depth ?? DEFAULT_DEPTH)
    const includeHidden = options?.includeHidden ?? false
    const includeIgnored = options?.includeIgnored ?? false
    const self = this
    return Effect.gen(function* () {
      const fs = yield* FSUtil.Service
      const projectRoot = yield* self.resolveKey(projectKeyOrName)
      const exists = yield* fs.existsSafe(projectRoot)
      if (!exists) {
        return yield* new RegistryError({
          reason: "not-found",
          path: projectRoot,
          message: "project root does not exist",
        })
      }
      const projectStat = yield* Effect.tryPromise({
        try: async () => await lstat(projectRoot),
        catch: (cause) => ioError(projectRoot, cause),
      })
      const sensitivePaths = yield* self.sensitivePathsFor(projectRoot)
      const nodes: TreeNode[] = []
      let truncated = false
      const walk = (
        absoluteDir: string,
        depthRemaining: number,
      ): Effect.Effect<void, RegistryErrorOrFs, Requirements> =>
        Effect.gen(function* () {
          const entries = yield* fs.readDirectoryEntries(absoluteDir)
          for (const entry of entries) {
            if (entry.name.startsWith(".") && !includeHidden) continue
            if (HARD_EXCLUDES.includes(entry.name)) continue
            const childAbsolute = join(absoluteDir, entry.name)
            const statResult = yield* Effect.tryPromise({
              try: async () => await lstat(childAbsolute),
              catch: () => undefined as unknown as Error,
            }).pipe(Effect.orElseSucceed(() => undefined as Awaited<ReturnType<typeof lstat>> | undefined))
            const stat = statResult
            if (!stat) continue
            const relPath = relative(projectRoot, childAbsolute).split(sep).join("/")
            const mtimeMs = Number(stat.mtimeMs)
            const sizeBytes = Number(stat.size)
            if (stat.isDirectory() && !stat.isSymbolicLink()) {
              nodes.push({
                path: relPath,
                type: "dir",
                size: 0,
                mtime: mtimeMs,
                sensitive: isSensitive(sensitivePaths, relPath),
              })
              if (depthRemaining > 1) {
                yield* walk(childAbsolute, depthRemaining - 1)
              } else {
                truncated = true
              }
            } else if (stat.isFile()) {
              nodes.push({
                path: relPath,
                type: "file",
                size: sizeBytes,
                mtime: mtimeMs,
                sensitive: isSensitive(sensitivePaths, relPath),
              })
            }
          }
        })
      nodes.push({
        path: ".",
        type: "dir",
        size: 0,
        mtime: projectStat.mtimeMs,
        sensitive: false,
      })
      yield* walk(projectRoot, depth)
      return { projectRoot, depth, nodes, truncated } satisfies TreeResult
    })
  }

  private sensitivePathsFor(projectRoot: string): Effect.Effect<readonly string[], never, Requirements> {
    return Capsule.readCapsule(projectRoot).pipe(
      Effect.map((capsule) => (capsule.policy.rules ?? []).map((rule) => rule.pattern)),
      Effect.catch(() => Effect.succeed([] as readonly string[])),
    )
  }
}

function clampDepth(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_DEPTH
  if (value < 1) return 1
  if (value > MAX_DEPTH) return MAX_DEPTH
  return Math.floor(value)
}

function isSensitive(patterns: readonly string[], relPath: string): boolean {
  for (const pattern of patterns) {
    if (matchGlob(pattern, relPath)) return true
  }
  return false
}

function matchGlob(pattern: string, value: string): boolean {
  // Minimal glob matcher for the `sensitivePaths` entries:
  //   * matches any sequence within a single segment
  //   ** matches across segments
  if (pattern === value) return true
  const regex = pattern
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*\*/g, "::DOUBLESTAR::")
    .replace(/\*/g, "[^/]*")
    .replace(/::DOUBLESTAR::/g, ".*")
  return new RegExp(`^${regex}$`).test(value)
}

export const make = (paths: Paths.PositronicPaths): RegistryImpl => new RegistryImpl(paths)

export const makeLayer = (paths: Paths.PositronicPaths): Layer.Layer<Service> =>
  Layer.succeed(Service, make(paths))

export const layer: Layer.Layer<Service, never, FSUtil.Service> = makeLayer(Paths.resolvePositronicPaths())

export * as Registry from "./registry"
