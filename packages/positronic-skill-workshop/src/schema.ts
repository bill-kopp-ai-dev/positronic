import { Schema } from "effect"

export const WORKSHOP_SCHEMA_VERSION = 2

export const ProposalStatus = Schema.Literals(["staged", "approved", "rejected"])
export type ProposalStatus = Schema.Schema.Type<typeof ProposalStatus>

export const Scope = Schema.Literals(["global", "project"])
export type Scope = Schema.Schema.Type<typeof Scope>

/**
 * Operation carried by a proposal.
 *
 * - `create`: stage a new skill. v1 proposals default to `create`.
 * - `update`: replace the contents of an already-published skill.
 * - `delete`: remove an already-published skill.
 *
 * Approval behaves differently per operation: `create` publishes only if
 * the destination is missing; `update` publishes only if the destination
 * exists and the new content differs; `delete` removes the destination
 * atomically.
 */
export const ProposalOperation = Schema.Literals(["create", "update", "delete"])
export type ProposalOperation = Schema.Schema.Type<typeof ProposalOperation>

export const ProposalMetadata = Schema.Struct({
  schemaVersion: Schema.Literal(WORKSHOP_SCHEMA_VERSION),
  id: Schema.String,
  agentID: Schema.String,
  name: Schema.String,
  description: Schema.optional(Schema.String),
  scope: Scope,
  projectPath: Schema.optional(Schema.String),
  status: ProposalStatus,
  createdAt: Schema.String,
  decidedAt: Schema.optional(Schema.String),
  decisionNote: Schema.optional(Schema.String),
  operation: ProposalOperation,
  acknowledgeGlobal: Schema.optional(Schema.Boolean),
  idempotencyKey: Schema.optional(Schema.String),
  payloadHash: Schema.optional(Schema.String),
  expectedSkillHash: Schema.optional(Schema.String),
  approvalIntent: Schema.optional(Schema.Struct({ decidedAt: Schema.String, note: Schema.optional(Schema.String) })),
})
export interface ProposalMetadata extends Schema.Schema.Type<typeof ProposalMetadata> {}

export interface GlobalProposeInput {
  readonly idempotencyKey?: string
  readonly agentID: string
  readonly name: string
  readonly content: string
  readonly description?: string
  readonly scope: "global"
  readonly projectPath?: never
  readonly operation?: "create" | "update" | "delete"
  readonly acknowledgeGlobal?: boolean
}

export interface ProjectProposeInput {
  readonly idempotencyKey?: string
  readonly agentID: string
  readonly name: string
  readonly content: string
  readonly description?: string
  readonly scope: "project"
  readonly projectPath: string
  readonly operation?: "create" | "update" | "delete"
  readonly acknowledgeGlobal?: never
}

export type ProposeInput = GlobalProposeInput | ProjectProposeInput

export interface ProposalReference {
  readonly agentID: string
  readonly proposalID: string
}

export interface ListInput {
  readonly agentID?: string
  readonly status?: ProposalStatus
}

export interface ApproveInput extends ProposalReference {
  readonly note?: string
  readonly acknowledgeGlobal?: boolean
}

export interface RejectInput extends ProposalReference {
  readonly reason: string
}

export interface Proposal extends ProposalMetadata {
  readonly content: string
}

export type ProposalScopeLabel = "Global Skill" | "Local Skill"

export type ProposalSummary = Omit<ProposalMetadata, "schemaVersion"> & {
  readonly scopeLabel: ProposalScopeLabel
}

// --- Skill management -------------------------------------------------------

export const SkillScope = Schema.Literals(["global", "local"])
export type SkillScope = Schema.Schema.Type<typeof SkillScope>

export const SkillSummary = Schema.Struct({
  name: Schema.String,
  scope: SkillScope,
  path: Schema.String,
  description: Schema.optional(Schema.String),
  size: Schema.Number,
  mtime: Schema.Number,
})
export interface SkillSummary extends Schema.Schema.Type<typeof SkillSummary> {}

export const SkillFile = Schema.Struct({
  name: Schema.String,
  scope: SkillScope,
  path: Schema.String,
  description: Schema.optional(Schema.String),
  content: Schema.String,
  size: Schema.Number,
  mtime: Schema.Number,
})
export interface SkillFile extends Schema.Schema.Type<typeof SkillFile> {}

export const SkillListInput = Schema.Struct({
  scope: SkillScope,
  projectPath: Schema.optional(Schema.String),
})
export interface SkillListInput extends Schema.Schema.Type<typeof SkillListInput> {}

export const SkillShowInput = Schema.Struct({
  name: Schema.String,
  scope: SkillScope,
  projectPath: Schema.optional(Schema.String),
})
export interface SkillShowInput extends Schema.Schema.Type<typeof SkillShowInput> {}

export const SkillEditInput = Schema.Struct({
  name: Schema.String,
  scope: SkillScope,
  projectPath: Schema.optional(Schema.String),
  content: Schema.String,
  expectedMtime: Schema.Number,
  acknowledgeGlobal: Schema.optional(Schema.Boolean),
})
export interface SkillEditInput extends Schema.Schema.Type<typeof SkillEditInput> {}

export const SkillDeleteInput = Schema.Struct({
  name: Schema.String,
  scope: SkillScope,
  projectPath: Schema.optional(Schema.String),
  acknowledgeGlobal: Schema.optional(Schema.Boolean),
})
export interface SkillDeleteInput extends Schema.Schema.Type<typeof SkillDeleteInput> {}

export const DeletedSkill = Schema.Struct({
  name: Schema.String,
  scope: SkillScope,
  path: Schema.String,
  deletedAt: Schema.String,
})
export interface DeletedSkill extends Schema.Schema.Type<typeof DeletedSkill> {}

export class WorkshopError extends Schema.TaggedErrorClass<WorkshopError>()("WorkshopError", {
  reason: Schema.Literals([
    "already-exists",
    "conflict",
    "corrupt-staging",
    "forbidden-global-action",
    "invalid-input",
    "invalid-transition",
    "io",
    "missing",
  ]),
  path: Schema.optional(Schema.String),
  message: Schema.optional(Schema.String),
}) {}

export * as Schema from "./schema"
