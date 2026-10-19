import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises"
import { isAbsolute, join, resolve } from "node:path"
import type { Dirent } from "node:fs"
import { Context, Effect, Layer } from "effect"
import { makeGlobalNode } from "@opencode-ai/core/effect/app-node"
import { Paths } from "@positronic/projects"
import { WorkshopStore } from "./store"
import { globalSkillsRoot, projectSkillDirectory } from "./paths"
import { assertGlobalMutationAcknowledged, globalMutationPhrase } from "./protect"
import { validateSkillContent } from "./store"
import { WorkshopError } from "./schema"
import type {
  DeletedSkill,
  SkillDeleteInput,
  SkillEditInput,
  SkillFile,
  SkillListInput,
  SkillScope,
  SkillShowInput,
  SkillSummary,
} from "./schema"

export interface Interface {
  /**
   * Lists installed skills for one scope (`global` or `local`).
   *
   * - `global`: scans `$POSITRONIC_HOME/global-skills/` and the legacy
   *   `$POSITRONIC_HOME/skills/` root.
   * - `local`: scans `<projectPath>/.positronic/skills/`.
   *
   * Never mutates.
   *
   * @capability experimental.positronic.skill.list
   * @invoker operator-only
   * @input SkillListInput { scope: SkillScope, projectPath?: string }
   * @output readonly SkillSummary[]
   * @example const skills = yield* manage.list({ scope: "global" })
   * @adr 0018
   */
  readonly list: (input: SkillListInput) => Effect.Effect<readonly SkillSummary[], WorkshopError>

  /**
   * Reads one installed skill's full SKILL.md content plus metadata.
   *
   * @capability experimental.positronic.skill.show
   * @invoker operator-only
   * @input SkillShowInput { name, scope, projectPath? }
   * @output SkillFile
   * @example const skill = yield* manage.show({ name: "release-notes", scope: "global" })
   * @adr 0018
   */
  readonly show: (input: SkillShowInput) => Effect.Effect<SkillFile, WorkshopError>

  /**
   * Mutates an installed skill in place.
   *
   * - `scope: "local"` writes directly to `<projectPath>/.positronic/skills/<name>/SKILL.md`
   *   with an `expectedMtime` check.
   * - `scope: "global"` stages an `update` proposal through
   *   `SkillWorkshop.propose`. The asymmetric protection guard runs in
   *   the proposal layer as well.
   *
   * @capability experimental.positronic.skill.edit
   * @invoker operator-only
   * @input SkillEditInput { name, scope, projectPath?, content, expectedMtime, acknowledgeGlobal? }
   * @output SkillFile
   * @example const skill = yield* manage.edit({ name: "release-notes", scope: "local", projectPath, content, expectedMtime })
   * @adr 0018
   */
  readonly edit: (input: SkillEditInput) => Effect.Effect<SkillFile, WorkshopError>

  /**
   * Removes an installed skill.
   *
   * - `scope: "local"` removes the directory atomically.
   * - `scope: "global"` stages a `delete` proposal.
   *
   * @capability experimental.positronic.skill.delete
   * @invoker operator-only
   * @input SkillDeleteInput { name, scope, projectPath?, acknowledgeGlobal? }
   * @output DeletedSkill
   * @example const removed = yield* manage.delete({ name: "release-notes", scope: "global", acknowledgeGlobal: true })
   * @adr 0018
   */
  readonly delete: (input: SkillDeleteInput) => Effect.Effect<DeletedSkill, WorkshopError>

  /** Returns the exact phrase the operator must type to confirm a global mutation. */
  readonly phraseFor: (operation: "create" | "update" | "delete", name: string) => string
}

export class Service extends Context.Service<Service, Interface>()("@positronic/SkillManage") {}

export interface MakeOptions {
  readonly home: string
  readonly agentID: string
  readonly now?: () => Date
}

