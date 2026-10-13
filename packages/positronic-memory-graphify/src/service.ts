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
   * Returns a bounded page with contextual references, opaque generation-bound revisions and snapshot cursor.
   * @capability experimental.positronic.memory.query
   * @invoker agent, operator, runtime
   * @input PageQuery { scope, projectKey?, sessionID?, text?, source?, kinds?, limit?, cursor? }
   * @output MemoryPage { items, revision, truncated, nextCursor? }
   * @example yield* memory.query({ scope: "project", projectKey, limit: 50 })
   * @adr 0021
   */
  readonly query: (
    query: import("./operations").PageQuery,
  ) => Effect.Effect<import("./operations").MemoryPage, MemoryGraphError>
  /**
   * Resolves a single contextual reference without using globally ambiguous legacy IDs.
   * @capability experimental.positronic.memory.get
   * @invoker agent, operator, runtime
   * @input MemoryRef { context, id }
   * @output { node, revision }
   * @example yield* memory.get({ context: { scope: "project", projectKey }, id: "fact" })
   * @adr 0021
   */
  readonly get: (ref: MemoryRef) => Effect.Effect<{ node: MemoryNode; revision: string }, MemoryGraphError>
  /**
   * Retrieves memory nodes from a local project or project-session context; the server rejects global storage.
   *
   * @capability experimental.positronic.memory.retrieve
   * @invoker agent, operator, runtime
   * @input RetrievalQuery { scope, projectKey?, sessionID?, text?, kinds?, limit? }
   * @output readonly MemoryNode[]
   * @example const memories = yield* memory.retrieve({ scope: "project", projectKey, text: "release" })
   * @adr 0021
   */
  readonly retrieve: (query: RetrievalQuery) => Effect.Effect<readonly MemoryNode[], MemoryGraphError>
  /**
   * Creates or replaces one node and its outbound declarative relations in its owning context.
   *
   * @capability experimental.positronic.memory.upsert
   * @invoker agent, operator, runtime
   * @input MemoryNode + MutationOptions { ifAbsent?, expectedRevision? }; timestamps and revision are server owned
   * @output MemoryNode
   * @example yield* memory.upsert(node, { ifAbsent: true })
   * @adr 0021
   */
  readonly upsert: (node: MemoryNode, options?: MutationOptions) => Effect.Effect<MemoryNode, MemoryGraphError>
  /**
   * Removes a node and every relation incident to it from its owning context.
   *
   * @capability experimental.positronic.memory.delete
   * @invoker operator, runtime
   * @input MemoryRef | legacy ID + optional expectedRevision; project integrations require a contextual reference and operator deletion requires confirmation
   * @output void
   * @example yield* memory.delete(ref, expectedRevision)
   * @adr 0021
   */
  readonly delete: (id: MemoryRef | string, expectedRevision?: string) => Effect.Effect<void, MemoryGraphError>
  /**
   * Walks declarative graph relations from one node without crossing memory contexts.
   *
   * @capability experimental.positronic.memory.traverse
   * @invoker agent, operator, runtime
   * @input { start: MemoryRef | legacy ID, options: TraversalOptions }; contextual integrations reject ambiguous legacy IDs
   * @output readonly MemoryEdge[]
   * @example const edges = yield* memory.traverse(nodeID, { depth: 2 })
   * @adr 0021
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
