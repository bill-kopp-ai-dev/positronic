import { Schema } from "effect"

export const POLICY_SCHEMA_VERSION = 2

export const Action = Schema.Literals(["allow", "deny", "ask", "inherit"])
export type Action = Schema.Schema.Type<typeof Action>

export const EffectiveAction = Schema.Literals(["allow", "deny", "ask"])
export type EffectiveAction = Schema.Schema.Type<typeof EffectiveAction>

export const Trust = Schema.Literals(["full", "minimal", "default"])
export type Trust = Schema.Schema.Type<typeof Trust>

export const Rule = Schema.Struct({
  permission: Schema.String.check(Schema.isMinLength(1)),
  pattern: Schema.String.check(Schema.isMinLength(1)),
  action: Action,
})
export interface Rule extends Schema.Schema.Type<typeof Rule> {}

export const TrustedCatalog = Schema.Struct({ reference: Schema.String, digest: Schema.String })
export type TrustedCatalog = Schema.Schema.Type<typeof TrustedCatalog>

export const Document = Schema.Struct({
  schemaVersion: Schema.optional(Schema.Literals([1, POLICY_SCHEMA_VERSION])),
  trust: Schema.optional(Trust),
  default: Schema.optional(Action),
  rules: Schema.optional(Schema.Array(Rule)),
  mcp: Schema.optional(Schema.Struct({ trustedCatalogs: Schema.Array(TrustedCatalog) })),
})
export interface Document extends Schema.Schema.Type<typeof Document> {}

export const Scope = Schema.Literals(["global", "project", "workspace", "session", "schedule", "inherited"])
export type Scope = Schema.Schema.Type<typeof Scope>

export const Decision = Schema.Struct({
  action: EffectiveAction,
  scope: Scope,
  trust: Trust,
  matched: Schema.optional(Rule),
})
export interface Decision extends Schema.Schema.Type<typeof Decision> {}

export const AuditEvent = Schema.Struct({
  ts: Schema.String,
  level: Schema.Literal("info"),
  permission: Schema.String,
  pattern: Schema.String,
  action: EffectiveAction,
  scope: Scope,
  projectKey: Schema.optional(Schema.String),
  sessionID: Schema.optional(Schema.String),
  scheduleID: Schema.optional(Schema.String),
  scheduleRunID: Schema.optional(Schema.String),
  acknowledgedBy: Schema.optional(Schema.String),
  callID: Schema.optional(Schema.String),
})
export interface AuditEvent extends Schema.Schema.Type<typeof AuditEvent> {}

export interface AuthorizeInput {
  readonly permission: string
  readonly pattern: string
  readonly projectPath?: string
  readonly workspaceID?: string
  readonly sessionID?: string
  readonly scheduleID?: string
  readonly scheduleRunID?: string
  readonly callID?: string
  readonly inheritedRules?: readonly Rule[]
  readonly scheduleRules?: readonly Rule[]
}

export class PolicyError extends Schema.TaggedErrorClass<PolicyError>()("PolicyError", {
  reason: Schema.Literals(["corrupt-policy", "invalid-input", "io"]),
  path: Schema.optional(Schema.String),
  message: Schema.optional(Schema.String),
}) {}

export * as Schema from "./schema"
