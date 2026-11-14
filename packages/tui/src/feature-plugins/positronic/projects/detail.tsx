/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { TextAttributes } from "@opentui/core"
import { createMemo, For, Show } from "solid-js"
import type { JSX } from "solid-js"
import type { JournalResponse, ProjectSummary } from "./types"
import { safeStats } from "./types"
import { Card, TrustBadge } from "./chrome"

export type ProjectDetailProps = {
  api: TuiPluginApi
  summary: ProjectSummary
  effectiveLabel?: string
  journal?: JournalResponse
  journalError?: string
  ageMs: number
  sensitivePaths?: ReadonlyArray<string>
}

/**
 * `<ProjectDetail>` renders the right pane when no special mode is
 * active. The pane is split into five stacked `<Card>`s:
 *
 *  1. **Identity** — displayName + projectRoot + projectKey badge +
 *     opened/closed marker. Carries the canonical "this is the project"
 *     information: where it lives on disk and whether it is active.
 *  2. **Meta** — trust badge, git chip, description. Captures the
 *     capsule policy and intent; the operator uses this to decide
 *     whether to grant expanded access.
 *  3. **Journal** — entry count, last activity timestamp, and the
 *     three most-recent entries preview. The operator can tell at a
 *     glance whether the project is being touched frequently, was
 *     left half-finished, or has never been used since creation.
 *  4. **Files** — file / dir / sensitive counts derived from
 *     `summary.stats` so the operator never has to descend into the
 *     tree just to see the shape. Includes a
 *     `tree truncated, press R to refresh` hint when the bounded
 *     walk in the backend reports `treeTruncated`.
 *  5. **Activity** — registered date, last-activity timestamp and age.
 *     Always last because it is the most contextual: knowing
 *     "registered 7d ago, last activity 3h ago" only makes sense once
 *     the operator already knows what the project is.
 *
 * Each card picks a tone from the `CardTone` palette (info / warn /
 * danger / muted). The grouping keeps each section at the same line
 * weight, so the right pane reads like a structured report rather than
 * a flat dump.
 */
export function ProjectDetail(props: ProjectDetailProps) {
  const age = (): string => formatAge(props.ageMs)
  // `safeStats` keeps the rest of the file tolerant of HTTP payloads
  // that arrive without a `stats` block (server pinned to an older
  // schema, schema drift). The five cards render zeroed counters
  // instead of crashing.
  const stats = (): ProjectSummary["stats"] => safeStats(props.summary)
  const lastActivityAge = (): string =>
    formatAge(Date.now() - (stats().lastActivityAt ?? props.summary.createdAt))
  return (
    <box data-testid="project-detail" flexShrink={0} minHeight={0} flexDirection="column" paddingTop={1}>
      {/* Row 1 — identity (left) + meta (right) */}
      <box flexDirection="row" flexShrink={0} minHeight={0}>
        <box flexGrow={1} minWidth={0} flexDirection="column" paddingRight={1}>
          <Card api={props.api} tone="info" title="identity">
            <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>
              {props.summary.displayName}
            </text>
            <text fg={props.api.theme.current.textMuted}>{props.summary.projectRoot}</text>
            <box flexDirection="row">
              <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>
                {`[${props.summary.projectKey}]  `}
              </text>
              <text
                attributes={TextAttributes.BOLD}
                fg={props.api.theme.current.accent ?? props.api.theme.current.primary}
              >
                {`operator ${props.summary.open ? "● opened" : "○ closed"}  `}
              </text>
              <Show when={props.effectiveLabel}><text fg={props.api.theme.current.primary}>{props.effectiveLabel}</text></Show>
              <Show when={props.summary.open}>
                <text fg={props.api.theme.current.textMuted}>
                  {`since ${age()}`}
                </text>
              </Show>
            </box>
          </Card>
        </box>
        <box flexGrow={1} minWidth={0} flexDirection="column" paddingLeft={1}>
          <Card api={props.api} tone="muted" title="meta">
            <box flexDirection="row">
              <text fg={props.api.theme.current.textMuted}>{`trust `}</text>
              <TrustBadge api={props.api} trust={props.summary.trust} />
              <Show when={props.summary.git}>
                <text
                  fg={props.api.theme.current.success ?? props.api.theme.current.textMuted}
                >
                  {`  ⎇ git repo`}
                </text>
              </Show>
            </box>
            <Show
              when={props.summary.description}
              fallback={
                <text fg={props.api.theme.current.textMuted}>(no description)</text>
              }
            >
              {(desc) => <text fg={props.api.theme.current.text}>{desc()}</text>}
            </Show>
          </Card>
        </box>
      </box>

      {/* Row 2 — files (left) + journal (right) */}
      <box flexDirection="row" flexShrink={0} minHeight={0}>
        <box flexGrow={1} minWidth={0} flexDirection="column" paddingRight={1}>
          <Card api={props.api} tone="info" title="files">
            <FilesCardBody
              api={props.api}
              summary={props.summary}
              sensitivePaths={props.sensitivePaths}
            />
          </Card>
        </box>
        <box flexGrow={1} minWidth={0} flexDirection="column" paddingLeft={1}>
          <Card api={props.api} tone="muted" title="journal">
            <JournalCardBody
              api={props.api}
              journal={props.journal}
              journalError={props.journalError}
              registeredEntries={stats().entryCount}
            />
          </Card>
        </box>
      </box>

      {/* Row 3 — activity (full width) */}
      <Card api={props.api} tone="muted" title="activity">
        <box flexDirection="row">
          <text fg={props.api.theme.current.textMuted}>registered</text>
          <text fg={props.api.theme.current.text}>{`  ${formatAge(Date.now() - props.summary.createdAt)}`}</text>
        </box>
        <box flexDirection="row">
          <text fg={props.api.theme.current.textMuted}>last activity</text>
          <text fg={props.api.theme.current.text}>{`  ${lastActivityAge()}`}</text>
          <Show when={stats().treeTruncated}>
            <text
              fg={props.api.theme.current.warning ?? props.api.theme.current.primary}
            >
              {`  ● stats may be partial`}
            </text>
          </Show>
        </box>
      </Card>
    </box>
  )
}

