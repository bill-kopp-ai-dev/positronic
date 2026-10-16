import type { Schema } from "effect"
import type * as Note from "./note"

export type Detail = Schema.Schema.Type<typeof Note.Detail>
export type Destination = "Active" | "Cold" | "Protected" | "Pending Review" | "Archived"
export type Step =
  | { kind: "SetLifecycle"; lifecycle: "active" | "cold" }
  | { kind: "SetProtected"; protected: true }
  | { kind: "Archive" }
  | { kind: "Restore" }
  | { kind: "FlagReview"; flagKind: Note.FlagReview["kind"]; confidence: number }
export type Plan =
  | { state: "no-change" }
  | { state: "blocked"; reason: "protected" | "management-unavailable" | "flag-input-required" | "invalid-flag-input" }
  | { state: "ready"; steps: readonly Step[] }
  | { state: "restore-first"; step: { kind: "Restore" }; destination: Destination }

const kinds: readonly Note.FlagReview["kind"][] = [
  "contradiction", "stale", "duplicate", "unsupported", "low-confidence", "superseded", "incomplete",
]

export function planTransition(
  detail: Detail,
  destination: Destination,
  flag?: { kind: Note.FlagReview["kind"]; confidence: number },
): Plan {
  const summary = detail.summary
  if (summary.archived) {
    if (destination === "Archived") return { state: "no-change" }
    return { state: "restore-first", step: { kind: "Restore" }, destination }
  }
  if (destination === "Archived") {
    if (summary.protected) return { state: "blocked", reason: "protected" }
    return { state: "ready", steps: [{ kind: "Archive" }] }
  }
  if (destination === "Protected") {
    return summary.protected ? { state: "no-change" } : { state: "ready", steps: [{ kind: "SetProtected", protected: true }] }
  }
  if (destination === "Active" || destination === "Cold") {
    const lifecycle = destination === "Active" ? "active" : "cold"
    if (summary.lifecycle === lifecycle) return { state: "no-change" }
    if (summary.protected) return { state: "blocked", reason: "protected" }
    return { state: "ready", steps: [{ kind: "SetLifecycle", lifecycle }] }
  }
  if (!detail.management) return { state: "blocked", reason: "management-unavailable" }
  if (detail.management.reviews.some((review) => review.status === "pending")) return { state: "no-change" }
  if (!flag) return { state: "blocked", reason: "flag-input-required" }
  if (!kinds.includes(flag.kind) || !Number.isFinite(flag.confidence) || flag.confidence < 0 || flag.confidence > 1)
    return { state: "blocked", reason: "invalid-flag-input" }
  return { state: "ready", steps: [{ kind: "FlagReview", flagKind: flag.kind, confidence: flag.confidence }] }
}

export function grantsFor(step: Step, detail: Detail): readonly string[] {
  const missing: string[] = []
  const rights = detail.management?.rights
  if (step.kind === "Archive") {
    if (!detail.effectiveRights.archive) missing.push("effectiveRights.archive")
    if (detail.summary.archived) missing.push("note-not-archived")
    if (detail.summary.protected) missing.push("note-protected")
  } else if (step.kind === "Restore") {
    if (!rights) missing.push("management.rights.restore")
    else if (!rights.restore) missing.push("management.rights.restore")
    if (!detail.summary.archived) missing.push("note-not-archived")
  } else if (step.kind === "SetProtected") {
    if (!rights) missing.push("management.rights.setProtected")
    else if (!rights.setProtected) missing.push("management.rights.setProtected")
    if (detail.summary.archived) missing.push("note-archived")
  } else if (step.kind === "SetLifecycle") {
    if (!rights) missing.push("management.rights.setLifecycle")
    else if (!rights.setLifecycle) missing.push("management.rights.setLifecycle")
    if (detail.summary.archived) missing.push("note-archived")
    if (detail.summary.protected) missing.push("note-protected")
  } else {
    if (!rights) missing.push("management.rights.flagForReview")
    else if (!rights.flagForReview) missing.push("management.rights.flagForReview")
    if (detail.summary.archived) missing.push("note-archived")
  }
  return [...new Set(missing)]
}
