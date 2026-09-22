/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { Show } from "solid-js"
import { ProjectsBrowse } from "./browse"
import type { ProjectListItem } from "./types"

export type ProjectsFilterProps = {
  api: TuiPluginApi
  items: ProjectListItem[]
  filterText: string
  selectedIndex: number
  onFilterChange: (next: string) => void
  onActivate?: (item: ProjectListItem, index: number) => void
  onClose?: (item: ProjectListItem, index: number) => void
  onCreateHint?: () => void
  onHelpHint?: () => void
  inputRef?: (el: unknown) => void
}

/**
 * `<ProjectsFilter>` renders an autofocused `<input>` plus the
 * `<ProjectsBrowse>` view filtered by the input value. The component is
 * purely presentational: the parent owns `filterText` and `selectedIndex`
 * so that toggling between `browse` and `filter` preserves state.
 */
export function ProjectsFilter(props: ProjectsFilterProps) {
  return (
    <box data-testid="projects-filter" flexGrow={1} minHeight={0} flexDirection="column">
      <box data-testid="projects-filter-input" flexShrink={0} paddingBottom={1}>
        <text fg={props.api.theme.current.textMuted}>filter: </text>
        <input
          ref={(el) => {
            if (props.inputRef) props.inputRef(el)
          }}
          value={props.filterText}
          onInput={(value) => props.onFilterChange(value)}
          placeholder="name, root, displayName…"
          focusedBackgroundColor={props.api.theme.current.backgroundElement}
          cursorColor={props.api.theme.current.primary}
        />
      </box>
      <Show
        when={props.items.length > 0}
        fallback={
          <box flexGrow={1} alignItems="center" justifyContent="center">
            <text fg={props.api.theme.current.textMuted}>no matches</text>
          </box>
        }
      >
        <ProjectsBrowse
          api={props.api}
          items={props.items}
          selectedIndex={props.selectedIndex}
          filterText={props.filterText}
          emptyMessage="No projects registered."
          onActivate={props.onActivate}
          onClose={props.onClose}
          onCreateHint={props.onCreateHint}
          onHelpHint={props.onHelpHint}
        />
      </Show>
    </box>
  )
}