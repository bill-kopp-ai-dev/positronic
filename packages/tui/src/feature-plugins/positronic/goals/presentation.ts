import { evaluate } from "./actions"
import type { GoalRecord, GoalStatus } from "./types"
import type { StatusKind } from "../projects/chrome"

/** Visible continuation state. Opening the workshop only reads this. */
export function continuationView(goal: GoalRecord): { readonly optIn: "off" | "on"; readonly label: string; readonly reason?: string } {
  const optIn = goal.continuation === "on" ? "on" : "off"
  if (goal.status === "paused") return { optIn, label: "paused", reason: goal.reason }
  if (goal.status === "budget_limited") return { optIn, label: "limited", reason: goal.reason }
  if (goal.status === "complete") return { optIn, label: "complete", reason: goal.reason }
  if (goal.status === "blocked") return { optIn, label: statusLabel(goal.status), reason: goal.reason }
  if (goal.review?.state === "started") return { optIn, label: "reviewing", reason: goal.review.reason }
  if (goal.review?.reason === "waiting-human") return { optIn, label: "waiting for a person", reason: goal.review.reason }
  return { optIn, label: statusLabel(goal.status), reason: goal.reason ?? goal.review?.reason }
}

export function statusLabel(status: GoalStatus): string {
  return status === "budget_limited" ? "Budget limited" : status[0]!.toUpperCase() + status.slice(1)
}

export function statusKind(status: GoalStatus): StatusKind {
  if (status === "active") return "saved"
  if (status === "blocked") return "error"
  if (status === "complete") return "info"
  return "warn"
}

export function actionHint(goal: GoalRecord): string {
  return (["pause", "resume", "clear"] as const)
    .filter((op) => evaluate(goal, op).kind === "confirm")
    .map((op) => `${op[0]} ${op}`)
    .join(" · ")
}

export function ageLabel(time: number, now = Date.now()): string {
  const minutes = Math.max(0, Math.floor((now - time) / 60_000))
  if (minutes < 1) return "just now"
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.floor(hours / 24)}d ago`
}

export function timestamp(time: number): string {
  return `${new Date(time).toISOString().slice(0, 16).replace("T", " ")} UTC`
}

export function durationLabel(seconds: number): string {
  if (seconds % 3600 === 0) return `${seconds / 3600} h`
  if (seconds % 60 === 0) return `${seconds / 60} min`
  return `${seconds} sec`
}
