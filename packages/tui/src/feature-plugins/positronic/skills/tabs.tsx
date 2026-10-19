/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { TextAttributes } from "@opentui/core"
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
    <box
      data-testid="skills-tabs"
      flexShrink={0}
      flexDirection="row"
      gap={1}
      paddingTop={1}
      paddingBottom={1}
      border={["bottom"]}
      borderColor={props.api.theme.current.borderSubtle ?? props.api.theme.current.textMuted}
      backgroundColor={props.api.theme.current.backgroundPanel}
    >
      <For each={SKILL_TABS}>
        {(tab) => (
          <box
            data-testid={`skills-tab-${tab}`}
            data-selected={tab === props.active ? "true" : undefined}
            paddingLeft={1}
            paddingRight={1}
            backgroundColor={tab === props.active ? props.api.theme.current.backgroundElement : undefined}
            onMouseUp={() => props.onSelect(tab)}
          >
            <text attributes={tab === props.active ? TextAttributes.BOLD : undefined} fg={tabColor(tab, props)}>
              {`${tab === props.active ? "▸ " : ""}${label(tab, props)}`}
            </text>
          </box>
        )}
      </For>
    </box>
  )
}

function label(tab: SkillTab, props: SkillTabsProps): string {
  if (tab === "staging") return `STAGING ${props.proposalCount}`
  if (tab === "global") return `GLOBAL ${props.globalSkills.length}`
  return `LOCAL ${props.localSkills.length}`
}

function tabColor(tab: SkillTab, props: SkillTabsProps) {
  if (tab === props.active) return props.api.theme.current.primary
  if (tab === "staging" && props.proposalCount > 0) {
    return props.api.theme.current.warning ?? props.api.theme.current.textMuted
  }
  return props.api.theme.current.textMuted
}
