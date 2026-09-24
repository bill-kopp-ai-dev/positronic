/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { For } from "solid-js"
import type { SkillSummary } from "./types"

export const SKILL_TABS = ["staging", "global", "local"] as const
export type SkillTab = (typeof SKILL_TABS)[number]

export type SkillTabsProps = {
  api: TuiPluginApi
  active: SkillTab
  onSelect: (next: SkillTab) => void
  proposalCount: number
  globalSkills: readonly SkillSummary[]
  localSkills: readonly SkillSummary[]
}

/**
 * `<SkillTabs>` renders the three primary sub-tabs (`staging` / `global`
 * / `local`). The exact wording is `tab` followed by `(count)`; counts
 * are the staged proposals only and the installed skills summary.
 *
 * Click to navigate. Keypad shortcuts (`1`/`2`/`3`) are bound in the
 * dispatcher and respect the focus pane.
 */
export function SkillTabs(props: SkillTabsProps) {
  return (
    <box data-testid="skills-tabs" flexShrink={0} flexDirection="row">
      <For each={SKILL_TABS}>
        {(tab) => (
          <text
            data-testid={`skills-tab-${tab}`}
            fg={tab === props.active ? props.api.theme.current.primary : props.api.theme.current.textMuted}
            onMouseUp={() => props.onSelect(tab)}
          >
            {tab === props.active ? `[ ${label(tab, props)} ]` : `  ${label(tab, props)}  `}
            {"  "}
          </text>
        )}
      </For>
    </box>
  )
}

function label(tab: SkillTab, props: SkillTabsProps): string {
  if (tab === "staging") return `staging (${props.proposalCount})`
  if (tab === "global") return `global (${props.globalSkills.length})`
  return `local (${props.localSkills.length})`
}