export const make = (paths: Paths.PositronicPaths, agentID: string): Interface => {
  const home = paths.home
  const store = new WorkshopStore({ home })
  const now = () => new Date()

  const listImpl = (
    scope: SkillScope,
    projectPath: string | undefined,
  ): Effect.Effect<readonly SkillSummary[], WorkshopError> =>
    Effect.gen(function* () {
      if (scope === "global") {
        const canonical = yield* scanGlobalSkills(join(home, "global-skills"))
        const legacy = yield* scanGlobalSkills(join(home, "skills"))
        const seen = new Set<string>()
        const merged: SkillSummary[] = []
        for (const entry of canonical) {
          if (seen.has(entry.name)) continue
          seen.add(entry.name)
          merged.push(entry)
        }
        for (const entry of legacy) {
          if (seen.has(entry.name)) continue
          seen.add(entry.name)
          merged.push(entry)
        }
        return merged.toSorted((left, right) => left.name.localeCompare(right.name))
      }
      if (!projectPath) {
        return yield* new WorkshopError({
          reason: "invalid-input",
          message: "local skill listings require projectPath",
        })
      }
      return yield* scanLocalSkills(projectPath)
    })

  const showImpl = (input: SkillShowInput): Effect.Effect<SkillFile, WorkshopError> =>
    Effect.gen(function* () {
      yield* validateSkillName(input.name)
      if (input.scope === "local" && !input.projectPath) {
        return yield* new WorkshopError({
          reason: "invalid-input",
          message: "local skill shows require projectPath",
        })
      }
      const canonical = directoryFor(input.scope, home, input.projectPath, input.name)
      // Local Skills live under <projectPath>/.positronic/skills/<name> —
      // that is intentionally outside `$POSITRONIC_HOME` because local
      // skills are project-scoped, not user-scoped. The asymmetric guard
      // only makes sense for the global scope; for local we require
      // `projectPath` and assert the directory resolves under it.
      if (input.scope === "global") {
        yield* assertWithinHome(canonical, home)
        const legacy = join(home, "skills", input.name)
        yield* assertWithinHome(legacy, home)
        const directory = (yield* directoryExists(canonical)) ? canonical : legacy
        const filePath = join(directory, "SKILL.md")
        const content = yield* readSkillFile(filePath, input.name, input.scope)
        const mtime = yield* statMTime(filePath)
        return {
          name: input.name,
          scope: input.scope,
          path: filePath,
          description: extractDescription(content),
          content,
          size: Buffer.byteLength(content, "utf8"),
          mtime,
        }
      } else {
        yield* assertWithinParent(canonical, input.projectPath!)
      }
      const filePath = join(canonical, "SKILL.md")
      const content = yield* readSkillFile(filePath, input.name, input.scope)
      const mtime = yield* statMTime(filePath)
      return {
        name: input.name,
        scope: input.scope,
        path: filePath,
        description: extractDescription(content),
        content,
        size: Buffer.byteLength(content, "utf8"),
        mtime,
      }
    })

  const editImpl = (input: SkillEditInput): Effect.Effect<SkillFile, WorkshopError> =>
    Effect.gen(function* () {
      yield* validateSkillName(input.name)
      if (input.scope === "local") {
        if (!input.projectPath) {
          return yield* new WorkshopError({
            reason: "invalid-input",
            message: "local skill edits require projectPath",
          })
        }
        yield* validateSkillContent(input.name, input.content)
        const directory = projectSkillDirectory(input.projectPath, input.name)
        const filePath = join(directory, "SKILL.md")
        const current = yield* statMTime(filePath).pipe(
          Effect.mapError((error) =>
            error.reason === "io" && (error.message ?? "").includes("ENOENT")
              ? new WorkshopError({
                  reason: "missing",
                  path: filePath,
                  message: `skill ${input.name} not found at local destination`,
                })
              : error,
          ),
        )
        if (!mtimeMatches(current, input.expectedMtime)) {
          return yield* new WorkshopError({
            reason: "conflict",
            path: filePath,
            message: `local skill mtime ${current} does not match expectedMtime ${input.expectedMtime}`,
          })
        }
        yield* Effect.tryPromise({
          try: () => mkdir(directory, { recursive: true, mode: 0o700 }),
          catch: (cause) => new WorkshopError({ reason: "io", path: directory, message: messageOf(cause) }),
        })
        yield* Effect.tryPromise({
          try: () => writeFile(filePath, input.content, { encoding: "utf8", mode: 0o600 }),
          catch: (cause) => new WorkshopError({ reason: "io", path: filePath, message: messageOf(cause) }),
        })
        const after = yield* statMTime(filePath)
        return {
          name: input.name,
          scope: "local",
          path: filePath,
          description: extractDescription(input.content),
          content: input.content,
          size: Buffer.byteLength(input.content, "utf8"),
          mtime: after,
        }
      }
      yield* assertGlobalMutationAcknowledged("global", input.acknowledgeGlobal)
      const current = yield* showImpl({ name: input.name, scope: "global" })
      yield* validateSkillContent(input.name, input.content)
      // The legacy `$POSITRONIC_HOME/skills` root is read-only compatibility
      // input. Editing a legacy skill stages a create into the canonical root,
      // which then takes precedence during discovery without mutating legacy.
      const canonicalFile = join(globalSkillsRoot(home), input.name, "SKILL.md")
      const operation = current.path === canonicalFile ? "update" : "create"
      const proposal = yield* store.propose({
        agentID,
        name: input.name,
        content: input.content,
        operation,
        scope: "global",
        ...(input.acknowledgeGlobal ? { acknowledgeGlobal: true } : {}),
      } as Parameters<typeof store.propose>[0])
      return {
        name: input.name,
        scope: "global",
        path: join(globalSkillsRoot(home), input.name, "SKILL.md"),
        description: extractDescription(input.content),
        content: input.content,
        size: Buffer.byteLength(input.content, "utf8"),
        mtime: now().getTime(),
        __proposal: proposal.id,
      } as unknown as SkillFile
    })

  const deleteImpl = (input: SkillDeleteInput): Effect.Effect<DeletedSkill, WorkshopError> =>
    Effect.gen(function* () {
      yield* validateSkillName(input.name)
      if (input.scope === "local") {
        if (!input.projectPath) {
          return yield* new WorkshopError({
            reason: "invalid-input",
            message: "local skill deletes require projectPath",
          })
        }
        const directory = projectSkillDirectory(input.projectPath, input.name)
        const exists = yield* directoryExists(directory)
        if (!exists) {
          return yield* new WorkshopError({
            reason: "missing",
            path: directory,
            message: `local skill ${input.name} does not exist`,
          })
        }
        yield* Effect.tryPromise({
          try: () => rm(directory, { recursive: true, force: true }),
          catch: (cause) => new WorkshopError({ reason: "io", path: directory, message: messageOf(cause) }),
        })
        return {
          name: input.name,
          scope: "local",
          path: directory,
          deletedAt: now().toISOString(),
        }
      }
      yield* assertGlobalMutationAcknowledged("global", input.acknowledgeGlobal)
      const existing = yield* showImpl({ name: input.name, scope: "global" })
      const canonicalFile = join(globalSkillsRoot(home), input.name, "SKILL.md")
      if (existing.path !== canonicalFile) {
        return yield* new WorkshopError({
          reason: "conflict",
          path: existing.path,
          message: `legacy global skill ${input.name} is read-only; publish it under global-skills before deleting it`,
        })
      }
      const proposal = yield* store.propose({
        agentID,
        name: input.name,
        content: existing.content,
        operation: "delete",
        scope: "global",
        ...(input.acknowledgeGlobal ? { acknowledgeGlobal: true } : {}),
      } as Parameters<typeof store.propose>[0])
      return {
        name: input.name,
        scope: "global",
        path: join(globalSkillsRoot(home), input.name),
        deletedAt: now().toISOString(),
        __proposal: proposal.id,
      } as unknown as DeletedSkill
    })

  return {
    list: (input) => listImpl(input.scope, input.projectPath),
    show: showImpl,
    edit: editImpl,
    delete: deleteImpl,
    phraseFor: globalMutationPhrase,
  }
}

