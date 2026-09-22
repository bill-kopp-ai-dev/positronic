/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createMemo, For, Match, Switch } from "solid-js"
import type { ProjectListItem } from "./types"
import { Loading, ErrorView } from "./loading"

export type ProjectsBrowseProps = {
  api: TuiPluginApi
  items: ProjectListItem[]
  selectedIndex: number
  filterText?: string
  emptyMessage?: string
  focusable?: boolean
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
 * `<ProjectsBrowse>` renders the virtual list of projects using a
 * `<scrollbox>`. Each item exposes the open marker (`*`), the trust
 * label (`[full|minimal|default]`), the display name, and a truncated
 * `projectRoot`. Orphan entries (no `summary`) show `!` + root + issue.
 *
 * `selectedIndex` is controlled by the parent so that `↑/↓` keybindings
 * can be wired through `useProjectsBindings("browse")`.
 *
 * When `filterText` is provided, items whose name/displayName/projectRoot
 * do not match the filter are hidden; the parent is responsible for the
 * underlying signal so the cursor stays stable across re-renders.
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
          <scrollbox
            data-testid="projects-browse-scrollbox"
            flexGrow={1}
            minHeight={0}
            verticalScrollbarOptions={{ visible: false }}
          >
            <For each={visible()}>
              {(item, index) => (
                <box
                  data-testid="projects-browse-item"
                  data-selected={index() === props.selectedIndex ? "true" : undefined}
                  backgroundColor={
                    index() === props.selectedIndex ? props.api.theme.current.backgroundElement : undefined
                  }
                >
                  <text
                    fg={
                      index() === props.selectedIndex ? props.api.theme.current.primary : props.api.theme.current.text
                    }
                  >
                    {item.summary
                      ? `${item.summary.open ? "* " : "  "}${item.summary.displayName} [${item.summary.trust}]  ${truncate(item.summary.projectRoot, 40)}`
                      : `! ${item.projectRoot}  ${item.issue ?? "unavailable"}`}
                  </text>
                </box>
              )}
            </For>
          </scrollbox>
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

function truncate(value: string, max: number): string {
  if (value.length <= max) return value
  return "…" + value.slice(-(max - 1))
}
