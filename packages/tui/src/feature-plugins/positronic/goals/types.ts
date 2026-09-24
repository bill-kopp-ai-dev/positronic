/**
 * Goal Workshop — pure types.
 *
 * §2.3 of POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN.md. This file
 * contains only types and the goal HTTP contracts mirrored from the
 * server. It must remain free of JSX, TuiPluginApi references and side
 * effects so the action table and the bindings can be unit-tested in
 * isolation.
 */

export type GoalStatus = "active" | "paused" | "blocked" | "budget_limited" | "complete"

export type GoalRecord = {
  readonly schemaVersion: 1
  readonly id: string
  readonly sessionID: string
  readonly projectKey: string
  readonly projectPath: string
  readonly displayName: string
  readonly objective: string
  readonly status: GoalStatus
  readonly createdAt: number
  readonly updatedAt: number
  readonly progress: {
    readonly turns: number
    readonly tokens: number
    readonly noProgressTurns: number
  }
  readonly limits: {
    readonly maxTurns: number
    readonly maxDurationSeconds: number
    readonly maxTokens: number
    readonly maxNoProgressTurns: number
    readonly minProgressTokens: number
  }
  readonly reason?: string
}

export type GoalReadResponse = { readonly goal?: GoalRecord }

export type GoalMutationResponse = { readonly goal: GoalRecord }

export type GoalClearResponse = { readonly cleared: boolean }

export type GoalPauseRequest = { readonly reason?: string }

export type GoalErrorReason =
  | "invalid-input"
  | "missing"
  | "invalid-transition"
  | "active-goal-exists"
  | "corrupt-state"
  | "io"
  | "evidence-required"

export type Mode = "browse" | "help" | "confirm-pause" | "confirm-resume" | "confirm-clear"
export type Pane = "list" | "detail"
export type DetailTab = "status" | "lifecycle" | "history" | "meta"

export type MutationState = "idle" | "loading" | "error"

export type GoalWorkshopState = {
  readonly pane: Pane
  readonly detailTab: DetailTab
  readonly mode: Mode
  readonly pauseReason: string
  readonly confirmInput: string
  readonly mutation: MutationState
  readonly mutationError?: string
}