export const makeLayer = (paths: Paths.PositronicPaths, agentID: string): Layer.Layer<Service> =>
  Layer.succeed(Service, make(paths, agentID))

export const node = makeGlobalNode({
  service: Service,
  layer: Layer.succeed(Service, make(Paths.resolvePositronicPaths(), "operator")) as Layer.Layer<Service, never, never>,
  deps: [],
})

// --- helpers ----------------------------------------------------------------

function directoryFor(scope: SkillScope, home: string, projectPath: string | undefined, name: string): string {
  if (scope === "global") return join(home, "global-skills", name)
  if (!projectPath) throw new WorkshopError({ reason: "invalid-input", message: "projectPath is required for local skills" })
  return join(projectPath, ".positronic", "skills", name)
}

function assertWithinHome(path: string, root: string): Effect.Effect<void, WorkshopError> {
  if (!isAbsolute(path)) {
    return Effect.fail(new WorkshopError({ reason: "invalid-input", path, message: "path must be absolute" }))
  }
  const resolvedRoot = resolve(root)
  const resolvedPath = resolve(path)
  const prefix = resolvedRoot.endsWith("/") ? resolvedRoot : `${resolvedRoot}/`
  if (resolvedPath === resolvedRoot) {
    return Effect.fail(
      new WorkshopError({ reason: "invalid-input", path, message: "path resolves to the scope root, not a skill" }),
    )
  }
  if (!resolvedPath.startsWith(prefix)) {
    return Effect.fail(
      new WorkshopError({ reason: "invalid-input", path, message: "path escapes the allowed scope" }),
    )
  }
  return Effect.void
}

