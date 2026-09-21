import { Schema } from "effect"

export const WORKSHOP_SCHEMA_VERSION = 1

export const ProposalStatus = Schema.Literals(["staged", "approved", "rejected"])
export type ProposalStatus = Schema.Schema.Type<typeof ProposalStatus>

export const Scope = Schema.Literals(["global", "project"])
export type Scope = Schema.Schema.Type<typeof Scope>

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
})
export interface ProposalMetadata extends Schema.Schema.Type<typeof ProposalMetadata> {}

export interface GlobalProposeInput {
  readonly agentID: string
  readonly name: string
  readonly content: string
  readonly description?: string
  readonly scope: "global"
  readonly projectPath?: never
}

export interface ProjectProposeInput {
  readonly agentID: string
  readonly name: string
  readonly content: string
  readonly description?: string
  readonly scope: "project"
  readonly projectPath: string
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

export class WorkshopError extends Schema.TaggedErrorClass<WorkshopError>()("WorkshopError", {
  reason: Schema.Literals([
    "already-exists",
    "conflict",
    "corrupt-staging",
    "invalid-input",
    "invalid-transition",
    "io",
    "missing",
  ]),
  path: Schema.optional(Schema.String),
  message: Schema.optional(Schema.String),
}) {}

export * as Schema from "./schema"
