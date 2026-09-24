export type SkillScope = "global" | "local"

export type SkillSummary = {
  name: string
  scope: SkillScope
  path: string
  description?: string
  size: number
  mtime: number
}

export type SkillFile = SkillSummary & {
  content: string
}

export type SkillListResponse = { skills: SkillSummary[] }

export type SkillShowResponse = SkillFile

export type SkillEditRequest = {
  name: string
  scope: SkillScope
  projectPath?: string
  content: string
  expectedMtime: number
  acknowledgeGlobal?: boolean
}

export type SkillDeleteRequest = {
  name: string
  scope: SkillScope
  projectPath?: string
  acknowledgeGlobal?: boolean
}

export type SkillDeleteResponse = {
  name: string
  scope: SkillScope
  path: string
  deletedAt: string
}

export type ProposalSummary = {
  id: string
  agentID: string
  name: string
  scope: "global" | "project"
  scopeLabel: "Global Skill" | "Local Skill"
  status: "staged" | "approved" | "rejected"
  operation: "create" | "update" | "delete"
  createdAt: string
  decidedAt?: string
  decisionNote?: string
  description?: string
}

export type ProposalListResponse = { proposals: ProposalSummary[] }

export type ProposalInspectResponse = ProposalSummary & { content: string }

export type ApproveRequest = { note?: string; acknowledgeGlobal?: boolean }

export type RejectRequest = { reason: string }

/**
 * The Skills Navigator state machine (v2).
 *
 * `activeTab` and `pane` are orthogonal states. `mode` is reserved for
 * the transient overlays and `$EDITOR` flow; it never describes which
 * primary tab or pane is selected. This eliminates the legacy
 * `mode === "tab-staging"` / `"tab-global"` / `"tab-local"` triad that
 * duplicated `activeTab`.
 */
export type Mode =
  | "browse"
  | "filter"
  | "help"
  | "confirm-typed-phrase"
  | "confirm-reject"
  | "edit"

export type Pane = "list" | "detail"

export type DetailTab = "skill-md" | "frontmatter" | "meta"
