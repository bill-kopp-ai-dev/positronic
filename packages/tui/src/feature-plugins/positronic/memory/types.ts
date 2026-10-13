import type { MemoryEdge } from "@positronic/memory-graphify/schema"
import type { MemoryEvidence } from "@positronic/memory-graphify/evidence"
import type {
  PositronicMemoryNavigatorStatus,
  PositronicMemoryOperationStatus,
  ExperimentalPositronicMemoryGraphOperateData,
  PositronicGlobalMemoryNode,
} from "@opencode-ai/sdk/v2/types"

export type MemoryContext = { readonly scope: "global" }
export type MemoryNode = PositronicGlobalMemoryNode
export type { MemoryEdge }
export type NavigatorStatus = PositronicMemoryNavigatorStatus
export type GraphOperation = PositronicMemoryOperationStatus
export type GraphRequest = NonNullable<ExperimentalPositronicMemoryGraphOperateData["body"]>
export interface Subgraph {
  readonly coverage?: MemoryEvidence.Coverage
  readonly nodes: readonly MemoryNode[]
  readonly edges: readonly MemoryEdge[]
  readonly authorizedTotal?: number
  readonly filteredTotal?: number
  readonly visibleNodes?: number
  readonly visibleEdges?: number
  readonly truncated: boolean
  readonly revision: string
  readonly nextCursor?: string
}
