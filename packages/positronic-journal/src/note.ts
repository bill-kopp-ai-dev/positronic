import { Schema } from "effect"

export const API_VERSION = 1
// Independent from the OKF document version and SQLite projection version.
export const STATE_VERSION = 1
export const ENTRY_TYPES = ["Operator", "Agent", "DreamSystem", "GlobalAgent", "AgentVerification", "AgentInsight"].map(
  (type) => `JournalEntry:${type}`,
)
export const LIMITS = {
  documentBytes: 8 * 1024,
  bundleBytes: 16 * 1024 * 1024,
  totalBytes: 64 * 1024 * 1024,
  responseBytes: 256 * 1024,
  recoveryBytes: 64 * 1024,
  notes: 512,
  operations: 4096,
  page: 100,
  requestLifetimeMs: 30 * 24 * 60 * 60 * 1000,
} as const

export const Key = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9_-]{1,128}$/))
export const ID = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/))
const targetPattern = /^(?!\.{1,2}$)[^/\\%\u0000-\u001f\u007f]{1,255}$/
export const TargetName = Schema.String.check(Schema.isPattern(targetPattern))
export const isTargetName = (value: string) => targetPattern.test(value)
export const Text = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(1024))
export const Revision = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/))
export const RequestID = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(1024))
export const Status = Schema.Literals(["draft", "stable", "deprecated"])
export const Lifecycle = Schema.Literals(["active", "cold"])
export const DateTime = Schema.String.check(
  Schema.isPattern(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/),
)
export const Content = Schema.Struct({
  type: Text,
  title: Schema.optional(Text),
  description: Schema.optional(Text),
  tags: Schema.optional(Schema.Array(Text).check(Schema.isMaxLength(32))),
  status: Schema.optional(Status),
  occurred_at: Schema.optional(DateTime),
  body: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(LIMITS.documentBytes)),
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export type Content = Schema.Schema.Type<typeof Content>
export const Append = Schema.Struct({ requestId: RequestID, ifAbsent: Schema.Literal(true), input: Content }).annotate({
  parseOptions: { onExcessProperty: "error" },
})
export type Append = Schema.Schema.Type<typeof Append>
export const Update = Schema.Struct({ requestId: RequestID, expectedRevision: Revision, input: Content }).annotate({
  parseOptions: { onExcessProperty: "error" },
})
export type Update = Schema.Schema.Type<typeof Update>
export const Archive = Schema.Struct({ requestId: RequestID, expectedRevision: Revision, reason: Text }).annotate({
  parseOptions: { onExcessProperty: "error" },
})
export type Archive = Schema.Schema.Type<typeof Archive>
export const Restore = Schema.Struct({ requestId: RequestID, expectedRevision: Revision, reason: Text }).annotate({
  parseOptions: { onExcessProperty: "error" },
})
export type Restore = Schema.Schema.Type<typeof Restore>
export const SetProtected = Schema.Struct({
  requestId: RequestID,
  expectedRevision: Revision,
  protected: Schema.Boolean,
  confirmation: Schema.Literals(["PROTECT JOURNAL NOTE", "UNPROTECT JOURNAL NOTE"]),
  reason: Text,
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export type SetProtected = Schema.Schema.Type<typeof SetProtected>
export const SetLifecycle = Schema.Struct({
  requestId: RequestID,
  expectedRevision: Revision,
  lifecycle: Lifecycle,
  reason: Text,
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export type SetLifecycle = Schema.Schema.Type<typeof SetLifecycle>
export const FlagReview = Schema.Struct({
  requestId: RequestID,
  expectedRevision: Revision,
  kind: Schema.Literals(["contradiction", "stale", "duplicate", "unsupported", "low-confidence", "superseded", "incomplete"]),
  confidence: Schema.Number.check(Schema.isBetween({ minimum: 0, maximum: 1 })),
  reason: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(1024)),
  source: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(256)),
  ruleVersion: Schema.String.check(Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/)),
  relatedActions: Schema.Array(Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9._-]{0,63}$/))).check(Schema.isMaxLength(8)),
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export type FlagReview = Schema.Schema.Type<typeof FlagReview>
export const ResolveReview = Schema.Struct({
  requestId: RequestID,
  expectedRevision: Revision,
  reviewId: Schema.String.check(Schema.isPattern(/^review-[a-f0-9]{64}$/)),
  status: Schema.Literals(["acknowledged", "resolved", "pending"]),
  reason: Text,
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export type ResolveReview = Schema.Schema.Type<typeof ResolveReview>
export const Reinforce = Schema.Struct({
  requestId: RequestID,
  expectedRevision: Revision,
  evidence: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(1024)),
  source: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(256)),
  ruleVersion: Schema.String.check(Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/)),
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export type Reinforce = Schema.Schema.Type<typeof Reinforce>
export const CompactSource = Schema.Struct({ noteId: ID, expectedRevision: Revision })
export type CompactSource = Schema.Schema.Type<typeof CompactSource>
export const CompactRequest = Schema.Struct({
  requestId: RequestID,
  dryRun: Schema.optional(Schema.Boolean),
  sources: Schema.Array(CompactSource).check(Schema.isMinLength(1), Schema.isMaxLength(12)),
  synthesis: Content,
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export type CompactRequest = Schema.Schema.Type<typeof CompactRequest>
/** Safe projection diagnostics; never include backend error messages or private payloads. */
export const MemoryDiagnostic = Schema.Struct({
  state: Schema.Literals(["queued", "retrying", "synced", "not-enqueued", "failed", "unavailable", "ineligible", "stale"]),
  retryable: Schema.Boolean,
  available: Schema.optional(Schema.Boolean),
  attempts: Schema.optional(Schema.Number),
  nextRetryAt: Schema.optional(Schema.Number),
})
export type MemoryDiagnostic = Schema.Schema.Type<typeof MemoryDiagnostic>
export const StorageStats = Schema.Struct({
  target: Key,
  notes: Schema.Number,
  active: Schema.Number,
  cold: Schema.Number,
  sampledAt: DateTime,
  countsCoverage: Schema.Literal("exact"),
  graphSync: Schema.Struct({
    pending: Schema.Number,
    synced: Schema.Number,
    unavailable: Schema.Number,
    coverage: Schema.Literals(["partial", "unavailable"]),
    diagnostics: Schema.optional(Schema.Record(Schema.String, Schema.Number)),
  }),
  archived: Schema.Number,
  protected: Schema.Number,
  pendingReview: Schema.Number,
  bytes: Schema.Number,
  limitBytes: Schema.Number,
  availableBytes: Schema.Number,
  indexCoverage: Schema.Number.check(Schema.isBetween({ minimum: 0, maximum: 1 })),
  disk: Schema.Struct({
    categories: Schema.Array(Schema.Struct({ category: Schema.String, enforcement: Schema.Literals(["journal", "observed"]), apparentBytes: Schema.Number, allocatedBytes: Schema.Number, files: Schema.Number })),
    journalBytes: Schema.Number,
    observedBytes: Schema.Number,
    allocatedBytes: Schema.Number,
    reservedBytes: Schema.Number,
    availableBytes: Schema.Number,
    coverage: Schema.Literal("partial"),
    memoryQuotaEnforced: Schema.Literal(false),
    retention: Schema.Literal("retain-all-until-policy"),
    policy: Schema.Struct({ warnBytes: Schema.Number, criticalBytes: Schema.Number, hardBytes: Schema.Number, totalBytes: Schema.Number, recoveryBytes: Schema.Number }),
    pressure: Schema.Literals(["normal", "warn", "critical", "hard"]),
  }),
})
export type StorageStats = Schema.Schema.Type<typeof StorageStats>
export const RepoMaintenanceRequest = Schema.Struct({
  dryRun: Schema.optional(Schema.Boolean),
  action: Schema.optional(Schema.Literal("rebuild-index")),
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export type RepoMaintenanceRequest = Schema.Schema.Type<typeof RepoMaintenanceRequest>
export const AgingCandidate = Schema.Struct({
  noteId: ID,
  documentRevision: Revision,
  lifecycle: Lifecycle,
  protected: Schema.Boolean,
  reason: Schema.Literals(["cold", "deprecated"]),
})
export type AgingCandidate = Schema.Schema.Type<typeof AgingCandidate>
export const AgingCandidates = Schema.Struct({
  items: Schema.Array(AgingCandidate),
  protectedSpared: Schema.Array(Schema.Struct({ noteId: ID, documentRevision: Revision })),
  policyVersion: Schema.String,
})
export type AgingCandidates = Schema.Schema.Type<typeof AgingCandidates>
export const Filter = Schema.Struct({
  limit: Schema.optional(Schema.Number.check(Schema.isInt(), Schema.isBetween({ minimum: 1, maximum: LIMITS.page }))),
  cursor: Schema.optional(RequestID),
  text: Schema.optional(Text),
  lifecycle: Schema.optional(Lifecycle),
  protected: Schema.optional(Schema.Boolean),
  reviewStatus: Schema.optional(Schema.Literals(["pending", "acknowledged", "resolved"])),
  archive: Schema.optional(Schema.Boolean),
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export type Filter = Schema.Schema.Type<typeof Filter>
export const Summary = Schema.Struct({
  noteId: ID,
  conceptId: Schema.String,
  type: Schema.String,
  title: Schema.String,
  description: Schema.String,
  tags: Schema.Array(Schema.String),
  generatedAt: Schema.String,
  status: Status,
  lifecycle: Lifecycle,
  protected: Schema.Boolean,
  archived: Schema.Boolean,
  pendingReview: Schema.Boolean,
  documentRevision: Revision,
})
export type Summary = Schema.Schema.Type<typeof Summary>
export const ProjectionStatus = Schema.Struct({
  index: Schema.Literals(["current", "pending"]),
  memory: Schema.Literals(["pending", "synced", "unavailable"]),
  memoryDiagnostic: Schema.optional(MemoryDiagnostic),
})
export type ProjectionStatus = Schema.Schema.Type<typeof ProjectionStatus>
export type MemoryProjection = Pick<ProjectionStatus, "memory" | "memoryDiagnostic">

export function syncStatus(projection: ProjectionStatus) {
  return projection.index === "pending" ? "pending" as const : projection.memory
}

/** The aggregate describes only the authorized sources supplied by the caller. */
export function aggregateProjection(index: ProjectionStatus["index"], sources: readonly MemoryProjection[]): ProjectionStatus {
  const pending = sources.find((source) => source.memory === "pending")
  const unavailable = sources.find((source) => source.memoryDiagnostic?.state === "failed") ??
    sources.find((source) => source.memory === "unavailable")
  const recoverable = sources.find((source) => source.memoryDiagnostic?.retryable)
  return { index, ...(pending ?? recoverable ?? unavailable ?? { memory: "synced" as const }) }
}
export const RepoMaintenanceResult = Schema.Struct({
  target: Key,
  dryRun: Schema.Boolean,
  action: Schema.Literals(["inspect", "rebuild-index"]),
  performed: Schema.Boolean,
  bytesBefore: Schema.Number,
  bytesAfter: Schema.Number,
  limitBytes: Schema.Number,
  availableBytes: Schema.Number,
  purgeEnabled: Schema.Literal(false),
  policyStatus: Schema.Literal("retention-policy-required"),
  projectionStatus: ProjectionStatus,
})
export type RepoMaintenanceResult = Schema.Schema.Type<typeof RepoMaintenanceResult>
// Additive read DTOs. Missing management metadata on older servers grants no actions.
export const ManagementRights = Schema.Struct({
  setProtected: Schema.Boolean,
  setLifecycle: Schema.Boolean,
  flagForReview: Schema.Boolean,
  resolveReview: Schema.Boolean,
  restore: Schema.Boolean,
})
export const ReviewView = Schema.Struct({
  id: Schema.String.check(Schema.isPattern(/^review-[a-f0-9]{64}$/)),
  kind: Schema.String,
  status: Schema.Literals(["pending", "acknowledged", "resolved"]),
  confidence: Schema.Number,
  reason: Schema.String,
  source: Schema.String,
  ruleVersion: Schema.String,
  flaggedAt: DateTime,
  resolvedAt: Schema.optional(DateTime),
  relatedActions: Schema.Array(Schema.String),
})
export const Management = Schema.Struct({
  rights: ManagementRights,
  operationalRevision: Schema.Number,
  importance: Schema.Number,
  useCount: Schema.Number,
  reinforcementCount: Schema.Number,
  lastUsedAt: Schema.optional(DateTime),
  lastReinforcedAt: Schema.optional(DateTime),
  lastConfirmedAt: Schema.optional(DateTime),
  policyVersion: Schema.String,
  agingReasons: Schema.Array(Schema.String),
  reviews: Schema.Array(ReviewView).check(Schema.isMaxLength(32)),
})
export const HistoryQuery = Schema.Struct({
  cursor: Schema.optional(RequestID),
  limit: Schema.optional(Schema.Number.check(Schema.isInt(), Schema.isBetween({ minimum: 1, maximum: 20 }))),
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export type HistoryQuery = Schema.Schema.Type<typeof HistoryQuery>
export const AuditEntry = Schema.Struct({
  id: Schema.String,
  kind: Schema.String,
  actor: Schema.String,
  at: DateTime,
  reason: Schema.optional(Schema.String),
  before: Schema.optional(Schema.String),
  after: Schema.String,
  revisionBefore: Schema.optional(Revision),
  revisionAfter: Schema.optional(Revision),
  aggregatedCount: Schema.Number,
})
export const History = Schema.Struct({
  items: Schema.Array(AuditEntry).check(Schema.isMaxLength(20)),
  total: Schema.Number,
  generation: Revision,
  nextCursor: Schema.optional(RequestID),
})
export type History = Schema.Schema.Type<typeof History>
export const Rights = Schema.Struct({ read: Schema.Boolean, update: Schema.Boolean, archive: Schema.Boolean })
export const Detail = Schema.Struct({
  summary: Summary,
  document: Schema.String,
  body: Schema.String,
  effectiveRights: Rights,
  management: Schema.optional(Management),
  syncStatus: Schema.Literals(["pending", "synced", "unavailable"]),
  projectionStatus: ProjectionStatus,
})
export const Page = Schema.Struct({
  bundle: Schema.Struct({ id: Schema.NullOr(Schema.String), createdAt: Schema.Number, lastEntryAt: Schema.Number }),
  items: Schema.Array(Summary),
  total: Schema.Number,
  generation: Schema.String,
  nextCursor: Schema.optional(Schema.String),
  projectionStatus: ProjectionStatus,
})
export type Page = Schema.Schema.Type<typeof Page>
export const Index = Schema.Struct({
  markdown: Schema.String,
  total: Schema.Number,
  generation: Schema.String,
  nextCursor: Schema.optional(Schema.String),
  projectionStatus: ProjectionStatus,
})
export const ContentAssessment = Schema.Struct({
  state: Schema.Literals(["no-signal", "review-required"]),
  ruleVersion: Schema.Literal("journal-quality-v1"),
  fields: Schema.Array(Schema.Literals(["body", "description"])),
  factualVerification: Schema.Literal("not-assessed"),
})
export const Mutation = Schema.Struct({
  contentAssessment: Schema.optional(ContentAssessment),
  operationId: ID,
  noteId: ID,
  committed: Schema.Boolean,
  state: Schema.Literals(["prepared", "committed", "interrupted"]),
  documentRevision: Revision,
  operationalRevision: Schema.Number,
  syncStatus: Schema.Literals(["pending", "synced", "unavailable"]),
  projectionStatus: ProjectionStatus,
})
export type Mutation = Schema.Schema.Type<typeof Mutation>
export const CompactResult = Schema.Struct({
  state: Schema.Literals(["preview", "synthesis-pending", "archive-pending", "completed"]),
  planRevision: Revision,
  estimatedReductionBytes: Schema.Number,
  operationId: Schema.optional(ID),
  synthesis: Schema.optional(Mutation),
  sources: Schema.Array(Schema.Struct({
    noteId: ID,
    documentRevision: Revision,
    sourceBytes: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0)),
    graphConnections: Schema.NullOr(Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0))),
    archived: Schema.Boolean,
  })),
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export type CompactResult = Schema.Schema.Type<typeof CompactResult>
export const Handle = Schema.Struct({ requestId: RequestID, expiresAt: Schema.Number })
export class Error extends Schema.TaggedErrorClass<Error>()("JournalNoteError", {
  reason: Schema.Literals([
    "invalid-input",
    "forbidden",
    "not-found",
    "conflict",
    "payload-too-large",
    "journal-full",
    "io",
    "corrupt",
    "legacy-journal",
    "disabled",
  ]),
  code: Schema.String,
}) {}
export const fail = (reason: Error["reason"], code: string = reason): Error => new Error({ reason, code })

/** Trusted values supplied by the server authority, never decoded from HTTP or YAML. */
export interface Target {
  readonly key: string
  readonly projectKey?: string
  readonly projectRoot?: string
  readonly displayName: string
}
export interface Principal {
  readonly id: string
  readonly invoker: "operator" | "agent" | "runtime"
  readonly sessionID?: string
  readonly read: boolean
  readonly provenance: boolean
  readonly append: boolean
  readonly update: boolean
  readonly archive: boolean
  readonly setProtected?: boolean
  readonly setLifecycle?: boolean
  readonly review?: boolean
  readonly stats?: boolean
  readonly maintenance?: boolean
  readonly reinforce?: boolean
  readonly restore?: boolean
  readonly compact?: boolean
  readonly reconcile?: boolean
  readonly authorizationRevision: string
  readonly revalidate?: () => Promise<boolean>
  /** Server-only, bounded delegation; never decoded from a transport or a skill. */
  readonly delegation?:
    | {
        readonly task: "memory-maintenance"
        readonly key: string
        readonly action: "inspect" | "cool" | "archive"
        readonly noteId?: string
        readonly revision?: string
      }
    | {
        readonly task: "journalize-dream"
        readonly key: string
        readonly completionID: string
        readonly executionSessionID: string
      }
    | {
        readonly task: "journal-compact"
        readonly key: string
        readonly sourceNotes: readonly { readonly noteId: string; readonly revision: string }[]
      }
    | {
        /** Server-created receipt for a confirmed session placement. */
        readonly task: "session-placement"
        readonly key: string
        readonly sessionID: string
        readonly requestID: string
        readonly revision: number
      }
}

export * as Note from "./note"
