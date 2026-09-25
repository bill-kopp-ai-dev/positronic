/** @jsxImportSource @opentui/solid */
import { TextAttributes } from "@opentui/core"
import { For } from "solid-js"
import type { JSX } from "solid-js"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import type { DetailTab } from "./types"

const TABS: ReadonlyArray<{ id: DetailTab; label: string }> = [
  { id: "status", label: "STATUS" },
  { id: "lifecycle", label: "LIFECYCLE" },
  { id: "meta", label: "META" },
  { id: "limits", label: "LIMITS" },
]

export function GoalTabs(props: { api: TuiPluginApi; active: DetailTab; onSelect: (tab: DetailTab) => void }) {
  return (
    <box
      data-testid="goals-tabs"
      flexShrink={0}
      flexDirection="row"
      gap={1}
      paddingTop={1}
      paddingBottom={1}
      border={["bottom"]}
      borderColor={props.api.theme.current.borderSubtle ?? props.api.theme.current.textMuted}
      backgroundColor={props.api.theme.current.backgroundPanel}
    >
      <For each={TABS}>
        {(tab): JSX.Element => {
          const isActive = (): boolean => props.active === tab.id
          return (
            <box
              data-testid={`goals-tab-${tab.id}`}
              paddingLeft={1}
              paddingRight={1}
              backgroundColor={isActive() ? props.api.theme.current.backgroundElement : undefined}
              onMouseUp={() => props.onSelect(tab.id)}
            >
              <text
                attributes={isActive() ? TextAttributes.BOLD : undefined}
                fg={isActive() ? props.api.theme.current.primary : props.api.theme.current.textMuted}
              >
                {`${isActive() ? "▸ " : ""}${tab.label}`}
              </text>
            </box>
          )
        }}
      </For>
    </box>
  )
}
