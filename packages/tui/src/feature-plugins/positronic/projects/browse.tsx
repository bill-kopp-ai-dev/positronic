/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { TextAttributes } from "@opentui/core"
import { createMemo, For, Match, Show, Switch } from "solid-js"
import type { ProjectListItem, ProjectStats } from "./types"
import { safeStats } from "./types"
import { Loading, ErrorView } from "./loading"
import { SectionHeader, TrustBadge } from "./chrome"

export type ProjectsBrowseProps = {
  api: TuiPluginApi
  items: ProjectListItem[]
  selectedIndex: number
  filterText?: string
  emptyMessage?: string
  focusable?: boolean
  /**
   * Whether the list pane currently owns the keyboard. When `false`
   * the selection accent is dimmed so the operator can see at a glance
   * that the file tree has focus. Defaults to `true`.
   */
  focused?: boolean
  /** When true the list is being fetched. Renders `<Loading>` instead of the empty state. */
  pending?: boolean
  /** Error from the most recent fetch. Renders `<ErrorView>` with `[r retry]`. */
  error?: unknown
  onRetry?: () => void
  onActivate?: (item: ProjectListItem, index: number) => void
  onClose?: (item: ProjectListItem, index: number) => void
  onCreateHint?: () => void
  onHelpHint?: () => void
}

export function filterProjects(items: readonly ProjectListItem[], filterText: string | undefined): ProjectListItem[] {
  if (!filterText) return [...items]
  const needles = filterText.toLowerCase().split(/\s+/).filter(Boolean)
  return items.filter((item) => {
    const haystack = [item.summary?.name, item.summary?.displayName, item.summary?.projectRoot, item.projectRoot]
      .filter((value): value is string => typeof value === "string")
      .join("\n")
      .toLowerCase()
    return needles.every((needle) => haystack.includes(needle))
  })
}

/**
 * `<ProjectsBrowse>` renders the project list as a virtualized
 * scrollbox. Each project becomes a single row with a left accent,
 * an open/closed marker, the display name (in bold), a trust badge,
 * and a muted projectRoot.
 *
 * The list is split visually into two sections: open projects (if any)
 * and closed projects. Each section header carries a section count so
 * the operator can scan the navigator at a glance, lazygit-style.
 *
 * Orphan entries (no `summary`) are surfaced at the bottom of the
 * closed section with a warning-colored `!` marker and the failure
 * reason, so they never silently disappear.
 */
export function ProjectsBrowse(props: ProjectsBrowseProps) {
  const visible = createMemo<ProjectListItem[]>(() => filterProjects(props.items, props.filterText))

  return (
    <box data-testid="projects-browse" flexGrow={1} minHeight={0} flexDirection="column">
      <Switch>
        <Match when={props.error !== undefined}>
          <ErrorView api={props.api} error={props.error} label="projects" retry={props.onRetry} />
        </Match>
        <Match when={props.pending}>
          <Loading api={props.api} label="projects" />
        </Match>
        <Match when={visible().length > 0}>
          <ProjectList api={props.api} items={visible()} selectedIndex={props.selectedIndex} focused={props.focused ?? true} />
        </Match>
        <Match when={true}>
          <box flexGrow={1} alignItems="center" justifyContent="center">
            <text fg={props.api.theme.current.textMuted}>
              {props.filterText ? "no matches" : props.emptyMessage ?? "No projects registered."}
            </text>
          </box>
        </Match>
      </Switch>
    </box>
  )
}

