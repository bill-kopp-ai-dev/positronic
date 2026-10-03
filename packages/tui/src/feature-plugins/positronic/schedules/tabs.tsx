/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"

export type ScheduleTab = "schedules" | "heartbeats"

export function ScheduleTabs(props: { api: TuiPluginApi; active: ScheduleTab; onSelect: (tab: ScheduleTab) => void }) {
  return (
    <box
      flexDirection="row"
      gap={2}
      paddingBottom={1}
      border={["bottom"]}
      borderColor={props.api.theme.current.borderSubtle}
    >
      <text
        onMouseUp={() => props.onSelect("schedules")}
        fg={props.active === "schedules" ? props.api.theme.current.primary : props.api.theme.current.textMuted}
      >
        1 SCHEDULES
      </text>
      <text
        onMouseUp={() => props.onSelect("heartbeats")}
        fg={props.active === "heartbeats" ? props.api.theme.current.primary : props.api.theme.current.textMuted}
      >
        2 HEARTBEATS
      </text>
    </box>
  )
}
