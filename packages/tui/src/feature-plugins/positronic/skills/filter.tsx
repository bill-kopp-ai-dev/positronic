/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { SkillBrowse } from "./browse"
import type { ProposalSummary, SkillSummary } from "./types"

export type SkillFilterProps = {
  api: TuiPluginApi
  items: SkillSummary[] | ProposalSummary[]
  filterText: string
  selectedIndex: number
  onFilterChange: (next: string) => void
  emptyMessage?: string
  emptyDescription?: string
  inputRef?: (el: unknown) => void
  groupByScope?: boolean
  focused?: boolean
}

export function SkillFilter(props: SkillFilterProps) {
  return (
    <box data-testid="skills-filter" flexGrow={1} minHeight={0} flexDirection="column">
      <box
        data-testid="skills-filter-input"
        flexShrink={0}
        flexDirection="row"
        paddingTop={1}
        paddingBottom={1}
        paddingLeft={1}
        border={["bottom"]}
        borderColor={props.api.theme.current.borderSubtle ?? props.api.theme.current.textMuted}
        backgroundColor={props.api.theme.current.backgroundPanel}
      >
        <text fg={props.api.theme.current.primary}>/ </text>
        <input
          flexGrow={1}
          ref={(el) => {
            if (props.inputRef) props.inputRef(el)
          }}
          value={props.filterText}
          onInput={(value) => props.onFilterChange(value)}
          placeholder="name, path, agent…"
          focusedBackgroundColor={props.api.theme.current.backgroundElement}
          cursorColor={props.api.theme.current.primary}
        />
      </box>
      <SkillBrowse
        api={props.api}
        items={props.items}
        selectedIndex={props.selectedIndex}
        filterText={props.filterText}
        emptyMessage={props.emptyMessage}
        emptyDescription={props.emptyDescription}
        groupByScope={props.groupByScope}
        focused={props.focused}
      />
    </box>
  )
}
