export * as DeploymentSchema from "./deployment-schema"

import { Schema } from "effect"

const strict = { parseOptions: { onExcessProperty: "error" as const } }

export const ID = Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9_-]{1,128}$/))
export const Digest = Schema.String.check(Schema.isPattern(/^sha256:[a-f0-9]{64}$/))

/** The deployment target is explicit; no other target is accepted. */
export const Target = Schema.Literals(["agent", "executor"])

/** Identity of the host executable a candidate release ships, when the target is
 * the executor. The digest names the exact bytes the host must install. */
export const HostExecutor = Schema.Struct({
  digest: Digest,
  version: Schema.String.check(Schema.isMinLength(1)),
}).annotate(strict)
export type HostExecutor = typeof HostExecutor.Type

/** Candidate artifact identity: the immutable image plus the build record that produced it. */
export const Candidate = Schema.Struct({
  imageId: Digest,
  buildRecord: Digest,
  version: Schema.String.check(Schema.isMinLength(1)),
  hostExecutor: Schema.optional(HostExecutor),
}).annotate(strict)
export type Candidate = typeof Candidate.Type

/** Previous release identity: what the driver must be able to restore after a failed cut. */
export const Previous = Schema.Struct({
  release: Digest,
  config: Digest,
}).annotate(strict)
export type Previous = typeof Previous.Type

/**
 * Canonical deployment request. It carries identities only: no filesystem path and
 * no Docker argv crosses this boundary, so the host driver resolves every path
 * from its own configuration.
 */
export const Request = Schema.Struct({
  id: ID,
  sessionID: ID,
  target: Target,
  candidate: Candidate,
  previous: Previous,
}).annotate(strict)

export const State = Schema.Literals([
  "awaiting-barrier",
  "admitted",
  "releasing",
  "drained",
  "switching",
  "verifying",
  "finalizing-success",
  "finalizing-rollback",
  "finalizing-cancellation",
  "rolling-back",
  "succeeded",
  "rolled-back",
  "cancelled",
  "needs-manual-recovery",
])
export type State = typeof State.Type

export const terminal = new Set<State>(["succeeded", "rolled-back", "cancelled"])

/** Status and reconciliation requests identify the original session and target. */
export const Lookup = Schema.Struct({
  requestId: ID,
  sessionID: ID,
  target: Target,
}).annotate(strict)

export const Transition = Schema.Struct({ state: State, at: Schema.Number })

export const Codes = [
  "deployment-unavailable",
  "deployment-denied",
  "deployment-conflict",
  "deployment-not-found",
  "deployment-invalid-request",
  "deployment-not-authorized",
  "deployment-busy",
] as const

/** Durable status of a deployment request, as observed after any reconnect. */
export const Status = Schema.Struct({
  requestId: ID,
  state: State,
  request: Request,
  authorization: Schema.optional(Digest),
  observed: Schema.optional(Schema.Literals(["candidate", "previous", "unknown"])),
  code: Schema.optional(Schema.String),
  createdAt: Schema.Number,
  updatedAt: Schema.optional(Schema.Number),
  transitions: Schema.Array(Transition),
}).annotate(strict)
export type Status = typeof Status.Type
