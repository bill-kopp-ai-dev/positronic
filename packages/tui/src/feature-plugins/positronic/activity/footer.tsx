/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { TextAttributes } from "@opentui/core"

/**
 * The activity entry of the session footer. It opens the activity panel of
 * the session the operator is looking at; the panel itself only reads.
 */
export function ActivityFooterEntry(props: { api: TuiPluginApi; sessionID: string }) {
  return (
    <text
      data-testid="activity-footer-entry"
      attributes={TextAttributes.BOLD}
      fg={props.api.theme.current.textMuted}
      onMouseUp={() =>
        props.api.route.navigate("activity-panel", {
          sessionID: props.sessionID,
          returnRoute: props.api.route.current,
        })
      }
    >
      <span style={{ fg: props.api.theme.current.primary }}>▸ </span>activity
    </text>
  )
}
