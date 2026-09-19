import { Context, Effect, Layer } from "effect"
import { makeGlobalNode } from "@opencode-ai/core/effect/app-node"
import { Paths } from "@positronic/projects"
import type { MemoryGraph } from "./adapter"
import { resolveConfig, type MemoryConfigInput } from "./config"
import { GraphifyAdapter } from "./graphify-adapter"
import type { MemoryEdge, MemoryGraphError, MemoryNode, RetrievalQuery, TraversalOptions } from "./schema"
import { SqliteAdapter } from "./sqlite-adapter"

export interface Interface extends MemoryGraph {
  /**
   * Retrieves memory nodes from the isolated global, project, or project-session context.
   *
   * @capability experimental.positronic.memory.retrieve
   * @invoker agent, operator, runtime
   * @input RetrievalQuery { scope, projectKey?, sessionID?, text?, kinds?, limit? }
   * @output readonly MemoryNode[]
   * @example const memories = yield* memory.retrieve({ scope: "project", projectKey, text: "release" })
   * @adr 0014
   */
  readonly retrieve: (query: RetrievalQuery) => Effect.Effect<readonly MemoryNode[], MemoryGraphError>
  /**
   * Creates or replaces one node and its outbound declarative relations in its owning context.
   *
   * @capability experimental.positronic.memory.upsert
   * @invoker agent, operator, runtime
   * @input MemoryNode { id, scope, kind, content, createdAt, updatedAt, edges? }
   * @output MemoryNode
   * @example yield* memory.upsert(node)
   * @adr 0014
   */
  readonly upsert: (node: MemoryNode) => Effect.Effect<MemoryNode, MemoryGraphError>
  /**
   * Removes a node and every relation incident to it from its owning context.
   *
   * @capability experimental.positronic.memory.delete
   * @invoker operator, retention runtime
   * @input { id: string }
   * @output void
   * @example yield* memory.delete(nodeID)
   * @adr 0014
   */
  readonly delete: (id: string) => Effect.Effect<void, MemoryGraphError>
  /**
   * Walks declarative graph relations from one node without crossing memory contexts.
   *
   * @capability experimental.positronic.memory.traverse
   * @invoker agent, operator, runtime
   * @input { start: string, options: TraversalOptions }
   * @output readonly MemoryEdge[]
   * @example const edges = yield* memory.traverse(nodeID, { depth: 2 })
   * @adr 0014
   */
  readonly traverse: (start: string, options: TraversalOptions) => Effect.Effect<readonly MemoryEdge[], MemoryGraphError>
}

export class Service extends Context.Service<Service, Interface>()("@positronic/MemoryGraph") {}

export function make(paths: Paths.PositronicPaths, input: MemoryConfigInput = {}): Interface {
  const config = resolveConfig(paths.home, input)
  const adapter: MemoryGraph = config.backend === "sqlite"
    ? new SqliteAdapter(config.sqlitePath)
    : new GraphifyAdapter(config.graphifyRoot, config.graphifyMaxContexts)
  return adapter
}

export const makeLayer = (paths: Paths.PositronicPaths, input: MemoryConfigInput = {}): Layer.Layer<Service> =>
  Layer.succeed(Service, make(paths, input))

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
