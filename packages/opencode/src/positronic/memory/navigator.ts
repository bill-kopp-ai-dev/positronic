import { Schema } from "effect"
import { MemoryEvidence } from "@positronic/memory-graphify"
import { Operation } from "./global-graph-operations"
import { GlobalBudget, SourceSelection } from "./global-storage"

/** Public progress is available only to an authorized global operator; inventories stay private. */
export const OperationStatus = Schema.Struct({
  version: Schema.Literal(3),
  target: Schema.Literal("global"),
  operationID: Schema.String,
  action: Operation.fields.action,
  base: Operation.fields.base,
  state: Operation.fields.state,
  phase: Operation.fields.phase,
  totalSources: Schema.Number,
  processed: Schema.Number,
  batches: Schema.Number,
  analysisCalls: Schema.Number,
  budget: GlobalBudget,
  createdAt: Schema.String,
  finishedAt: Schema.optional(Schema.String),
  resumable: Schema.Boolean,
  result: Operation.fields.result,
  auditFailed: Schema.Boolean,
  error: Schema.optional(Schema.String),
  errorCode: Schema.optional(Schema.String),
}).annotate({ identifier: "PositronicMemoryOperationStatus" })
export type OperationStatus = Schema.Schema.Type<typeof OperationStatus>
export function operationStatus(op: Schema.Schema.Type<typeof Operation>): OperationStatus {
  return {
    version: 3,
    target: "global",
    operationID: op.id,
    action: op.action,
    base: op.base,
    state: op.state,
    phase: op.phase,
    totalSources: op.sources.length,
    processed: op.processed,
    batches: op.batches,
    analysisCalls: op.analysisCalls,
    budget: op.budget,
    createdAt: op.createdAt,
    finishedAt: op.finishedAt,
    resumable: op.resumable,
    result: op.result,
    auditFailed: op.auditFailed ?? false,
    error: op.error,
    errorCode: op.errorCode,
  }
}
export const NavigatorStatus = Schema.Struct({
  version: Schema.Literal(3),
  target: Schema.Literal("global"),
  backend: Schema.Literals(["graphify", "sqlite"]),
  graphState: Schema.Literals(["published", "absent"]),
  graphRevision: Schema.String,
  generation: Schema.optional(Schema.String),
  dreamEnabled: Schema.Boolean,
  settingsRevision: Schema.String,
  sourceFingerprint: Schema.String,
  sourceSelection: Schema.optional(SourceSelection),
  viewFilters: Schema.optional(
    Schema.Struct({
      projectKeys: Schema.Array(MemoryEvidence.ProjectKey),
      withoutProject: Schema.Boolean,
    }),
  ),
  coordinatorActive: Schema.Boolean,
  running: Schema.Boolean,
  nextAutomaticCheckAt: Schema.optional(Schema.String),
  lastCheckedAt: Schema.optional(Schema.String),
  lastSuccessfulUpdateAt: Schema.optional(Schema.String),
  eligibility: Schema.Struct({
    state: Schema.Literals(["pending", "none", "waiting", "checking", "unavailable"]),
    pending: Schema.optional(Schema.Number),
    recent: Schema.optional(Schema.Number),
    active: Schema.optional(Schema.Number),
    limited: Schema.Boolean,
  }),
  coverage: Schema.optional(MemoryEvidence.Coverage),
  operation: Schema.optional(OperationStatus),
  budget: GlobalBudget,
  diagnostic: Schema.optional(Schema.String),
}).annotate({ identifier: "PositronicMemoryNavigatorStatus" })
export type NavigatorStatus = Schema.Schema.Type<typeof NavigatorStatus>
