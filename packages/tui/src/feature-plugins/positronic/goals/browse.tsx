/** @jsxImportSource @opentui/solid */
import { TextAttributes } from "@opentui/core"
import { Show } from "solid-js"
import { SectionHeader } from "../projects/chrome"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import type { GoalRecord } from "./types"

export type GoalBrowseProps = {
  api: TuiPluginApi
  goal: GoalRecord | undefined
  focused: boolean
}

/**
 * Goal Workshop — left pane.
 *
 * Always renders zero or one row. The footer copy switches between
 * `0 goals` and `1 goal` to mirror the Skills / Projects navigator
 * vocabulary without pretending we are listing sessions.
 */
export function GoalBrowse(props: GoalBrowseProps) {
  const count = (): number => (props.goal ? 1 : 0)
  const label = (): string => (props.goal ? "1 goal" : "0 goals")
  const accent = (): string => (props.focused ? "┃" : " ")
  return (
    <box data-testid="goals-browse" flexDirection="column" width="100%" height="100%">
      <SectionHeader api={props.api} label="CURRENT GOAL" count={count()} />
      <Show
        when={props.goal}
        fallback={
          <box
            data-testid="goals-empty"
            flexDirection="column"
            paddingTop={1}
            paddingLeft={1}
            paddingRight={1}
          >
            <text fg={props.api.theme.current.textMuted}>
              No goal is set for this session. Use the slash command{" "}
              <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>
                /goal &lt;objective&gt;
              </text>{" "}
              to create one.
            </text>
          </box>
        }
      >
        {(goal) => (
          <box flexDirection="column" paddingLeft={1} paddingRight={1}>
            <text>
              <text fg={props.focused ? props.api.theme.current.primary : props.api.theme.current.textMuted}>
                {accent()}{" "}
              </text>
              {goal().sessionID}
            </text>
            <text>{goal().objective}</text>
            <text fg={props.api.theme.current.textMuted}>
              {goal().status} · {goal().progress.turns} turns · {goal().progress.tokens} tokens
            </text>
          </box>
        )}
      </Show>
      <text data-testid="goals-browse-count" fg={props.api.theme.current.textMuted}>
        goal · {label()}
      </text>
    </box>
  )
}
