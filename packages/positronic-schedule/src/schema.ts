import { Schema } from "effect"

export const SCHEDULE_SCHEMA_VERSION = 1

export const ScheduleKind = Schema.Literals(["cron", "interval", "once"])
export type ScheduleKind = Schema.Schema.Type<typeof ScheduleKind>

export const TriggerKind = Schema.Literals(["wake_session", "run_skill", "notify_only", "fixed_shell"])
export type TriggerKind = Schema.Schema.Type<typeof TriggerKind>

/** Absolute deadline cap shared with the V2 shell supervisor. */
export const SHELL_DEADLINE_MAX_MS = 30 * 60 * 1000

export const ScheduleAction = Schema.Literals(["shell"])
export type ScheduleAction = Schema.Schema.Type<typeof ScheduleAction>

/** Missing generation is the original v1 contract and must retain its fingerprint. */
export const ScheduleTarget = Schema.Union([
  Schema.Struct({ generation: Schema.Literal("v1"), sessionID: Schema.String.check(Schema.isMinLength(1)) }),
  Schema.Struct({
    generation: Schema.Literal("v2"),
    sessionID: Schema.String.check(Schema.isMinLength(1)),
    projectKey: Schema.String.check(Schema.isMinLength(1)),
    projectPath: Schema.String.check(Schema.isMinLength(1)),
    placementRevision: Schema.optional(Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0))),
  }),
])
export type ScheduleTarget = Schema.Schema.Type<typeof ScheduleTarget>

export const ScheduleReceiptStage = Schema.Literals([
  "intent-recorded",
  "admitted",
  "promoted",
  "running",
  "succeeded",
  "blocked",
  "skipped",
  "cancelled",
  "failed",
  "uncertain",
])
export type ScheduleReceiptStage = Schema.Schema.Type<typeof ScheduleReceiptStage>

export const ScheduleReceiptEvent = Schema.Struct({
  at: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0)),
  stage: ScheduleReceiptStage,
})
export type ScheduleReceiptEvent = Schema.Schema.Type<typeof ScheduleReceiptEvent>

export const ScheduleReceipt = Schema.Struct({
  scheduleID: Schema.String.check(Schema.isMinLength(1)),
  runID: Schema.String.check(Schema.isMinLength(1)),
  occurrenceAt: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0)),
  action: Schema.Literal("wake_session"),
  generation: Schema.Literal("v2"),
  stage: ScheduleReceiptStage,
  revision: Schema.String.check(Schema.isMinLength(1)),
  authorizationScope: Schema.String.check(Schema.isMinLength(1)),
  sessionID: Schema.String.check(Schema.isMinLength(1)),
  parentSessionID: Schema.optional(Schema.String.check(Schema.isMinLength(1))),
  childSessionID: Schema.optional(Schema.String.check(Schema.isMinLength(1))),
  sessionDirectory: Schema.String.check(Schema.isMinLength(1)),
  projectKey: Schema.String.check(Schema.isMinLength(1)),
  projectPath: Schema.String.check(Schema.isMinLength(1)),
  placementRevision: Schema.optional(Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0))),
  messageID: Schema.String.check(Schema.isMinLength(1)),
  delivery: Schema.Literal("queue"),
  payloadHash: Schema.String.check(Schema.isMinLength(1)),
  admissionSequence: Schema.optional(Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0))),
  updatedAt: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0)),
  events: Schema.optional(Schema.Array(ScheduleReceiptEvent)),
})
export interface ScheduleReceipt extends Schema.Schema.Type<typeof ScheduleReceipt> {}

export const AuthorizationGrant = Schema.Struct({
  permission: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(200)),
  pattern: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(500)),
})
export type AuthorizationGrant = Schema.Schema.Type<typeof AuthorizationGrant>

export const RunStatus = Schema.Literals(["running", "succeeded", "failed", "skipped", "blocked", "uncertain"])
export type RunStatus = Schema.Schema.Type<typeof RunStatus>

