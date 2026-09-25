/**
 * Goal Workshop — pure action table.
 *
 * §2.4 of POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN.md.
 *
 * The action table encodes the only three operations the workshop exposes
 * (`pause`, `resume`, `clear`) and statically maps each one against the
 * five possible goal statuses. The result is exhaustive: there are no
 * fallbacks for operations the types make inexpressible, and every
 * disabled result must surface the reason it cannot run.
 */

import type { GoalRecord, GoalStatus } from "./types"

export type GoalOp = "pause" | "resume" | "clear"

export type GoalConfirmationIntent =
  | { readonly kind: "pause"; readonly goal: GoalRecord }
  | { readonly kind: "resume"; readonly goal: GoalRecord }
  | { readonly kind: "clear"; readonly goal: GoalRecord; readonly notice?: string }

export type ActionResult =
  | { readonly kind: "disabled"; readonly reason: string }
  | { readonly kind: "confirm"; readonly intent: GoalConfirmationIntent }

const TERMINAL_NOTICE = "Goal is in a terminal state — clearing will discard its evidence."

type Cell = (goal: GoalRecord) => ActionResult

const PAUSE_ACTIVE: Cell = (goal) => ({ kind: "confirm", intent: { kind: "pause", goal } })

const RESUME_FROM_PAUSED: Cell = (goal) => ({ kind: "confirm", intent: { kind: "resume", goal } })

const CLEAR_ANY: Cell = (goal) => {
  const notice = goal.status === "complete" ? TERMINAL_NOTICE : undefined
  return { kind: "confirm", intent: { kind: "clear", goal, notice } }
}

const DISABLED_NOT_ACTIVE = "Only an active goal can be paused."
const DISABLED_NOT_PAUSED_OR_BLOCKED =
  "Resume applies to paused, blocked or budget-limited goals; the current goal is active."
const DISABLED_LIMITS_STILL_REACHED = "Raise the reached turn or token ceiling on the Limits tab before resuming."
const DISABLED_TERMINAL = "Goal is in a terminal state."

export const ACTION_TABLE: Readonly<Record<GoalStatus, Readonly<Record<GoalOp, Cell>>>> = {
  active: {
    pause: PAUSE_ACTIVE,
    resume: () => ({ kind: "disabled", reason: DISABLED_NOT_PAUSED_OR_BLOCKED }),
    clear: CLEAR_ANY,
  },
  paused: {
    pause: () => ({ kind: "disabled", reason: DISABLED_NOT_ACTIVE }),
    resume: RESUME_FROM_PAUSED,
    clear: CLEAR_ANY,
  },
  blocked: {
    pause: () => ({ kind: "disabled", reason: DISABLED_NOT_ACTIVE }),
    resume: RESUME_FROM_PAUSED,
    clear: CLEAR_ANY,
  },
  budget_limited: {
    pause: () => ({ kind: "disabled", reason: DISABLED_NOT_ACTIVE }),
    resume: (goal) =>
      goal.progress.turns >= goal.limits.maxTurns || goal.progress.tokens >= goal.limits.maxTokens
        ? { kind: "disabled", reason: DISABLED_LIMITS_STILL_REACHED }
        : RESUME_FROM_PAUSED(goal),
    clear: CLEAR_ANY,
  },
  complete: {
    pause: () => ({ kind: "disabled", reason: DISABLED_TERMINAL }),
    resume: () => ({ kind: "disabled", reason: DISABLED_TERMINAL }),
    clear: CLEAR_ANY,
  },
}

export function evaluate(goal: GoalRecord, op: GoalOp): ActionResult {
  return ACTION_TABLE[goal.status][op](goal)
}

export const __test = {
  ACTION_TABLE,
  DISABLED_NOT_ACTIVE,
  DISABLED_NOT_PAUSED_OR_BLOCKED,
  DISABLED_LIMITS_STILL_REACHED,
  DISABLED_TERMINAL,
  TERMINAL_NOTICE,
}
