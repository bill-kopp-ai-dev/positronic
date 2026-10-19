import { Effect } from "effect"
import type {
  MemoryEdge,
  MemoryGraphError,
  MemoryNode,
  RetrievalQuery,
  TraversalOptions,
  MemoryRef,
  MutationOptions,
} from "./schema"

import type { MemoryPage, PageQuery } from "./operations"

export interface MemoryGraph {
  readonly get: (ref: MemoryRef) => Effect.Effect<{ node: MemoryNode; revision: string }, MemoryGraphError>
  readonly query: (query: PageQuery) => Effect.Effect<MemoryPage, MemoryGraphError>
  readonly close: () => Effect.Effect<void, MemoryGraphError>
  readonly retrieve: (query: RetrievalQuery) => Effect.Effect<readonly MemoryNode[], MemoryGraphError>
  readonly upsert: (node: MemoryNode, options?: MutationOptions) => Effect.Effect<MemoryNode, MemoryGraphError>
  readonly delete: (id: MemoryRef | string, expectedRevision?: string) => Effect.Effect<void, MemoryGraphError>
  readonly traverse: (
    start: MemoryRef | string,
    options: TraversalOptions,
  ) => Effect.Effect<readonly MemoryEdge[], MemoryGraphError>
}

export * as Adapter from "./adapter"
