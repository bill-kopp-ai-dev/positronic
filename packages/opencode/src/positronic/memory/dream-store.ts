import { mkdir, rename, writeFile, copyFile } from "node:fs/promises"
import { join } from "node:path"
import { hostname } from "node:os"
import { Effect, Schema } from "effect"
import { MemoryGraph } from "@positronic/memory-graphify"
import { withLock } from "@positronic/memory-graphify/lock"

export const Analysis = Schema.Struct({
  model: Schema.optional(Schema.String),
  tokens: Schema.optional(Schema.Number),
  cost: Schema.optional(Schema.Number),
  durationMs: Schema.optional(Schema.Number),
  summary: Schema.String,
  entities: Schema.Array(Schema.String),
  frictions: Schema.Array(Schema.String),
  fallback: Schema.optional(Schema.String),
  truncated: Schema.optional(Schema.Boolean),
}).annotate({ identifier: "PositronicDreamAnalysis" })
export type Analysis = Schema.Schema.Type<typeof Analysis>
const Write = Schema.Struct({
  node: MemoryGraph.MemoryNode,
  expectedRevision: Schema.optional(Schema.String),
  applied: Schema.Boolean,
  skipped: Schema.optional(Schema.String),
})
const Ledger = Schema.Struct({
  updatedAt: Schema.optional(Schema.Number),
  sessionID: Schema.String,
  revision: Schema.String,
  analysis: Analysis,
  writes: Schema.Array(Write),
  committed: Schema.Boolean,
})
export type Ledger = Schema.Schema.Type<typeof Ledger>
export const Run = Schema.Struct({
  analysisCalls: Schema.optional(Schema.Number),
  unmeteredAnalyses: Schema.optional(Schema.Number),
  tokens: Schema.optional(Schema.Number),
  cost: Schema.optional(Schema.Number),
  eligibleInspected: Schema.optional(Schema.Number),
  inputTruncated: Schema.optional(Schema.Number),
  id: Schema.String,
  projectKey: Schema.String,
  directory: Schema.String,
  force: Schema.Boolean,
  operator: Schema.optional(Schema.Boolean),
  idempotencyKey: Schema.optional(Schema.String),
  pid: Schema.Number,
  host: Schema.String,
  state: Schema.Literals(["queued", "running", "success", "partial", "failed", "cancelled"]),
  createdAt: Schema.String,
  finishedAt: Schema.optional(Schema.String),
  degraded: Schema.Boolean,
  sessions: Schema.Number,
  writes: Schema.Number,
  fallback: Schema.Number,
  skipped: Schema.Number,
  proposalFailures: Schema.Number,
  error: Schema.optional(Schema.String),
  ledgers: Schema.Array(Ledger),
}).annotate({ identifier: "PositronicDreamRun" })
export type Run = Schema.Schema.Type<typeof Run>
export const Suggestion = Schema.Struct({
  auditFailed: Schema.optional(Schema.Boolean),
  id: Schema.String,
  entity: Schema.String,
  revision: Schema.String,
  status: Schema.Literals(["pending", "accepting", "accepted", "rejected"]),
  sources: Schema.Array(Schema.Struct({ ref: MemoryGraph.MemoryRef, revision: Schema.String })),
  content: Schema.optional(Schema.String),
  globalRevision: Schema.optional(Schema.String),
}).annotate({ identifier: "PositronicDreamSuggestion" })
export type Suggestion = Schema.Schema.Type<typeof Suggestion>
const Project = Schema.Struct({
  checkpoints: Schema.Record(Schema.String, Schema.String),
  legacy: Schema.Array(Schema.String),
  ledgers: Schema.Record(Schema.String, Ledger),
  signals: Schema.Record(Schema.String, Schema.String),
  proposals: Schema.Record(Schema.String, Schema.Struct({ key: Schema.String, evidence: Schema.Array(Schema.String) })),
})
export type Project = Schema.Schema.Type<typeof Project>
const State = Schema.Struct({
  schemaVersion: Schema.Literal(2),
  legacySessions: Schema.Number,
  legacySignals: Schema.Number,
  legacySuggestions: Schema.Array(Schema.String),
  projects: Schema.Record(Schema.String, Project),
  runs: Schema.Array(Run),
  suggestions: Schema.Array(Suggestion),
  suppressions: Schema.Array(
    Schema.Struct({
      pending: Schema.optional(Schema.Boolean),
      ref: MemoryGraph.MemoryRef,
      revision: Schema.String,
      createdAt: Schema.String,
    }),
  ),
})
export type State = Schema.Schema.Type<typeof State>
const empty = (): State => ({
  schemaVersion: 2,
  projects: {},
  runs: [],
  suggestions: [],
  suppressions: [],
  legacySessions: 0,
  legacySignals: 0,
  legacySuggestions: [],
})
export const emptyProject = (): Project => ({ checkpoints: {}, legacy: [], ledgers: {}, signals: {}, proposals: {} })
const fail = () =>
  new MemoryGraph.MemoryGraphError({
    reason: "io",
    message: "Dream state is corrupt or unavailable; original files preserved",
  })
