import type { MemoryNode, MemoryEdge } from "@positronic/memory-graphify/schema"
import type {
  PositronicMemoryNavigatorStatus,
  PositronicMemoryOperationStatus,
  ExperimentalPositronicMemoryGraphOperateData,
} from "@opencode-ai/sdk/v2/types"

export type MemoryContext = { readonly scope: "global" }
export type { MemoryNode, MemoryEdge }
export type NavigatorStatus = PositronicMemoryNavigatorStatus
export type GraphOperation = PositronicMemoryOperationStatus
export type GraphRequest = NonNullable<ExperimentalPositronicMemoryGraphOperateData["body"]>
export interface Subgraph {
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
