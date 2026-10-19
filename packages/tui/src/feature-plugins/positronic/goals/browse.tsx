/** @jsxImportSource @opentui/solid */
import { Show } from "solid-js"
import { TextAttributes } from "@opentui/core"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { KeyChip, SectionHeader, SelectionAccent, StatusBadge } from "../projects/chrome"
import { actionHint, ageLabel, statusKind, statusLabel } from "./presentation"
import type { GoalRecord } from "./types"
import { formatMillionTokens } from "./limits"

export type GoalBrowseProps = {
  api: TuiPluginApi
  goal: GoalRecord | undefined
  focused: boolean
}

/** A compact summary of the session's one goal, not a one-item list. */
export function GoalBrowse(props: GoalBrowseProps) {
  return (
    <box data-testid="goals-browse" flexDirection="column" width="100%" height="100%">
      <SectionHeader api={props.api} label="GOAL SUMMARY" />
      <Show
        when={props.goal}
        fallback={
          <box data-testid="goals-empty" flexDirection="column" paddingTop={2} paddingLeft={2} paddingRight={2}>
            <text attributes={TextAttributes.BOLD}>No goal for this session</text>
            <text fg={props.api.theme.current.textMuted}>Use /goal &lt;objective&gt; to create one.</text>
          </box>
        }
      >
        {(goal) => (
          <box flexDirection="column" paddingTop={1} paddingLeft={1} paddingRight={1} gap={1}>
            <box flexDirection="row" gap={1} backgroundColor={props.focused ? props.api.theme.current.backgroundElement : undefined}>
              <SelectionAccent api={props.api} selected={props.focused} />
              <text attributes={TextAttributes.BOLD}>{goal().displayName || goal().projectKey}</text>
            </box>
            <StatusBadge api={props.api} kind={statusKind(goal().status)} label={statusLabel(goal().status)} />
            <text fg={props.api.theme.current.textMuted}>{`Updated ${ageLabel(goal().updatedAt)}`}</text>
            <box paddingTop={1} flexDirection="column">
              <text attributes={TextAttributes.BOLD}>LIMITS USED</text>
              <text fg={props.api.theme.current.textMuted}>{`Turns  ${goal().progress.turns} / ${goal().limits.maxTurns}`}</text>
              <text fg={props.api.theme.current.textMuted}>
                {`Tokens ${formatMillionTokens(goal().progress.tokens)} / ${formatMillionTokens(goal().limits.maxTokens)}`}
              </text>
            </box>
            <box paddingTop={1} flexDirection="column">
              <text attributes={TextAttributes.BOLD}>AVAILABLE ACTIONS</text>
              <KeyChip api={props.api} label={actionHint(goal())} emphasis="primary" />
            </box>
          </box>
        )}
      </Show>
    </box>
  )
}
