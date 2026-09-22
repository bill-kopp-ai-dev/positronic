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
 * The Skill Workshop TUI has three primary tabs and a fourth confirm
 * overlay for global mutations. The state machine keeps the left/right
 * panes in lock-step: only one mode is active at a time, and the
 * keymap is bound to the active mode through `useSkillsBindings`.
 */
export type Mode =
  | "browse"
  | "filter"
  | "tabs"
  | "tab-staging"
  | "tab-global"
  | "tab-local"
  | "confirm-global"
  | "confirm-reject"
  | "edit"
  | "loading"
  | "error"

/**
 * The four ASCII wireframes required by Épico 5. The TUI renderer
 * only needs the small `width × height` boxes to keep the layout
 * readable at 80×24; larger terminals expand the panes by `flexGrow`.
 */
export const WIREFRAMES = {
  staging: "staging-tab",
  global: "global-tab",
  local: "local-tab",
  confirm: "confirm-global",
} as const