/**
 * Mirror of {@link assertWithinHome} for local skills: the resolved
 * `path` must live under `parent` (the project root). Stops `name`
 * from being used to escape the project capsule via `..`.
 */
function assertWithinParent(path: string, parent: string): Effect.Effect<void, WorkshopError> {
  if (!isAbsolute(path) || !isAbsolute(parent)) {
    return Effect.fail(new WorkshopError({ reason: "invalid-input", path, message: "path must be absolute" }))
  }
  const resolvedParent = resolve(parent)
  const resolvedPath = resolve(path)
  const prefix = resolvedParent.endsWith("/") ? resolvedParent : `${resolvedParent}/`
  if (resolvedPath === resolvedParent) {
    return Effect.fail(
      new WorkshopError({ reason: "invalid-input", path, message: "path resolves to the project root, not a skill" }),
    )
  }
  if (!resolvedPath.startsWith(prefix)) {
    return Effect.fail(
      new WorkshopError({ reason: "invalid-input", path, message: "path escapes the project capsule" }),
    )
  }
  return Effect.void
}

function scanGlobalSkills(root: string): Effect.Effect<readonly SkillSummary[], WorkshopError> {
  return Effect.gen(function* () {
    const entries = yield* readDirectoryEntries(root)
    const dirs = entries.filter((entry) => entry.isDirectory())
    const summaries: SkillSummary[] = []
    for (const entry of dirs) {
      const summary = yield* readSummary(root, entry.name, "global")
      summaries.push(summary)
    }
    return summaries
  })
}

function scanLocalSkills(projectPath: string): Effect.Effect<readonly SkillSummary[], WorkshopError> {
  const root = join(projectPath, ".positronic", "skills")
  return Effect.gen(function* () {
    const entries = yield* readDirectoryEntries(root)
    const dirs = entries.filter((entry) => entry.isDirectory())
    const summaries: SkillSummary[] = []
    for (const entry of dirs) {
      const summary = yield* readSummary(root, entry.name, "local")
      summaries.push(summary)
    }
    return summaries
  })
}

