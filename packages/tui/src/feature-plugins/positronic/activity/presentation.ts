/**
 * Activity panel — pure presentation.
 *
 * Every rule here is derived from the server answer, never from a local
 * guess: the panel tells apart an empty list, an unavailable source and a
 * stale view, names the scope it is showing, and keeps the state of each
 * facet of a work on its own line.
 */

import type { ActivityRow, ActivityScope, ActivitySource, SourceState, WorkItem, WorkKind } from "./types"

export function sourceState(source: ActivitySource<unknown>): SourceState {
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

/**
 * The identity of a scope. A read belongs to the scope it was asked for, so
 * the panel can tell an answer of the session on screen from an answer that
 * arrives late, after the session or the project changed.
 */
export function scopeKey(scope: ActivityScope | undefined): string {
  if (!scope) return "none"
  return `${scope.kind}:${scope.sessionID}:${scope.directory ?? ""}`
}

export function scopeDetail(scope: ActivityScope | undefined): string {
  if (!scope) return "Open the panel from a session to see its activity."
  return scope.directory ? `session ${scope.sessionID} · ${scope.directory}` : `session ${scope.sessionID}`
}

/** How long ago the source was read. A source never read yet says so. */
export function freshnessLabel(source: ActivitySource<unknown>, now = Date.now()): string {
  if (source.fetchedAt === undefined) return "not read yet"
  const seconds = Math.max(0, Math.floor((now - source.fetchedAt) / 1000))
  if (seconds < 60) return `read ${seconds}s ago`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `read ${minutes}m ago`
  return `read ${Math.floor(minutes / 60)}h ago`
}

export function entryTime(at: number | undefined, now = Date.now()): string {
  if (at === undefined) return "no time"
  const seconds = Math.max(0, Math.floor((now - at) / 1000))
  if (seconds < 60) return `${seconds}s ago`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.floor(hours / 24)}d ago`
}

const KIND_LABELS: Record<WorkKind, string> = {
  occurrence: "OCCURRENCE",
  input: "INPUT",
  delegation: "CHILD",
  process: "PROCESS",
  goal: "GOAL",
}

export function kindLabel(kind: WorkKind): string {
  return KIND_LABELS[kind]
}

/** The projection of a work onto the row the list pane draws. */
export function workRow(item: WorkItem): ActivityRow {
  return {
    id: item.id,
    title: item.title,
    status: item.status,
    ...(item.at !== undefined ? { at: item.at } : {}),
    kind: kindLabel(item.kind),
  }
}
