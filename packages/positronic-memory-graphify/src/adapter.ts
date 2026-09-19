import { Effect } from "effect"
import type { MemoryEdge, MemoryGraphError, MemoryNode, RetrievalQuery, TraversalOptions } from "./schema"

export interface MemoryGraph {
  readonly retrieve: (query: RetrievalQuery) => Effect.Effect<readonly MemoryNode[], MemoryGraphError>
  readonly upsert: (node: MemoryNode) => Effect.Effect<MemoryNode, MemoryGraphError>
  readonly delete: (id: string) => Effect.Effect<void, MemoryGraphError>
  readonly traverse: (start: string, options: TraversalOptions) => Effect.Effect<readonly MemoryEdge[], MemoryGraphError>
}

export * as Adapter from "./adapter"
