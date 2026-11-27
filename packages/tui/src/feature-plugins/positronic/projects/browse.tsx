/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { useRenderer } from "@opentui/solid"
import { TextAttributes, type BoxRenderable, type ScrollBoxRenderable } from "@opentui/core"
import { createEffect, createMemo, For, Match, onCleanup, Show, Switch } from "solid-js"
import { safeStats, type ProjectListItem } from "./types"
import { Loading, ErrorView } from "./loading"
import { SectionHeader } from "./chrome"

export type ProjectsBrowseProps = {
  api: TuiPluginApi
  items: ProjectListItem[]
  selectedIndex: number
  selectedProjectRoot?: string
  effectiveProjectKey?: string
  effectiveLabel?: string
  effectiveEmptyLabel?: string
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

export function orderProjects(items: readonly ProjectListItem[], effectiveProjectKey: string | undefined): ProjectListItem[] {
  const effective = items.filter((item) => effectiveProjectKey !== undefined && item.summary?.projectKey === effectiveProjectKey)
  const persisted = items.filter((item) => item.summary?.open === true && item.summary.projectKey !== effectiveProjectKey)
  const remaining = items.filter(
    (item) => item.summary?.open !== true && (effectiveProjectKey === undefined || item.summary?.projectKey !== effectiveProjectKey),
  )
  return [...effective, ...persisted, ...remaining]
}

/**
 * `<ProjectsBrowse>` renders the project list as a virtualized
 * scrollbox. Each project becomes a compact two-line row: its name and
 * state first, then Git branch / recent activity. The absolute path is
 * intentionally reserved for the detail pane, where it can be read
 * without competing with the project name.
 *
 * The route's session selection or Home destination comes first. The
 * persisted operator selection is a separate section, never a substitute
 * for the route's state. Invalid capsules remain visible as diagnostics.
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
          <ProjectList
            api={props.api}
            items={visible()}
            selectedIndex={props.selectedIndex}
            selectedProjectRoot={props.selectedProjectRoot}
            effectiveProjectKey={props.effectiveProjectKey}
            effectiveLabel={props.effectiveLabel}
            effectiveEmptyLabel={props.filterText && props.effectiveProjectKey ? "NOT IN FILTER" : props.effectiveEmptyLabel}
            focused={props.focused ?? true}
          />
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

function ProjectList(props: {
  api: TuiPluginApi
  items: ProjectListItem[]
  selectedIndex: number
  selectedProjectRoot?: string
  effectiveProjectKey?: string
  effectiveLabel?: string
  effectiveEmptyLabel?: string
  focused: boolean
}) {
  let scroll: ScrollBoxRenderable | undefined
  const renderer = useRenderer()
  const rows = new Map<string, BoxRenderable>()
  createEffect(() => {
    const selected = props.selectedProjectRoot
    if (!selected) return
    const frame = renderer.requestAnimationFrame(() => {
      const row = rows.get(selected)
      if (!row || !scroll) return
      const top = row.y - scroll.viewport.y
      if (top < 0 || top + row.height > scroll.viewport.height)
        scroll.scrollTo(Math.max(0, scroll.scrollTop + top - 1))
    })
    onCleanup(() => renderer.cancelAnimationFrame(frame))
  })
  const sections = createMemo(() => {
    const indexed = orderProjects(props.items, props.effectiveProjectKey).map((item, index) => ({ item, index }))
    const effective = indexed.filter(({ item }) => props.effectiveProjectKey !== undefined && item.summary?.projectKey === props.effectiveProjectKey)
    const persisted = indexed.filter(({ item }) => item.summary?.open === true && item.summary.projectKey !== props.effectiveProjectKey)
    const remaining = indexed.filter(
      ({ item }) => item.summary?.open !== true && (props.effectiveProjectKey === undefined || item.summary?.projectKey !== props.effectiveProjectKey),
    )
    const scope = props.effectiveLabel === "destination" ? "HOME DESTINATION" : "SESSION SELECTION"
    return [
      ...(props.effectiveLabel
        ? [{
            label: effective.length > 0 ? scope : `${scope} · ${props.effectiveEmptyLabel ?? "NONE"}`,
            count: effective.length > 0 ? 1 : undefined,
            items: effective,
          }]
        : []),
      ...(persisted.length > 0 ? [{ label: "OPERATOR SELECTION · PERSISTED", count: persisted.length, items: persisted }] : []),
      ...(remaining.length > 0 ? [{ label: "OTHER PROJECTS", count: remaining.length, items: remaining }] : []),
    ]
  })
  return (
    <scrollbox
      ref={(value) => (scroll = value)}
      data-testid="projects-browse-scrollbox"
      flexGrow={1}
      minHeight={0}
      paddingLeft={1}
      paddingRight={1}
      verticalScrollbarOptions={{ visible: false }}
    >
      <For each={sections()}>
        {(section) => (
          <box flexShrink={0} paddingTop={1}>
            <SectionHeader api={props.api} label={section.label} count={section.count} />
            <For each={section.items}>
              {({ item, index }) => (
                <ProjectRow
                  api={props.api}
                  item={item}
                  effective={props.effectiveProjectKey !== undefined && item.summary?.projectKey === props.effectiveProjectKey}
                  effectiveLabel={props.effectiveLabel}
                  rowRef={(value) => rows.set(item.projectRoot, value)}
                  selected={props.selectedProjectRoot ? item.projectRoot === props.selectedProjectRoot : index === props.selectedIndex}
                  focused={props.focused}
                />
              )}
            </For>
          </box>
        )}
      </For>
    </scrollbox>
  )
}

function ProjectRow(props: { api: TuiPluginApi; item: ProjectListItem; selected: boolean; focused: boolean; effective: boolean; effectiveLabel?: string; rowRef: (value: BoxRenderable) => void }) {
  const item = props.item
  const summary = item.summary
  // The persisted operator selection, the route selection and the cursor
  // are independent states and must remain independently visible.
  const accentColor = () =>
    props.selected && props.focused ? props.api.theme.current.primary : props.api.theme.current.backgroundPanel
  return (
    <Show when={summary} fallback={<OrphanRow api={props.api} item={item} />}>
      {(s) => (
        <box
          ref={props.rowRef}
          data-testid="projects-browse-item"
          data-selected={props.selected ? "true" : "false"}
          flexDirection="column"
          paddingTop={0}
          paddingBottom={1}
          backgroundColor={props.selected ? props.api.theme.current.backgroundElement : undefined}
        >
          <box flexDirection="row">
            <text attributes={TextAttributes.BOLD} fg={accentColor()}>
              {props.selected ? "┃ " : "  "}
            </text>
            <text
              attributes={TextAttributes.BOLD}
              fg={
                s().open
                  ? (props.api.theme.current.accent ?? props.api.theme.current.primary)
                  : props.api.theme.current.textMuted
              }
            >
              {s().open ? "● " : "○ "}
            </text>
            <Show when={props.effective}><text fg={props.api.theme.current.primary}>{`[${props.effectiveLabel ?? "selected"}] `}</text></Show>
            <text attributes={TextAttributes.BOLD} fg={props.selected ? props.api.theme.current.primary : props.api.theme.current.text}>
              {s().displayName}
            </text>
          </box>
          <box flexDirection="row" paddingLeft={4}>
            <Show when={s().git} fallback={<text fg={props.api.theme.current.textMuted}>no git</text>}>
              <text fg={props.api.theme.current.success ?? props.api.theme.current.textMuted}>
                {`⎇ ${safeStats(s()).branch ?? "git"}`}
              </text>
            </Show>
            <text fg={props.api.theme.current.textMuted}>
              {`  ·  operator ${s().open ? "selected" : "not selected"} · ${activityLabel(safeStats(s()).lastActivityAt)}`}
            </text>
          </box>
        </box>
      )}
    </Show>
  )
}

function OrphanRow(props: { api: TuiPluginApi; item: ProjectListItem }) {
  const item = props.item
  // Orphan rows carry a human-readable reason that can be very long
  // (e.g. "project capsule missing config: /home/bill/Projects/.../
  // .positronic/project.json"). Truncate the root + the reason
  // separately so the row never exceeds one visual line in the left
  // pane.
  const root = truncateMiddle(item.projectRoot, 28)
  const issue = truncateMiddle(item.issue ?? "unavailable", 22)
  return (
    <box data-testid="projects-browse-orphan" flexDirection="row">
      <text
        attributes={TextAttributes.BOLD}
        fg={props.api.theme.current.warning ?? props.api.theme.current.textMuted}
      >
        {`!  ${root}  ${issue}`}
      </text>
    </box>
  )
}

function truncate(value: string, max: number): string {
  if (max <= 1) return value.length === 0 ? "" : "…"
  if (value.length <= max) return value
  // Keep the trailing chars (filename) and prefix with an ellipsis so
  // long absolute paths like `/home/bill/Projects/poesia-tosca` fit on
  // a single visual row.
  return "…" + value.slice(-(max - 1))
}

function truncateMiddle(value: string, max: number): string {
  if (max <= 3) return truncate(value, max)
  if (value.length <= max) return value
  const keep = max - 1
  const head = Math.ceil(keep / 2)
  const tail = keep - head
  return value.slice(0, head) + "…" + value.slice(value.length - tail)
}

function activityLabel(timestamp: number | undefined): string {
  if (!timestamp || timestamp <= 0) return "no recent activity"
  const elapsed = Math.max(0, Date.now() - timestamp)
  if (elapsed < 60_000) return "just now"
  if (elapsed < 3_600_000) return `${Math.floor(elapsed / 60_000)}m ago`
  if (elapsed < 86_400_000) return `${Math.floor(elapsed / 3_600_000)}h ago`
  return `${Math.floor(elapsed / 86_400_000)}d ago`
}
