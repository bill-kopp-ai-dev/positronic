import type { MemoryContext, MemoryNode, MemoryEdge } from "@positronic/memory-graphify/schema"
import type {
  PositronicMemoryNavigatorStatus,
  PositronicMemoryOperationStatus,
  ExperimentalPositronicMemoryGraphOperateData,
} from "@opencode-ai/sdk/v2/types"

export type { MemoryContext, MemoryNode, MemoryEdge }
export type NavigatorStatus = PositronicMemoryNavigatorStatus
export type GraphOperation = PositronicMemoryOperationStatus
export type GraphRequest = NonNullable<ExperimentalPositronicMemoryGraphOperateData["body"]>
export interface Subgraph {
  readonly nodes: readonly MemoryNode[]
  readonly edges: readonly MemoryEdge[]
  readonly truncated: boolean
  readonly revision: string
  readonly nextCursor?: string
}
