import { Effect, Layer, Schema, Context } from "effect"
import { resolve, join } from "node:path"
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
   * Phase A of the `/projects clone` experience: deterministic. Phase
   * B (interactive) is driven by the `project-bootstrap` skill.
   *
   * Fail-closed by design: a non-zero `git clone` exit, an invalid
   * URL, or a pre-existing target directory yields `RegistryError`
   * / `CloneError` and **never** leaves a partial directory under
   * `$POSITRONIC_PROJECTS/Projects/<name>/`. The operator can
   * retry the clone or pick a different `--name`.
   *
   * @capability experimental.positronic.project.clone
   * @invoker operator
   * @input CloneInput {
   *   url,
   *   name?,                  // override URL-derived slug
   *   displayName?,
   *   instructions?,
   *   trust?,
   *   git?: { enabled?, commitInitial?, authorName?, authorEmail?, branch?, recurseSubmodules? },
   *   analyze?,               // default: true
   *   skipBootstrap?,         // mirrors --skip-bootstrap
   * }
   * @output ProjectSummary (inclui `git: boolean`; the cloned repo always has `.git/`)
   * @example const project = yield* registry.clone({ url: "https://github.com/anomalyco/opencode" })
   * @adr 0007
   */
  readonly clone: (input: Clone.CloneInput) => Effect.Effect<ProjectSummary, RegistryErrorOrFs, Requirements>
  /**
    * Read-only introspection of a freshly-cloned (or any) Positronic
    * project tree. Produces a `CloneAnalysis` used by the
    * `project-bootstrap` skill to pre-fill questions 5 (stack) and 6
    * (verify commands) when the slash was `/projects clone`.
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
      // git init is fail-open: missing binary or non-zero exit does
      // not abort the capsule. The outcome is reflected via
      // `summary.git` so the CLI and the project-bootstrap skill can
      // surface it to the operator.
      // `initGit` is fail-open (`Effect<_, never, FSUtil.Service>`); it
      // returns `{ initialized: false, committed: false, reason }` when
      // `git` is missing or any step fails, and never throws. The
      // outcome is reflected via `summary.git` so the CLI and the
      // project-bootstrap skill can surface it to the operator.
      yield* Git.initGit({ projectRoot: canonical, ...(input.git !== undefined ? { options: input.git } : {}) })
      return yield* self.summaryFor(canonical)
    })
  }

  clone(input: Clone.CloneInput): Effect.Effect<ProjectSummary, RegistryErrorOrFs, Requirements> {
    const self = this
    return Effect.gen(function* () {
      // Validate the URL at the entry point (mirrors Git.initGit).
      // `validateCloneInput` throws a CloneError on bad URLs; we
      // surface it verbatim because clone is fail-closed.
      const validation = yield* Effect.try({
        try: () => {
          Clone.validateCloneInput(input)
          return input
        },
        catch: (cause) =>
          cause instanceof Clone.CloneError
            ? cause
            : new Clone.CloneError({ reason: "invalid-url", message: String(cause) }),
      })
      input = validation

      const projectsRoot = Paths.projectsRoot(self.paths)
      const derived = Clone.deriveProjectNameFromUrl(input.url)
      const name = input.name ?? derived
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
      if (exists) {
        // Fail-closed: never touch a directory that pre-existed.
        return yield* new RegistryError({
          reason: "already-exists",
          path: canonical,
          message: `project already exists: ${canonical} (pick a different --name or remove it first)`,
        })
      }

      // 1) git clone (creates <canonical>/.git/ + working tree).
      // `cloneRepo` removes the partial directory on failure and
      // yields a `CloneError` that we surface verbatim.
      yield* Clone.cloneRepo({
        url: input.url,
        target: canonical,
        ...(input.git?.recurseSubmodules === true ? { recurseSubmodules: true } : {}),
        ...(typeof input.git?.branch === "string" && input.git.branch.length > 0
          ? { branch: input.git.branch }
          : {}),
      })

      // 2) Scaffold the capsule on top of the cloned tree. We do
      // **not** call `Git.initGit` here — `.git/` is already present
      // from the clone. The optional bootstrap commit is added in
      // step 3.
      yield* Capsule.createCapsule({
        projectRoot: canonical,
        options: {
          ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
          ...(input.instructions !== undefined ? { instructions: input.instructions } : {}),
          ...(input.trust !== undefined ? { policy: { trust: input.trust } } : {}),
        },
      }).pipe(Effect.mapError((cause) => ioError(canonical, cause)))

      // 2b) Only write our baseline `.gitignore` when upstream
      // didn't ship one. `Git.writeGitignore` checks `existsSafe`
      // internally and skips when the file is already present.
      // Skip both the .gitignore write and the bootstrap commit
      // when `git.enabled === false`.
      if (input.git?.enabled !== false) {
        yield* Git.writeGitignore({ projectRoot: canonical })
      }

      // 3) Optional bootstrap commit on top of upstream HEAD.
      if (input.git?.enabled !== false && input.git?.commitInitial === true) {
        yield* Git.commitBootstrap({
          projectRoot: canonical,
          authorName: input.git.authorName ?? Git.DEFAULT_AUTHOR_NAME,
          authorEmail: input.git.authorEmail ?? Git.DEFAULT_AUTHOR_EMAIL,
        }).pipe(Effect.ignore)
      }

      return yield* self.summaryFor(canonical)
    })
  }

  analyzeClone(input: { projectRoot: string }): Effect.Effect<Clone.CloneAnalysis, RegistryErrorOrFs, Requirements> {
    return Clone.analyzeClonedRepo(input).pipe(
      Effect.mapError((cause) => ioError(input.projectRoot, cause)),
    )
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
        yield* self.persistActiveProject(undefined)
        return []
      }
      const fs = yield* FSUtil.Service
      const exists = yield* fs.existsSafe(persisted)
      if (!exists) {
        yield* self.persistActiveProject(undefined)
        return []
      }
      const restored = yield* self.summaryFor(persisted).pipe(
        Effect.map((summary) => ({ ...summary, open: true })),
        Effect.catch(() => Effect.succeed(undefined)),
      )
      if (!restored) {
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
}

export const make = (paths: Paths.PositronicPaths): RegistryImpl => new RegistryImpl(paths)

export const makeLayer = (paths: Paths.PositronicPaths): Layer.Layer<Service> =>
  Layer.succeed(Service, make(paths))

export const layer: Layer.Layer<Service, never, FSUtil.Service> = makeLayer(Paths.resolvePositronicPaths())

export * as Registry from "./registry"
