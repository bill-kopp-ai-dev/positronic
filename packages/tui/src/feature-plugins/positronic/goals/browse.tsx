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
 *
 * Implementation note: every visible string lives inside its own
 * `<text>` node and is always a single template-string expression.
 * Nesting `<text>` inside `<text>` (or `<box>` inside `<text>`) or
 * mixing multiple JSX children inside one `<text>` crashes the
 * OpenTUI reconciler with
 * `TextNodeRenderable only accepts strings, TextNodeRenderable
 * instances, or StyledText instances`. We therefore render coloured
 * runs as sibling `<text>` nodes inside a flex `<box>`, never
 * nested, and use template strings (`${x} · ${y}`) instead of
 * mixed `{x} · {y}` children.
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
              {"No goal is set for this session. Use the slash command "}
            </text>
            <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>
              {"/goal <objective>"}
            </text>
            <text fg={props.api.theme.current.textMuted}>
              {" to create one."}
            </text>
          </box>
        }
      >
        {(goal) => (
          <box flexDirection="column" paddingLeft={1} paddingRight={1}>
            <text fg={props.focused ? props.api.theme.current.primary : props.api.theme.current.textMuted}>
              {`${accent()} ${goal().sessionID}`}
            </text>
            <text>{goal().objective}</text>
            <text fg={props.api.theme.current.textMuted}>
              {`${goal().status} · ${goal().progress.turns} turns · ${goal().progress.tokens} tokens`}
            </text>
          </box>
        )}
      </Show>
      <text data-testid="goals-browse-count" fg={props.api.theme.current.textMuted}>
        {`goal · ${label()}`}
      </text>
    </box>
  )
}
