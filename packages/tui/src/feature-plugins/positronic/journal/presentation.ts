import type { Note } from "@positronic/journal/note"
import stripAnsi from "strip-ansi"
import { JournalRequestError } from "./api"

export function sanitize(value: string) {
  return stripAnsi(value).replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, "")
}

export function describeError(cause: unknown) {
  if (!(cause instanceof JournalRequestError)) return "Journal unavailable. F5 retry."
  if (cause.status === 401 || cause.status === 403) return "Access forbidden. Check journal authorization."
  if (cause.reason === "legacy-journal" || cause.code === "legacy-conversion-required")
    return "Legacy journal: manual OKF conversion required."
  if (cause.reason === "corrupt") return "Corrupt journal storage. Operator review required."
  if (cause.reason === "disabled") return "Journal OKF unavailable: capability disabled on this server."
  if (cause.status === 409) return "Conflict: journal changed. F5 reload and review the current revision."
  if (cause.status === 404) return "Journal resource unavailable for this principal."
  if (cause.code === "invalid-response" || cause.code === "response-limit")
    return "Journal response incompatible or exceeds the client limit."
  return "Journal request failed. F5 retry."
}

export function bytes(value: number) {
  return value < 1024
    ? `${value} B`
    : value < 1024 * 1024
      ? `${(value / 1024).toFixed(1)} KiB`
      : `${(value / 1024 / 1024).toFixed(1)} MiB`
}

export function filterLabel(filter: string) {
  return filter === "Pending Review" ? "Needs review" : filter
}

export function noteState(note: Note.Summary) {
  return [
    note.archived ? "Archived" : note.lifecycle === "cold" ? "Cold" : "Active",
    ...(note.protected ? ["Protected"] : []),
    ...(note.pendingReview ? ["Review pending"] : []),
  ].join(" · ")
}

export function noteContext(note: Note.Summary, filter?: string) {
  // generatedAt can be an import timestamp for legacy documents, never an event date.
  const parsed = new Date(note.generatedAt)
  const date = Number.isFinite(parsed.getTime())
    ? parsed.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
    : sanitize(note.generatedAt)
  return [
    `Generated ${date}`,
    ...(note.protected && filter && filter !== "Protected" ? ["Protected"] : []),
    ...(note.pendingReview && filter && filter !== "Pending Review" ? ["Review"] : []),
    ...(note.archived && filter && filter !== "Archived" ? ["Archived"] : []),
  ].join(" · ")
}

export function usageBar(used: number, limit: number) {
  const ratio = limit > 0 ? Math.max(0, used / limit) : 0
  const filled = Math.min(16, Math.round(ratio * 16))
  return `[${"█".repeat(filled)}${"░".repeat(16 - filled)}] ${limit > 0 ? Math.round(ratio * 100) + "%" : "limit unavailable"}`
}

export function memoryDiagnostic(value?: Note.MemoryDiagnostic) {
  if (!value) return ""
  const messages: Record<Note.MemoryDiagnostic["state"], string> = {
    queued: "Memory queued; synchronization will retry automatically.",
    retrying: "Memory retry scheduled after a projection failure.",
    synced: "Memory publication confirmed.",
    "not-enqueued": "Memory has no projection intent for this revision. Operator review required.",
    failed: "Memory projection stopped after a terminal failure. Operator review required.",
    unavailable: "Global Memory unavailable. Check Memory status.",
    ineligible: "This note is not eligible for Memory recall (lifecycle, archive, review or suppression).",
    stale: "Memory status belongs to another revision. F5 reload and review.",
  }
  return messages[value.state] +
    (value.available === false && value.state !== "unavailable" ? " Global Memory unavailable." : "") +
    (value.state === "unavailable" && value.retryable ? " Automatic retry remains scheduled." : "")
}
