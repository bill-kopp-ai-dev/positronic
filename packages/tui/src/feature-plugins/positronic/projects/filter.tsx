/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { TextAttributes } from "@opentui/core"
import { ProjectsBrowse } from "./browse"
import type { ProjectListItem } from "./types"

export type ProjectsFilterProps = {
  api: TuiPluginApi
  items: ProjectListItem[]
  filterText: string
  selectedIndex: number
  selectedProjectRoot?: string
  effectiveProjectKey?: string
  effectiveLabel?: string
  effectiveEmptyLabel?: string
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
 * so that toggling between `browse` and `filter` preserves state. The
 * empty / no-match copy is delegated to `<ProjectsBrowse>` so the two
 * surfaces never disagree.
 */
export function ProjectsFilter(props: ProjectsFilterProps) {
  return (
    <box data-testid="projects-filter" flexGrow={1} minHeight={0} flexDirection="column">
      <box
        data-testid="projects-filter-input"
        flexShrink={0}
        paddingTop={1}
        paddingBottom={1}
        paddingLeft={1}
        paddingRight={1}
        border={["bottom"]}
        borderColor={props.api.theme.current.borderActive ?? props.api.theme.current.primary}
        backgroundColor={props.api.theme.current.backgroundPanel}
      >
        <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>Search projects  </text>
        <input
          focused
          ref={(el) => {
            if (props.inputRef) props.inputRef(el)
          }}
          value={props.filterText}
          onInput={(value) => props.onFilterChange(value)}
          placeholder="name, path, or description…"
          focusedBackgroundColor={props.api.theme.current.backgroundElement}
          cursorColor={props.api.theme.current.primary}
        />
      </box>
      <ProjectsBrowse
        api={props.api}
        items={props.items}
        selectedIndex={props.selectedIndex}
        selectedProjectRoot={props.selectedProjectRoot}
        effectiveProjectKey={props.effectiveProjectKey}
        effectiveLabel={props.effectiveLabel}
        effectiveEmptyLabel={props.effectiveEmptyLabel}
        filterText={props.filterText}
        emptyMessage="No projects registered."
        onActivate={props.onActivate}
        onClose={props.onClose}
        onCreateHint={props.onCreateHint}
        onHelpHint={props.onHelpHint}
      />
    </box>
  )
}
