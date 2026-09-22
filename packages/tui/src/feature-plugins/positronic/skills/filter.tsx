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
  inputRef?: (el: unknown) => void
}

export function SkillFilter(props: SkillFilterProps) {
  return (
    <box data-testid="skills-filter" flexGrow={1} minHeight={0} flexDirection="column">
      <box data-testid="skills-filter-input" flexShrink={0} paddingBottom={1}>
        <text fg={props.api.theme.current.textMuted}>filter: </text>
        <input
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
      />
    </box>
  )
}
