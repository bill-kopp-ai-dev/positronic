import type { MemoryContext, MemoryNode, MemoryEdge, MemoryRef } from "@positronic/memory-graphify/schema"
import type {
  PositronicMemoryNavigatorStatus,
  PositronicMemoryOperationStatus,
  ExperimentalPositronicMemoryGraphOperateData,
} from "@opencode-ai/sdk/v2/types"
export type { MemoryContext, MemoryNode, MemoryEdge, MemoryRef }
export type NavigatorStatus = PositronicMemoryNavigatorStatus
export type GraphOperation = PositronicMemoryOperationStatus
export type GraphRequest = ExperimentalPositronicMemoryGraphOperateData["body"]
export interface Page {
  readonly items: readonly { node: MemoryNode; revision: string }[]
  readonly truncated: boolean
  readonly nextCursor?: string
  readonly revision: string
}
export interface Subgraph {
  readonly nodes: readonly MemoryNode[]
  readonly edges: readonly MemoryEdge[]
  readonly truncated: boolean
  readonly revision: string
  readonly nextCursor?: string
}
export interface Run {
  readonly eligibleInspected?: number
  readonly tokens?: number
  readonly cost?: number
  readonly inputTruncated?: number
  readonly analysisCalls?: number
  readonly unmeteredAnalyses?: number
  readonly id: string
  readonly projectKey: string
  readonly state: string
  readonly createdAt: string
  readonly degraded: boolean
  readonly sessions: number
  readonly writes: number
  readonly fallback: number
  readonly skipped: number
  readonly proposalFailures: number
  readonly error?: string
  readonly ledgers: readonly {
    readonly sessionID: string
    readonly revision: string
    readonly committed: boolean
    readonly writes: readonly { readonly node: MemoryNode; readonly applied: boolean; readonly skipped?: string }[]
  }[]
}
export interface DreamStatus {
  readonly nextCycleAt?: string
  readonly budget?: {
    readonly maxSessions: number
    readonly maxDuration: number
    readonly maxInput: number
    readonly maxOutput: number
    readonly minAgeMinutes: number
  }
  readonly running: boolean
  readonly enabled?: boolean
  readonly backend?: string
  readonly lastRunAt?: string
  readonly lastSuccessAt?: string
  readonly lastError?: string
  readonly sessionsConsolidated: number
  readonly workshopSignals: number
  readonly legacyUnverified?: number
  readonly runs?: readonly Run[]
}
export interface Suggestion {
  readonly auditFailed?: boolean
  readonly id: string
  readonly entity: string
  readonly status: string
  readonly revision: string
  readonly content?: string
  readonly sources: readonly { ref: MemoryRef; revision: string }[]
}
