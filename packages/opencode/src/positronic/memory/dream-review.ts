import { Context, Effect, Layer } from "effect"
import { makeGlobalNode } from "@opencode-ai/core/effect/app-node"
import { MemoryGraph } from "@positronic/memory-graphify"
import { Dream } from "@/dream"
import { InstanceState } from "@/effect/instance-state"
import { type Suggestion, type Run } from "./dream-store"
import { MemoryAccess, type Actor } from "./access"
import { MemoryRuntime } from "./runtime"
import { GraphOperations, type Operation } from "./graph-operations"
import { error } from "./project-storage"

export interface Interface {
  /**
   * Reads an authorized local run, including retained staging after interruption.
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
   * Lists bounded durable operations in the current authorized project.
   * @capability experimental.positronic.dream.runs
   * @invoker operator
   * @input { actor, projectKey? }
   * @output readonly Run[]
   * @example yield* review.runs(actor, projectKey)
   * @adr 0021
   */
  readonly runs: (actor: Actor, projectKey?: string) => Effect.Effect<readonly Run[], MemoryGraph.MemoryGraphError>
  /** Local Memory does not produce cross-project suggestions. */
  readonly suggestions: (actor: Actor) => Effect.Effect<readonly Suggestion[], MemoryGraph.MemoryGraphError>
  /** Global promotion is unavailable in the local Memory contract. */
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
    const dream = yield* Dream.Service
    const authority = yield* MemoryRuntime.Storage
    const settings = yield* MemoryRuntime.Configuration
    const local = (actor: Actor, key?: string) =>
      Effect.gen(function* () {
        const storage = yield* authority.project(key ?? actor.directory ?? (yield* InstanceState.context).directory)
        const context = { scope: "project" as const, projectKey: storage.owner.projectKey }
        yield* access.authorize(context, "memory_retrieve", actor)
        yield* access.authorize(context, "dream_status", actor)
        return storage
      })
    const runFor = (op: Operation, directory: string): Run => ({
      id: op.id,
      projectKey: op.projectKey,
      directory,
      force: false,
      pid: op.pid,
      host: op.host,
      state: op.state,
      createdAt: op.createdAt,
      finishedAt: op.finishedAt,
      degraded: op.degraded,
      sessions: op.processed,
      writes: 0,
      fallback: Number(op.degraded),
      skipped: 0,
      proposalFailures: 0,
      error: op.auditFailed ? "Memory committed; audit unavailable" : op.error,
      ledgers: [],
      idempotencyKey: op.idempotencyKey,
      analysisCalls: op.analysisCalls,
      tokens: op.tokens,
      cost: op.cost,
      unmeteredAnalyses: op.unmeteredAnalyses,
    })
    return Service.of({
      status: (actor, key) =>
        local(actor, key).pipe(Effect.flatMap((storage) => dream.status(storage.owner.projectKey))),
      runs: (actor, key) =>
        local(actor, key).pipe(
          Effect.flatMap((storage) =>
            new GraphOperations(storage, settings.dream).list().pipe(
              Effect.map((ops) =>
                ops
                  .toSorted((a, b) => a.createdAt.localeCompare(b.createdAt))
                  .slice(-100)
                  .map((op) => runFor(op, storage.owner.projectRoot)),
              ),
            ),
          ),
        ),
      get: (id, actor) =>
        Effect.gen(function* () {
          const storage = yield* local(actor)
          const op = yield* new GraphOperations(storage, settings.dream).get(id)
          const run = runFor(op, storage.owner.projectRoot)
          if (!op.targetGeneration || op.phase === "inventory") return run
          const state = yield* storage.generation(op.targetGeneration, (lease) => lease.store.read())
          const batches = state.runs.filter((item) => item.idempotencyKey?.startsWith(`${op.id}:`))
          return {
            ...run,
            writes: batches.reduce((sum, item) => sum + item.writes, 0),
            ledgers: batches.flatMap((item) => item.ledgers),
          }
        }),
      suggestions: (actor) => local(actor).pipe(Effect.as([])),
      resolve: () =>
        Effect.fail(error("invalid-input", "Global Memory promotion is unavailable in project-local Memory")),
    })
  }),
)
export const node = makeGlobalNode({
  service: Service,
  layer,
  deps: [MemoryAccess.node, MemoryRuntime.node, Dream.node],
})
export * as DreamReview from "./dream-review"
