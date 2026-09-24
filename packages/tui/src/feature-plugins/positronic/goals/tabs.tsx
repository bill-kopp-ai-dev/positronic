/** @jsxImportSource @opentui/solid */
import { TextAttributes } from "@opentui/core"
import { For } from "solid-js"
import type { JSX } from "solid-js"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import type { DetailTab } from "./types"

const TABS: ReadonlyArray<{ id: DetailTab; label: string }> = [
  { id: "status", label: "STATUS" },
  { id: "lifecycle", label: "LIFECYCLE" },
  { id: "history", label: "HISTORY" },
  { id: "meta", label: "META" },
]

export function GoalTabs(props: { api: TuiPluginApi; active: DetailTab; onSelect: (tab: DetailTab) => void }) {
  return (
    <box data-testid="goals-tabs" flexDirection="row">
      <For each={TABS}>
        {(tab): JSX.Element => {
          const isActive = (): boolean => props.active === tab.id
          return (
            <text
              attributes={isActive() ? TextAttributes.BOLD : undefined}
              fg={isActive() ? props.api.theme.current.primary : props.api.theme.current.textMuted}
            >
              {" "}
              {tab.label}{" "}
            </text>
          )
        }}
      </For>
    </box>
  )
}
