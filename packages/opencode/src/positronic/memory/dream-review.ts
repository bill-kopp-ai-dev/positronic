import { appendFile, mkdir } from "node:fs/promises"
import { join } from "node:path"
import { Context, Effect, Layer } from "effect"
import { makeGlobalNode } from "@opencode-ai/core/effect/app-node"
import { MemoryGraph } from "@positronic/memory-graphify"
import { Projects } from "@positronic/projects"
import { withLock } from "@positronic/memory-graphify/lock"
import { Dream } from "@/dream"
import { DreamStore, type Suggestion, type Run } from "./dream-store"
import { MemoryAccess, type Actor } from "./access"
import { MemoryRuntime } from "./runtime"
export interface Interface {
  /**
   * Reads one durable run with its ledger after project read and Dream status authorization.
   * @capability experimental.positronic.dream.run.get
   * @invoker operator
   * @input runID, Actor
   * @output Run
   * @example yield* review.get(runID, operator)
   * @adr 0021
   */
  readonly get: (id: string, actor: Actor) => Effect.Effect<Run, MemoryGraph.MemoryGraphError>
  readonly status: (actor: Actor, projectKey?: string) => Effect.Effect<Dream.DreamStatus, MemoryGraph.MemoryGraphError>
  /**
   * Lists history only for projects authorized by memory policy.
   * @capability experimental.positronic.dream.runs
   * @invoker operator
   * @input { actor, projectKey? }
   * @output readonly Run[]
   * @example yield* review.runs(actor, projectKey)
   * @adr 0021
   */
  readonly runs: (actor: Actor, projectKey?: string) => Effect.Effect<readonly Run[], MemoryGraph.MemoryGraphError>
  /**
   * Lists suggestions only when every source context is readable.
   * @capability experimental.positronic.dream.suggestions
   * @invoker operator
   * @input Actor
   * @output readonly Suggestion[]
   * @example yield* review.suggestions(actor)
   * @adr 0021
   */
  readonly suggestions: (actor: Actor) => Effect.Effect<readonly Suggestion[], MemoryGraph.MemoryGraphError>
  /**
   * Reviews and accepts global content or persistently rejects a suggestion; acceptance is idempotent.
   * @capability experimental.positronic.dream.suggestion.resolve
   * @invoker operator
   * @input { id, expectedRevision, action, content?, acknowledgeGlobal? }, Actor
   * @output Suggestion
   * @example yield* review.resolve(id, input, operator)
   * @adr 0021
   */
  readonly resolve: (
    id: string,
    input: { expectedRevision: string; action: "accept" | "reject"; content?: string; acknowledgeGlobal?: boolean },
    actor: Actor,
  ) => Effect.Effect<Suggestion, MemoryGraph.MemoryGraphError>
}
export class Service extends Context.Service<Service, Interface>()("@positronic/DreamReview") {}
const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const access = yield* MemoryAccess.Service
    const memory = yield* MemoryGraph.Service
    const dream = yield* Dream.Service
    const store = new DreamStore(Projects.Paths.resolvePositronicPaths().home)
    const allowed = (actor: Actor, key: string) =>
      access
        .authorize({ scope: "project", projectKey: key }, "memory_retrieve", actor)
        .pipe(Effect.andThen(access.authorize({ scope: "project", projectKey: key }, "dream_status", actor)))
    const runs: Interface["runs"] = (actor, projectKey) =>
      Effect.gen(function* () {
        if (projectKey) yield* allowed(actor, projectKey)
        const state = yield* store.read()
        const keys = [...new Set([...Object.keys(state.projects), ...state.runs.map((run) => run.projectKey)])].filter(
          (key) => !projectKey || key === projectKey,
        )
        const readable = yield* Effect.forEach(keys, (key) =>
          allowed(actor, key).pipe(
            Effect.as(key),
            Effect.catch(() => Effect.succeed(undefined)),
          ),
        )
        return state.runs
          .filter((run) => readable.includes(run.projectKey))
          .slice(-100)
          .map((run) => ({ ...run, ledgers: [] }))
      })
    const suggestions: Interface["suggestions"] = (actor) =>
      Effect.gen(function* () {
        const state = yield* store.read()
        const visible = yield* Effect.forEach(state.suggestions, (suggestion) =>
          Effect.forEach(suggestion.sources, (source) =>
            access.authorize(source.ref.context, "memory_retrieve", actor).pipe(
              Effect.as(true),
              Effect.catch(() => Effect.succeed(false)),
            ),
          ).pipe(Effect.map((values) => (values.every(Boolean) ? suggestion : undefined))),
        )
        return visible.filter((item): item is Suggestion => !!item)
      })
    return Service.of({
      runs,
      suggestions,
      get: (id, actor) =>
        Effect.gen(function* () {
          const run = (yield* store.read()).runs.find((item) => item.id === id)
          if (!run) return yield* new MemoryGraph.MemoryGraphError({ reason: "not-found", message: "run unavailable" })
          yield* allowed(actor, run.projectKey)
          return run
        }),
      status: (actor, projectKey) =>
        Effect.gen(function* () {
          const visible = yield* runs(actor, projectKey)
          if (projectKey) {
            yield* access.authorize({ scope: "project", projectKey }, "dream_status", actor)
            return yield* dream.status(projectKey)
          }
          yield* access.authorize({ scope: "global" }, "dream_status", actor)
          const summary = yield* dream.status()
          const keys = [...new Set(visible.map((run) => run.projectKey))]
          const statuses = yield* Effect.forEach(keys, (key) => dream.status(key))
          const last = visible.at(-1)
          return {
            ...summary,
            runs: visible,
            running: visible.some((run) => ["queued", "running"].includes(run.state)),
            sessionsConsolidated: statuses.reduce((sum, status) => sum + status.sessionsConsolidated, 0),
            workshopSignals: statuses.reduce((sum, status) => sum + status.workshopSignals, 0),
            lastRunAt: last?.createdAt,
            lastSuccessAt: visible.findLast((run) => run.state === "success")?.finishedAt,
            lastError: last?.error,
            globalSuggestions: (yield* suggestions(actor))
              .filter((item) => item.status === "pending")
              .map((item) => item.entity),
            legacyUnverified: statuses.reduce((sum, status) => sum + (status.legacyUnverified ?? 0), 0),
          }
        }),
      resolve: (id, input, actor) =>
        withLock(
          store.root,
          ".suggestion.lock",
          Effect.gen(function* () {
            if (actor.invoker !== "operator")
              return yield* new MemoryGraph.MemoryGraphError({
                reason: "forbidden",
                message: "suggestion resolution requires operator execution",
              })
            let suggestion = (yield* suggestions(actor)).find((item) => item.id === id)
            if (!suggestion)
              return yield* new MemoryGraph.MemoryGraphError({ reason: "not-found", message: "suggestion unavailable" })
            if (suggestion.revision !== input.expectedRevision)
              return yield* new MemoryGraph.MemoryGraphError({
                reason: "conflict",
                message: "suggestion revision changed",
              })
            if (suggestion.status === "accepted" && input.action === "accept") {
              if (suggestion.content !== input.content)
                return yield* new MemoryGraph.MemoryGraphError({
                  reason: "conflict",
                  message: "promotion retry has different reviewed content",
                })
              return suggestion
            }
            if (suggestion.status === "rejected" && input.action === "reject") return suggestion
            if (!["pending", "accepting"].includes(suggestion.status))
              return yield* new MemoryGraph.MemoryGraphError({
                reason: "conflict",
                message: "suggestion already resolved",
              })
            if (input.action === "accept") {
              if (!input.acknowledgeGlobal || !input.content?.trim())
                return yield* new MemoryGraph.MemoryGraphError({
                  reason: "forbidden",
                  message: "reviewed content and global acknowledgement required",
                })
              yield* access.authorize({ scope: "global" }, "memory_upsert", actor)
              for (const source of suggestion.sources) {
                const node = yield* access.get(source.ref, actor)
                if (node.revision !== source.revision)
                  return yield* new MemoryGraph.MemoryGraphError({
                    reason: "conflict",
                    message: "suggestion source changed; regenerate preview",
                  })
              }
              if (suggestion.status === "accepting" && suggestion.content !== input.content)
                return yield* new MemoryGraph.MemoryGraphError({
                  reason: "conflict",
                  message: "promotion retry differs from the durable plan",
                })
              suggestion = { ...suggestion, status: "accepting", content: input.content }
              const intent = suggestion
              yield* store.change((state) => ({
                state: { ...state, suggestions: state.suggestions.map((item) => (item.id === id ? intent : item)) },
                value: undefined,
              }))
              const ref: MemoryGraph.MemoryRef = { context: { scope: "global" }, id: `dream-global-${id}` }
              const existing = yield* memory
                .get(ref)
                .pipe(
                  Effect.catch((error) =>
                    error.reason === "not-found" ? Effect.succeed(undefined) : Effect.fail(error),
                  ),
                )
              if (existing && (existing.node.metadata?.suggestionID !== id || existing.node.content !== input.content))
                return yield* new MemoryGraph.MemoryGraphError({
                  reason: "conflict",
                  message: "global destination changed",
                })
              const node =
                existing ??
                (yield* access.upsert(
                  {
                    ref,
                    kind: "observation",
                    content: input.content,
                    metadata: {
                      suggestionID: id,
                      sourceProjects: suggestion.sources
                        .map((source) =>
                          "projectKey" in source.ref.context ? source.ref.context.projectKey : "global",
                        )
                        .join(","),
                    },
                    ifAbsent: true,
                    acknowledgeGlobal: true,
                  },
                  {
                    ...actor,
                    promotion: {
                      suggestionID: id,
                      sourceProjects: suggestion.sources
                        .map((source) =>
                          "projectKey" in source.ref.context ? source.ref.context.projectKey : "global",
                        )
                        .join(","),
                    },
                  },
                ))
              suggestion = { ...suggestion, status: "accepted", globalRevision: node.revision }
            } else suggestion = { ...suggestion, status: "rejected" }
            const resolved = suggestion
            yield* store.change((state) => ({
              state: { ...state, suggestions: state.suggestions.map((item) => (item.id === id ? resolved : item)) },
              value: undefined,
            }))
            const auditFailed = yield* Effect.tryPromise({
              try: async () => {
                const root = join(Projects.Paths.resolvePositronicPaths().home, "memory")
                await mkdir(root, { recursive: true, mode: 0o700 })
                await appendFile(
                  join(root, "audit.jsonl"),
                  JSON.stringify({
                    ts: new Date().toISOString(),
                    capability: "experimental.positronic.dream.suggestion.resolve",
                    suggestionID: id,
                    action: input.action,
                    invoker: actor.invoker,
                    result: "committed",
                  }) + "\n",
                  { mode: 0o600 },
                )
                return false
              },
              catch: () => true,
            }).pipe(Effect.catch(() => Effect.succeed(true)))
            return { ...suggestion, auditFailed }
          }),
        ),
    })
  }),
)
export const node = makeGlobalNode({
  service: Service,
  layer,
  deps: [MemoryAccess.node, MemoryRuntime.node, Dream.node],
})
export * as DreamReview from "./dream-review"
