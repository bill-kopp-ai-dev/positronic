/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { Show } from "solid-js"
import type { ProjectSummary } from "./types"
import type { JournalResponse } from "./types"

export type ProjectDetailProps = {
  api: TuiPluginApi
  summary: ProjectSummary
  journal?: JournalResponse
  journalError?: string
  ageMs: number
}

/**
 * `<ProjectDetail>` renders the right pane when no special mode is
 * active: the project header (displayName + projectRoot) followed by a
 * 5-6 line metadata block. The age (`since X ago`) is computed once by
 * the parent from `Date.now()` so this component stays pure.
 */
export function ProjectDetail(props: ProjectDetailProps) {
  const age = (): string => formatAge(props.ageMs)
  const journalSummary = (): string => {
    if (!props.journal) return "journal: unavailable"
    const count = props.journal.entries.length
    if (count === 0) return "journal: 0 entries"
    const last = props.journal.entries[0]
    return `journal: ${count} entries, last ${formatAge(Date.now() - last.timestamp)}`
  }
  return (
    <box data-testid="project-detail" flexGrow={1} minHeight={0} flexDirection="column">
      <text attributes={undefined}>{props.summary.displayName}</text>
      <text fg={props.api.theme.current.textMuted}>{props.summary.projectRoot}</text>
      <text>trust: {props.summary.trust}</text>
      <Show when={props.summary.description}>
        {(desc) => <text>description: {desc()}</text>}
      </Show>
      <text>opened: {props.summary.open ? `yes (since ${age()})` : "no"}</text>
      <text>{journalSummary()}</text>
      <text>git: {props.summary.git ? "yes" : "no"}</text>
      <Show when={props.journalError}>
        {(message) => <text fg="red">journal error: {message()}</text>}
      </Show>
    </box>
  )
}

function formatAge(ms: number): string {
  if (ms < 0) ms = 0
  const minutes = Math.floor(ms / 60_000)
  if (minutes < 1) return "just now"
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  return `${days}d ago`
}