function ProjectList(props: { api: TuiPluginApi; items: ProjectListItem[]; selectedIndex: number; focused: boolean }) {
  const open = createMemo(() => props.items.filter((item) => item.summary?.open === true))
  const closed = createMemo(() => props.items.filter((item) => item.summary?.open !== true))
  return (
    <scrollbox
      data-testid="projects-browse-scrollbox"
      flexGrow={1}
      minHeight={0}
      verticalScrollbarOptions={{ visible: false }}
    >
      <Show when={open().length > 0}>
        <box flexShrink={0} paddingTop={1} paddingBottom={1}>
          <SectionHeader api={props.api} label="OPEN" count={open().length} />
        </box>
        <For each={open()}>
          {(item) => (
            <ProjectRow api={props.api} item={item} focused={props.focused} />
          )}
        </For>
      </Show>
      <Show when={closed().length > 0}>
        <box flexShrink={0} paddingTop={1} paddingBottom={1}>
          <SectionHeader api={props.api} label="CLOSED" count={closed().length} />
        </box>
        <For each={closed()}>
          {(item) => (
            <ProjectRow api={props.api} item={item} focused={props.focused} />
          )}
        </For>
      </Show>
    </scrollbox>
  )
}

function ProjectRow(props: { api: TuiPluginApi; item: ProjectListItem; focused: boolean }) {
  const item = props.item
  const summary = item.summary
  // Defense-in-depth: the HTTP schema and the backend `ProjectSummary`
  // are usually in sync, but if the wire payload ever returns a row
  // without `stats` (older server, schema mismatch, in-flight upgrade)
  // the TUI must not crash on `s().stats.fileCount`. We treat it as a
  // server that has nothing to tell us about scope and fall through to
  // the empty-stats shape — the row still renders every other field.
  const stats = (): ProjectStats => safeStats(summary)
  const selected = (): boolean => !!summary
  // When the file tree owns the keyboard the list still shows its
  // selection marker (so the operator does not lose context) but the
  // accent is dimmed to backgroundPanel; the marker comes back to full
  // intensity when the list regains focus.
  const accentColor = () =>
    props.focused ? props.api.theme.current.primary : props.api.theme.current.backgroundPanel
  return (
    <Show when={summary} fallback={<OrphanRow api={props.api} item={item} />}>
      {(s) => (
        <box data-testid="projects-browse-item" flexDirection="row" alignItems="center">
          <text attributes={TextAttributes.BOLD} fg={s().open ? accentColor() : props.api.theme.current.backgroundPanel}>{"┃ "}</text>
          <text
            attributes={TextAttributes.BOLD}
            fg={s().open ? (props.api.theme.current.accent ?? props.api.theme.current.primary) : props.api.theme.current.textMuted}
          >
            {s().open ? "● " : "○ "}
          </text>
          <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.text}>
            {s().displayName}{"  "}
          </text>
          <TrustBadge api={props.api} trust={s().trust} />
          <Show when={s().git}>
            <text fg={props.api.theme.current.textMuted}>  ⎇ git</text>
          </Show>
          <Show when={stats().fileCount > 0}>
            <text fg={props.api.theme.current.textMuted}>{"  "}{stats().fileCount} files</text>
          </Show>
          <Show when={stats().sensitiveCount > 0}>
            <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.error ?? "red"}>{"  "}⚠ {stats().sensitiveCount}</text>
          </Show>
          <text fg={props.api.theme.current.textMuted}>{"  "}{truncate(s().projectRoot, 28)}</text>
        </box>
      )}
    </Show>
  )
}

function OrphanRow(props: { api: TuiPluginApi; item: ProjectListItem }) {
  const item = props.item
  return (
    <box data-testid="projects-browse-orphan" flexDirection="row">
      <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.backgroundPanel}>{"  "}</text>
      <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.warning ?? props.api.theme.current.textMuted}>
        !{" "}
      </text>
      <text fg={props.api.theme.current.text}>{truncate(item.projectRoot, 36)}{"  "}</text>
      <text fg={props.api.theme.current.warning ?? props.api.theme.current.textMuted}>{item.issue ?? "unavailable"}</text>
    </box>
  )
}

function truncate(value: string, max: number): string {
  if (value.length <= max) return value
  return "…" + value.slice(-(max - 1))
}
