import { Schema } from "effect"

export * as RuntimePolicySchema from "./runtime-policy-schema"

const strict = { parseOptions: { onExcessProperty: "error" as const } }
export const Name = Schema.String.check(Schema.isPattern(/^[a-z0-9][a-z0-9_-]{0,62}$/))
export const ID = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/))
const Limit = Schema.Number.check(Schema.isInt(), Schema.isBetween({ minimum: 1, maximum: 3_600_000 }))
export const MaintenanceFields = {
  network: Schema.Literals(["default", "none"]),
  platform: Schema.Literals(["linux/amd64", "linux/arm64"]),
  timeoutMs: Limit,
  maxFiles: Limit,
  maxBytes: Schema.Number.check(Schema.isInt(), Schema.isBetween({ minimum: 1, maximum: 1024 * 1024 * 1024 })),
  localBases: Schema.Array(ID).check(Schema.isMaxLength(16)),
  rejectSeverities: Schema.Array(Schema.Literals(["LOW", "MEDIUM", "HIGH", "CRITICAL"])).check(Schema.isMaxLength(4)),
}
export const MaintenanceOverride = Schema.Struct({
  localBases: Schema.optional(MaintenanceFields.localBases),
  network: Schema.optional(MaintenanceFields.network),
  platform: Schema.optional(MaintenanceFields.platform),
  timeoutMs: Schema.optional(Limit),
  maxFiles: Schema.optional(Limit),
  maxBytes: Schema.optional(MaintenanceFields.maxBytes),
  rejectSeverities: Schema.optional(MaintenanceFields.rejectSeverities),
}).annotate(strict)
export const VcsOverride = Schema.Struct({
  checksProfile: Schema.optional(Name),
  timeoutMs: Schema.optional(Limit),
  maxFiles: Schema.optional(Limit),
  maxBytes: Schema.optional(MaintenanceFields.maxBytes),
  maxCommits: Schema.optional(Schema.Number.check(Schema.isInt(), Schema.isBetween({ minimum: 1, maximum: 10000 }))),
}).annotate(strict)
export const Selection = Schema.Struct({
  version: Schema.Literal(1),
  family: Schema.Literals(["maintenance", "vcs"]),
  scope: Schema.Literals(["project", "defaults"]),
  project: Schema.optional(Name),
  target: Schema.optional(Name),
}).annotate(strict)
export const Update = Schema.Struct({
  ...Selection.fields,
  expectedRevision: ID,
  set: Schema.Union([MaintenanceOverride, VcsOverride]),
  reset: Schema.Array(
    Schema.Literals([
      "localBases",
      "network",
      "platform",
      "timeoutMs",
      "maxFiles",
      "maxBytes",
      "rejectSeverities",
      "checksProfile",
      "maxCommits",
    ]),
  ).check(Schema.isMaxLength(8)),
  // Rollback references an executor-owned backup receipt, never an external path.
  rollbackOf: Schema.optional(ID),
}).annotate(strict)
export const Operation = Schema.Struct({ ...Selection.fields, requestId: ID }).annotate(strict)
export const Claim = Schema.Struct({
  version: Schema.Literal(1),
  action: Schema.Literals(["get", "update", "status"]),
  resource: Schema.String,
  payloadHash: ID,
  sessionID: Schema.String.check(Schema.isPattern(/^[A-Za-z0-9_-]{1,128}$/)),
  requestId: ID,
  expiresAt: Schema.Number.check(Schema.isInt(), Schema.isBetween({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER })),
  signature: Schema.String.check(Schema.isMaxLength(128)),
}).annotate(strict)
export const Envelope = Schema.Struct({ input: Schema.Unknown, authorization: Claim }).annotate(strict)
export const Receipt = Schema.Struct({
  requestId: ID,
  sessionID: Schema.String,
  selection: Selection,
  payloadHash: ID,
  before: ID,
  after: ID,
  state: Schema.Literals(["admitted", "persisted", "applied", "rejected", "recovery-pending"]),
  createdAt: Schema.String,
  updatedAt: Schema.String,
  code: Schema.optional(Schema.String),
  delta: Schema.Array(Schema.String),
}).annotate(strict)
export const View = Schema.Struct({
  selection: Selection,
  persistedRevision: ID,
  loadedRevision: Schema.NullOr(ID),
  state: Schema.Literals(["applied", "reload-failed"]),
  values: Schema.Record(Schema.String, Schema.Unknown),
  origins: Schema.Record(Schema.String, Schema.String),
  editableFields: Schema.Array(Schema.String),
  checkProfiles: Schema.Array(Name),
  checksSummary: Schema.optional(Schema.Struct({
    type: Schema.Literals(["hook", "none"]),
    profile: Schema.String.check(Schema.isMaxLength(128)),
    origin: Schema.String.check(Schema.isMaxLength(64)),
    hook: Schema.optional(Schema.String.check(Schema.isMaxLength(240))),
    dependencyCount: Schema.Number.check(Schema.isInt(), Schema.isBetween({ minimum: 0, maximum: 256 })),
    runtime: Schema.optional(Schema.Literal("bun")),
  }).annotate(strict)),
  projectConfiguration: Schema.optional(Schema.Literal(".positronic/project.json")),
}).annotate(strict)
export const Codes = [
  "policy-unavailable",
  "policy-denied",
  "invalid-request",
  "revision-conflict",
  "request-conflict",
  "job-not-found",
  "capacity",
  "reload-failed",
  "recovery-pending",
] as const
export class PolicyError extends Error {
  constructor(readonly code: (typeof Codes)[number]) {
    super(`Runtime policy: ${code}`)
  }
}
export function resource(input: typeof Selection.Type) {
  return input.scope === "defaults" ? `defaults/${input.family}` : `${input.project}/${input.family}/${input.target}`
}
