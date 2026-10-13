import { join } from "node:path"
import { Context, Effect, Layer } from "effect"
import { makeGlobalNode } from "@opencode-ai/core/effect/app-node"
import { Paths } from "@positronic/projects"
import type { MemoryGraph } from "./adapter"
import { resolveConfig, type MemoryConfigInput } from "./config"
import { GraphifyAdapter } from "./graphify-adapter"
import type {
  MemoryEdge,
  MemoryGraphError,
  MemoryNode,
  RetrievalQuery,
  TraversalOptions,
  MemoryRef,
  MutationOptions,
} from "./schema"
import { SqliteAdapter } from "./sqlite-adapter"

export interface Interface extends MemoryGraph {
  /**
   * Low-level adapter page with contextual references, generation-bound revisions and snapshot cursor; app access is authorized through global MemoryAccess.
   */
  readonly query: (
    query: import("./operations").PageQuery,
  ) => Effect.Effect<import("./operations").MemoryPage, MemoryGraphError>
  /**
   * Resolves a reference inside a low-level storage adapter; app reads use global MemoryAccess and server-issued grants.
   */
  readonly get: (ref: MemoryRef) => Effect.Effect<{ node: MemoryNode; revision: string }, MemoryGraphError>
  /**
   * Low-level adapter retrieval retained for storage implementations and isolated tests; it is not the runtime project-memory surface.
   *
   */
  readonly retrieve: (query: RetrievalQuery) => Effect.Effect<readonly MemoryNode[], MemoryGraphError>
  /**
   * Low-level adapter mutation; operational manual evidence writes go through global MemoryAccess for provenance and authorization.
   *
   */
  readonly upsert: (node: MemoryNode, options?: MutationOptions) => Effect.Effect<MemoryNode, MemoryGraphError>
  /**
   * Low-level adapter deletion; operational retraction goes through global MemoryAccess with evidence CAS and confirmation.
   *
   */
  readonly delete: (id: MemoryRef | string, expectedRevision?: string) => Effect.Effect<void, MemoryGraphError>
  /**
   * Low-level adapter traversal; operational traversal uses the globally authorized MemoryAccess projection.
   *
   */
  readonly traverse: (
    start: MemoryRef | string,
    options: TraversalOptions,
  ) => Effect.Effect<readonly MemoryEdge[], MemoryGraphError>
}

export class Service extends Context.Service<Service, Interface>()("@positronic/MemoryGraph") {}

export function make(paths: Paths.PositronicPaths, input: MemoryConfigInput = {}): Interface {
  const config = resolveConfig(paths.home, input)
  const adapter: MemoryGraph =
    config.backend === "sqlite"
      ? new SqliteAdapter(config.sqlitePath)
      : new GraphifyAdapter(config.graphifyRoot, config.graphifyMaxContexts)
  return adapter
}

/** Builds an adapter confined to one project generation; legacy HOME paths never participate. */
export function makeGeneration(root: string, input: MemoryConfigInput = {}): Interface {
  const config = resolveConfig(root, { ...input, fallback_sqlite_path: undefined })
  return config.backend === "sqlite"
    ? new SqliteAdapter(join(root, "memory.sqlite"))
    : new GraphifyAdapter(join(root, "graphify"), config.graphifyMaxContexts)
}

export const makeLayer = (paths: Paths.PositronicPaths, input: MemoryConfigInput = {}): Layer.Layer<Service> =>
  Layer.effect(
    Service,
    Effect.gen(function* () {
      const memory = make(paths, input)
      yield* Effect.addFinalizer(() => memory.close().pipe(Effect.orDie))
      return memory
    }),
  )

export const layer = makeLayer(Paths.resolvePositronicPaths())

export const node = makeGlobalNode({
  service: Service,
  layer: layer as Layer.Layer<Service, never, never>,
  deps: [],
})

export * from "./adapter"
export * from "./config"
export * from "./graphify-adapter"
export * from "./schema"
export * from "./sqlite-adapter"

export * from "./operations"