export const RunReasonCode = Schema.Literals(["grants-absent", "approval-stale", "policy-ask", "policy-deny"])
export type RunReasonCode = Schema.Schema.Type<typeof RunReasonCode>

export const Schedule = Schema.Struct({
  schemaVersion: Schema.Literal(SCHEDULE_SCHEMA_VERSION),
  id: Schema.String.check(Schema.isMinLength(1)),
  name: Schema.String.check(Schema.isMinLength(1)),
  enabled: Schema.Boolean,
  kind: ScheduleKind,
  trigger: TriggerKind,
  /** Empty only for a fixed shell action. Prompt actions still require text. */
  prompt: Schema.String,
  action: Schema.optional(ScheduleAction),
  command: Schema.optional(Schema.String),
  shell: Schema.optional(Schema.String),
  location: Schema.optional(Schema.String),
  directory: Schema.optional(Schema.String),
  deadlineMs: Schema.optional(Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(1), Schema.isLessThanOrEqualTo(SHELL_DEADLINE_MAX_MS))),
  /** Device and inode observed when the fixed shell was approved. Not part of the execution digest. */
  directoryIdentity: Schema.optional(Schema.String),
  cron: Schema.optional(Schema.String),
  intervalMs: Schema.optional(Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(60_000))),
  runAt: Schema.optional(Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0))),
  projectKey: Schema.optional(Schema.String),
  projectPath: Schema.optional(Schema.String),
  sessionID: Schema.optional(Schema.String),
  target: Schema.optional(ScheduleTarget),
  authorizationInvalidatedAt: Schema.optional(Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0))),
  skill: Schema.optional(Schema.String),
  grants: Schema.optional(Schema.Array(AuthorizationGrant)),
  approvalFingerprint: Schema.optional(Schema.String),
  createdAt: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0)),
  updatedAt: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0)),
})
export interface Schedule extends Schema.Schema.Type<typeof Schedule> {}

export const ScheduleRun = Schema.Struct({
  id: Schema.String.check(Schema.isMinLength(1)),
  scheduleID: Schema.String.check(Schema.isMinLength(1)),
  startedAt: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0)),
  finishedAt: Schema.optional(Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0))),
  status: RunStatus,
  detail: Schema.optional(Schema.String),
  reasonCode: Schema.optional(RunReasonCode),
  attempts: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(1)),
  events: Schema.optional(Schema.Array(Schema.Struct({
    at: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0)),
    status: RunStatus,
    attempt: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(1)),
    detail: Schema.optional(Schema.String),
    reasonCode: Schema.optional(RunReasonCode),
  }))),
  receipt: Schema.optional(ScheduleReceipt),
})
export interface ScheduleRun extends Schema.Schema.Type<typeof ScheduleRun> {}

export interface CreateInput {
  readonly name: string
  readonly kind: ScheduleKind
  readonly trigger: TriggerKind
  readonly prompt?: string
  readonly action?: ScheduleAction
  readonly command?: string
  readonly shell?: string
  readonly location?: string
  readonly directory?: string
  readonly deadlineMs?: number
  readonly cron?: string
  readonly intervalMs?: number
  readonly runAt?: number
  readonly projectKey?: string
  readonly projectPath?: string
  readonly sessionID?: string
  readonly target?: ScheduleTarget
  readonly skill?: string
  readonly grants?: readonly AuthorizationGrant[]
}

export class ScheduleError extends Schema.TaggedErrorClass<ScheduleError>()("ScheduleError", {
  reason: Schema.Literals([
    "already-exists",
    "corrupt-definition",
    "invalid-cron",
    "invalid-input",
    "io",
    "missing",
    "not-due",
    "stale-definition",
    "authorization-confirmation-required",
  ]),
  path: Schema.optional(Schema.String),
  message: Schema.optional(Schema.String),
}) {}

export * as Schema from "./schema"