export class DreamStore {
  readonly root: string
  constructor(home: string) {
    this.root = join(home, "dream")
  }
  read(): Effect.Effect<State, MemoryGraph.MemoryGraphError> {
    const path = join(this.root, "state-v2.json")
    return Effect.tryPromise({
      try: async () => {
        if (await Bun.file(path).exists()) return Bun.file(path).json()
        const legacyPath = join(this.root, "status.json")
        if (!(await Bun.file(legacyPath).exists())) return empty()
        const legacy = (await Bun.file(legacyPath).json()) as {
          schemaVersion: number
          sessionsConsolidated: number
          workshopSignals: number
          globalSuggestions: string[]
        }
        if (
          legacy.schemaVersion !== 1 ||
          !Number.isFinite(legacy.sessionsConsolidated) ||
          !Number.isFinite(legacy.workshopSignals) ||
          !Array.isArray(legacy.globalSuggestions) ||
          legacy.globalSuggestions.some((value) => typeof value !== "string")
        )
          throw new Error("corrupt legacy Dream status")
        if (!(await Bun.file(`${legacyPath}.v1.bak`).exists())) await copyFile(legacyPath, `${legacyPath}.v1.bak`)
        return {
          ...empty(),
          legacySessions: legacy.sessionsConsolidated,
          legacySignals: legacy.workshopSignals,
          legacySuggestions: legacy.globalSuggestions,
        }
      },
      catch: fail,
    }).pipe(Effect.flatMap((value) => Schema.decodeUnknownEffect(State)(value).pipe(Effect.mapError(fail))))
  }
  change<A>(update: (state: State) => { state: State; value: A }): Effect.Effect<A, MemoryGraph.MemoryGraphError> {
    const self = this
    return withLock(
      this.root,
      ".state.lock",
      Effect.gen(function* () {
        const previous = yield* self.read()
        const result = yield* Effect.try({
          try: () => update(previous),
          catch: (cause) => (cause instanceof MemoryGraph.MemoryGraphError ? cause : fail()),
        })
        yield* self.write(result.state)
        return result.value
      }),
    )
  }

  write(state: State): Effect.Effect<void, MemoryGraph.MemoryGraphError> {
    const path = join(this.root, "state-v2.json")
    return Effect.tryPromise({
      try: async () => {
        await mkdir(this.root, { recursive: true, mode: 0o700 })
        const temp = `${path}.${crypto.randomUUID()}.tmp`
        await writeFile(temp, JSON.stringify(state), { mode: 0o600 })
        await rename(temp, path)
      },
      catch: fail,
    })
  }
  migrate(projectKey: string) {
    const self = this
    return Effect.gen(function* () {
      const path = join(self.root, "projects", `${projectKey}.json`)
      const legacy = yield* Effect.tryPromise({
        try: async () => {
          if (!(await Bun.file(path).exists())) return [] as string[]
          const value = (await Bun.file(path).json()) as { schemaVersion: number; processedSessionIDs: string[] }
          if (
            value.schemaVersion !== 1 ||
            !Array.isArray(value.processedSessionIDs) ||
            value.processedSessionIDs.some((id) => typeof id !== "string")
          )
            throw new Error("corrupt legacy Dream checkpoint")
          if (!(await Bun.file(`${path}.v1.bak`).exists())) await copyFile(path, `${path}.v1.bak`)
          return value.processedSessionIDs
        },
        catch: fail,
      })
      yield* self.change((state) => ({
        state: {
          ...state,
          projects: { ...state.projects, [projectKey]: state.projects[projectKey] ?? { ...emptyProject(), legacy } },
        },
        value: undefined,
      }))
    })
  }
  submit(projectKey: string, directory: string, force = false, idempotencyKey?: string, operator = false) {
    return this.change((state) => {
      if (idempotencyKey !== undefined && (!idempotencyKey.trim() || idempotencyKey.length > 256))
        throw new MemoryGraph.MemoryGraphError({
          reason: "invalid-input",
          message: "run idempotency key must have 1 to 256 characters",
        })
      const repeated = idempotencyKey && state.runs.find((run) => run.idempotencyKey === idempotencyKey)
      if (repeated) {
        if (repeated.projectKey !== projectKey || repeated.force !== force || !!repeated.operator !== operator)
          throw new MemoryGraph.MemoryGraphError({ reason: "conflict", message: "run key has different parameters" })
        return { state, value: repeated }
      }
      const runs = state.runs.map((run): Run => {
        if (!["queued", "running"].includes(run.state)) return run
        const dead =
          run.host === hostname() &&
          Effect.runSync(
            Effect.try({
              try: () => {
                process.kill(run.pid, 0)
                return false
              },
              catch: (cause) => !!cause && typeof cause === "object" && "code" in cause && cause.code === "ESRCH",
            }).pipe(Effect.catch((dead) => Effect.succeed(dead))),
          )
        if (dead)
          return {
            ...run,
            state: "cancelled",
            finishedAt: new Date().toISOString(),
            error: "abandoned owner recovered",
          }
        throw new MemoryGraph.MemoryGraphError({ reason: "busy", message: "Dream already has queued or running work" })
      })
      const run: Run = {
        id: crypto.randomUUID(),
        projectKey,
        directory,
        force,
        operator,
        idempotencyKey,
        pid: process.pid,
        host: hostname(),
        state: "queued",
        createdAt: new Date().toISOString(),
        degraded: false,
        sessions: 0,
        writes: 0,
        fallback: 0,
        skipped: 0,
        proposalFailures: 0,
        ledgers: [],
      }
      return { state: { ...state, runs: [...runs, run] }, value: run }
    })
  }
  updateRun(run: Run, historyLimit = 100) {
    return this.change((state) => {
      const runs = state.runs.map((item) => (item.id === run.id ? run : item))
      const completed = runs
        .filter((item) => item.projectKey === run.projectKey && !["queued", "running"].includes(item.state))
        .slice(-historyLimit)
        .map((item) => item.id)
      return {
        state: {
          ...state,
          runs: runs.filter(
            (item) =>
              item.projectKey !== run.projectKey ||
              ["queued", "running"].includes(item.state) ||
              completed.includes(item.id),
          ),
        },
        value: undefined,
      }
    })
  }
}

export * as DreamStorage from "./dream-store"