function JournalCardBody(props: {
  api: TuiPluginApi
  journal?: JournalResponse
  journalError?: string
  registeredEntries?: number
}) {
  const summary = createMemo(() => {
    if (!props.journal) return "journal: unavailable"
    const count = props.journal.entries.length
    if (count === 0) return "journal: no entries yet"
    const last = props.journal.entries[0]
    if (!last) return "journal: 0 entries"
    return `journal: ${count} entries, last ${formatAge(Date.now() - last.timestamp)}`
  })
  return (
    <>
      <text fg={props.api.theme.current.text}>{summary()}</text>
      <Show when={props.journalError}>
        {(message) => <text fg={props.api.theme.current.error ?? "red"}>journal-failure-after-open: project opened, but Journal is unavailable: {message()}</text>}
      </Show>
      <Show when={props.journal && (props.journal.entries.length ?? 0) > 0}>
        <JournalEntries api={props.api} journal={props.journal as JournalResponse} />
      </Show>
      <Show when={props.journalError && !props.journal && (props.registeredEntries ?? 0) > 0}>
        <text fg={props.api.theme.current.textMuted}>
          backend reports {props.registeredEntries} entries; press R to retry.
        </text>
      </Show>
    </>
  )
}

function JournalEntries(props: { api: TuiPluginApi; journal: JournalResponse }) {
  const recent = createMemo(() => props.journal.entries.slice(0, 3))
  return (
    <Show when={recent().length > 0}>
      <For each={recent()}>
        {(entry) => (
          <text fg={props.api.theme.current.textMuted}>
            ↳ {new Date(entry.timestamp).toLocaleTimeString()} {entry.author}: {entry.preview}
          </text>
        )}
      </For>
    </Show>
  )
}

function FilesCardBody(props: {
  api: TuiPluginApi
  summary: ProjectSummary
  sensitivePaths?: ReadonlyArray<string>
}): JSX.Element {
  // `safeStats` collapses a missing `stats` block to zeroed counters —
  // see `<ProjectDetail>` for the rationale (defense-in-depth against
  // HTTP schema drift / older servers still pinned to F3.x).
  const stats = (): ProjectSummary["stats"] => safeStats(props.summary)
  return (
    <>
      <box flexDirection="row">
        <text fg={props.api.theme.current.textMuted}>files </text>
        <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>
          {stats().fileCount}
        </text>
        <text fg={props.api.theme.current.textMuted}>  ·  dirs </text>
        <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>
          {stats().dirCount}
        </text>
        <Show when={stats().sensitiveCount > 0}>
          <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.error ?? "red"}>
            {"  ·  ⚠ "}{stats().sensitiveCount} sensitive
          </text>
        </Show>
        <Show when={stats().branch}>
          {(branch) => (
            <text fg={props.api.theme.current.success ?? props.api.theme.current.textMuted}>
              {"  ·  ⎇ "}{branch()}
            </text>
          )}
        </Show>
      </box>
      <Show when={props.sensitivePaths && (props.sensitivePaths.length ?? 0) > 0}>
        <box flexDirection="row">
          <text fg={props.api.theme.current.textMuted}>paths </text>
          <For each={props.sensitivePaths?.slice(0, 4) ?? []}>
            {(pattern, index) => (
              <>
                <Show when={index() > 0} fallback={undefined}>
                  <text fg={props.api.theme.current.textMuted}>, </text>
                </Show>
                <text fg={props.api.theme.current.text}>{pattern}</text>
              </>
            )}
          </For>
        </box>
      </Show>
      <Show when={stats().treeTruncated}>
        <text fg={props.api.theme.current.warning ?? props.api.theme.current.primary}>
          tree truncated, press R to refresh
        </text>
      </Show>
    </>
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