function readSummary(root: string, name: string, scope: SkillScope): Effect.Effect<SkillSummary, WorkshopError> {
  const filePath = join(root, name, "SKILL.md")
  return Effect.gen(function* () {
    const content = yield* readSkillFile(filePath, name, scope)
    const mtime = yield* statMTime(filePath)
    return {
      name,
      scope,
      path: filePath,
      description: extractDescription(content),
      size: Buffer.byteLength(content, "utf8"),
      mtime,
    }
  })
}

function readSkillFile(path: string, name: string, scope: SkillScope): Effect.Effect<string, WorkshopError> {
  return Effect.tryPromise({
    try: () => readFile(path, "utf8"),
    catch: (cause) => {
      const code = (cause as { code?: string }).code
      if (code === "ENOENT") {
        return new WorkshopError({
          reason: "missing",
          path,
          message: `skill ${name} not found at ${scope}`,
        })
      }
      return new WorkshopError({ reason: "io", path, message: messageOf(cause) })
    },
  }).pipe(Effect.flatMap((content) => validateSkillContent(name, content)))
}

function statMTime(path: string): Effect.Effect<number, WorkshopError> {
  return Effect.tryPromise({
    try: () => stat(path).then((details) => details.mtimeMs),
    catch: (cause) => {
      const code = (cause as { code?: string }).code
      if (code === "ENOENT") {
        return new WorkshopError({ reason: "missing", path, message: "file not found" })
      }
      return new WorkshopError({ reason: "io", path, message: messageOf(cause) })
    },
  })
}

function directoryExists(path: string): Effect.Effect<boolean, WorkshopError> {
  return Effect.tryPromise({
    try: async () => {
      await stat(path)
      return true
    },
    catch: (cause) => {
      if ((cause as { code?: string }).code === "ENOENT") {
        return new WorkshopError({ reason: "missing", path, message: "directory not found" })
      }
      return new WorkshopError({ reason: "io", path, message: messageOf(cause) })
    },
  }).pipe(Effect.catch((error) => (error.reason === "missing" ? Effect.succeed(false) : Effect.fail(error))))
}

function readDirectoryEntries(path: string): Effect.Effect<readonly Dirent[], WorkshopError> {
  return Effect.tryPromise({
    try: () => readdir(path, { withFileTypes: true }),
    catch: (cause) => {
      const code = (cause as { code?: string }).code
      if (code === "ENOENT") {
        return new WorkshopError({ reason: "missing", path, message: "directory not found" })
      }
      return new WorkshopError({ reason: "io", path, message: messageOf(cause) })
    },
  }).pipe(Effect.catch((error) => (error.reason === "missing" ? Effect.succeed([] as Dirent[]) : Effect.fail(error))))
}

function validateSkillName(name: string): Effect.Effect<string, WorkshopError> {
  return Effect.try({
    try: () => {
      if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(name)) throw new Error("skill name must be a lowercase slug up to 63 characters")
      return name
    },
    catch: (cause) => new WorkshopError({ reason: "invalid-input", message: messageOf(cause) }),
  })
}

function extractDescription(content: string): string | undefined {
  const frontmatter = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---/.exec(content)
  if (!frontmatter?.[1]) return undefined
  const match = /^description:[ \t]*(?:"([^"\r\n]*)"|'([^'\r\n]*)'|([^\r\n]+))[ \t]*(?:#.*)?$/m.exec(frontmatter[1])
  if (!match) return undefined
  const value = (match[1] ?? match[2] ?? match[3] ?? "").trim()
  return value || undefined
}

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

/**
 * Compare two mtimes, accepting a 1ms drift so the integer `mtimeMs`
 * returned by `stat()` (already an integer in practice) does not trip
 * the equality check after a round-trip through JSON. The check is
 * intentionally tight: a real concurrent edit shifts the value well
 * beyond the 1ms tolerance.
 */
function mtimeMatches(current: number, expected: number): boolean {
  return Math.abs(current - expected) < 1
}
