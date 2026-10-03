import { Schema } from "effect"

export const VERSION = 1
const Timestamp = Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0))

export const Definition = Schema.Struct({
  schemaVersion: Schema.Literal(VERSION),
  id: Schema.String.check(Schema.isMinLength(1)),
  sessionID: Schema.String.check(Schema.isMinLength(1)),
  directory: Schema.String.check(Schema.isMinLength(1)),
  everyMs: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(60_000)),
  prompt: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(8_000)),
  enabled: Schema.Boolean,
  revision: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(1)),
  createdAt: Timestamp,
  updatedAt: Timestamp,
})
export interface Definition extends Schema.Schema.Type<typeof Definition> {}

export const WithNextRun = Schema.Struct({
  heartbeat: Definition,
  nextRunAt: Schema.NullOr(Timestamp),
  lastRunAt: Schema.NullOr(Timestamp),
})
export interface WithNextRun extends Schema.Schema.Type<typeof WithNextRun> {}

export const RunStatus = Schema.Literals(["reserved", "running", "succeeded", "failed", "skipped"])
export type RunStatus = Schema.Schema.Type<typeof RunStatus>

export const Run = Schema.Struct({
  id: Schema.String,
  heartbeatID: Schema.String,
  sessionID: Schema.String,
  revision: Schema.Number,
  scheduledFor: Timestamp,
  reservedAt: Timestamp,
  enteredAt: Schema.NullOr(Timestamp),
  finishedAt: Schema.NullOr(Timestamp),
  status: RunStatus,
  detail: Schema.NullOr(Schema.String),
})
export interface Run extends Schema.Schema.Type<typeof Run> {}

export class HeartbeatError extends Schema.TaggedErrorClass<HeartbeatError>()("HeartbeatError", {
  reason: Schema.Literals(["invalid-input", "corrupt-definition", "missing", "busy", "io"]),
  path: Schema.optional(Schema.String),
  message: Schema.optional(Schema.String),
}) {}

export interface SetInput {
  readonly sessionID: string
  readonly directory: string
  readonly everyMs: number
  readonly prompt: string
}
