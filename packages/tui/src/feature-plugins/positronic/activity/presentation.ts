/**
 * Activity panel — pure presentation.
 *
 * Every rule here is derived from the server answer, never from a local
 * guess: the panel tells apart an empty list, an unavailable source and a
 * stale view, and names the scope it is showing.
 */

import type { ActivityEntry, ActivityScope, ActivitySource, SourceState } from "./types"

export function sourceState(source: ActivitySource): SourceState {
  if (source.pending && source.entries.length === 0) return "loading"
  if (source.error && source.entries.length === 0) return "unavailable"
  if (source.error) return "stale"
  if (source.entries.length === 0) return "empty"
  return "ready"
}

export function stateLabel(state: SourceState): string {
  switch (state) {
    case "loading":
      return "reading"
    case "empty":
      return "no activity"
    case "unavailable":
      return "source unavailable"
    case "stale":
      return "stale"
    case "ready":
      return "current"
  }
}

export function scopeLabel(scope: ActivityScope | undefined): string {
  if (!scope) return "no scope"
  return `session ${scope.sessionID}`
}

export function scopeDetail(scope: ActivityScope | undefined): string {
  if (!scope) return "Open the panel from a session to see its activity."
  return scope.directory ? `session ${scope.sessionID} · ${scope.directory}` : `session ${scope.sessionID}`
}

/** How long ago the source was read. A source never read yet says so. */
export function freshnessLabel(source: ActivitySource, now = Date.now()): string {
  if (source.fetchedAt === undefined) return "not read yet"
  const seconds = Math.max(0, Math.floor((now - source.fetchedAt) / 1000))
  if (seconds < 60) return `read ${seconds}s ago`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `read ${minutes}m ago`
  return `read ${Math.floor(minutes / 60)}h ago`
}

export function entryTime(entry: ActivityEntry, now = Date.now()): string {
  if (entry.at === undefined) return "no time"
  const seconds = Math.max(0, Math.floor((now - entry.at) / 1000))
  if (seconds < 60) return `${seconds}s ago`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.floor(hours / 24)}d ago`
}

/** One line describing the entry, used by the list pane. */
export function entrySummary(entry: ActivityEntry): string {
  const parts = [entry.title, entry.status]
  if (entry.detail) parts.push(entry.detail)
  return parts.filter(Boolean).join(" · ")
}

/** The run identity as the operator sees it in the workshop. */
export function runIdentity(entry: ActivityEntry): string {
  if (!entry.scheduleName) return entry.id
  return `${entry.scheduleName} · ${entry.runID ?? entry.id}`
}
