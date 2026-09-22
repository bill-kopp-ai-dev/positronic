/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { For, Match, Show, Switch } from "solid-js"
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
 * `<SkillTabs>` renders the three sub-tabs (`staging` / `global` /
 * `local`) with a count badge and a contextual footer hint.
 */
export function SkillTabs(props: SkillTabsProps) {
  return (
    <box data-testid="skills-tabs" flexShrink={0} flexDirection="column">
      <box data-testid="skills-tabs-bar" flexDirection="row">
        <For each={SKILL_TABS}>
          {(tab) => (
            <text
              data-testid={`skills-tab-${tab}`}
              fg={tab === props.active ? props.api.theme.current.primary : props.api.theme.current.textMuted}
              onMouseUp={() => props.onSelect(tab)}
            >
              {tab === props.active ? `[ ${label(tab, props)} ]` : `  ${label(tab, props)}  `}
            </text>
          )}
        </For>
        <text fg={props.api.theme.current.textMuted}>  (1/2/3 or click)</text>
      </box>
      <text data-testid="skills-tabs-footer" flexShrink={0} fg={props.api.theme.current.textMuted}>
        {hint(props.active)}
      </text>
    </box>
  )
}

function label(tab: SkillTab, props: SkillTabsProps): string {
  if (tab === "staging") return `staging (${props.proposalCount})`
  if (tab === "global") return `global (${props.globalSkills.length})`
  return `local (${props.localSkills.length})`
}

function hint(tab: SkillTab): string {
  if (tab === "staging") {
    return "enter approve · x reject · r refresh · q close"
  }
  if (tab === "global") {
    return "e stage update · d stage delete (--i-understand-this-is-global) · enter show"
  }
  return "e edit in place · d delete in place · enter show"
}
