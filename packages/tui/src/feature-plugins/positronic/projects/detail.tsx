/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { TextAttributes } from "@opentui/core"
import { Show } from "solid-js"
import type { ProjectSummary, JournalResponse } from "./types"
import { Card, TrustBadge } from "./chrome"

export type ProjectDetailProps = {
  api: TuiPluginApi
  summary: ProjectSummary
  journal?: JournalResponse
  journalError?: string
  ageMs: number
}

/**
 * `<ProjectDetail>` renders the right pane when no special mode is
 * active. The pane is split into three cards:
 *
 *  - **Header card** — displayName (h1), projectRoot, opened marker.
 *  - **Meta card** — trust badge, description, git marker, age.
 *  - **Journal card** — entry count + last activity (or unavailable).
 *
 * The card pattern keeps the visual density of the original layout
 * (5–6 lines per metadata block) while making each group scannable at
 * a glance.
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
      {/* Header card: identity + root + opened state */}
      <Card api={props.api} tone="info">
        <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>
          {props.summary.displayName}
        </text>
        <text fg={props.api.theme.current.textMuted}>{props.summary.projectRoot}</text>
        <box flexDirection="row">
          <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.accent ?? props.api.theme.current.primary}>
            {props.summary.open ? "● opened" : "○ closed"}
          </text>
          <Show when={props.summary.open}>
            <text fg={props.api.theme.current.textMuted}>{"  "}since {age()}</text>
          </Show>
        </box>
      </Card>

      {/* Meta card: trust + description + git */}
      <Card api={props.api} tone="muted" title="meta">
        <box flexDirection="row">
          <text fg={props.api.theme.current.textMuted}>trust </text>
          <TrustBadge api={props.api} trust={props.summary.trust} />
          <Show when={props.summary.git}>
            <text fg={props.api.theme.current.success ?? props.api.theme.current.textMuted}>{"  "}⎇ git repo</text>
          </Show>
        </box>
        <Show
          when={props.summary.description}
          fallback={<text fg={props.api.theme.current.textMuted}>(no description)</text>}
        >
          {(desc) => <text fg={props.api.theme.current.text}>{desc()}</text>}
        </Show>
      </Card>

      {/* Journal card: count + last activity */}
      <Card api={props.api} tone="muted" title="journal">
        <text fg={props.api.theme.current.text}>{journalSummary()}</text>
        <Show when={props.journalError}>
          {(message) => <text fg={props.api.theme.current.error ?? "red"}>journal error: {message()}</text>}
        </Show>
      </Card>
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
