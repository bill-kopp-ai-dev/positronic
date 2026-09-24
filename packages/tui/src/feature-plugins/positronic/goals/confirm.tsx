/** @jsxImportSource @opentui/solid */
import { TextAttributes } from "@opentui/core"
import type { JSX } from "solid-js"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import type { GoalConfirmationIntent } from "./actions"

export type ConfirmGoalProps = {
  api: TuiPluginApi
  intent: GoalConfirmationIntent
  reasonInput?: string
  onReasonChange?: (next: string) => void
  confirmInput?: string
  onConfirmInputChange?: (next: string) => void
  status: "idle" | "loading" | "error"
  errorMessage?: string
}

function prompt(intent: GoalConfirmationIntent): string {
  switch (intent.kind) {
    case "pause":
      return `Pause the current goal? Operator may include a reason below.`
    case "resume":
      return `Resume the current goal and clear its pause reason?`
    case "clear":
      return intent.notice
        ? `Clear the current goal? ${intent.notice}`
        : `Clear the current goal? This removes the goal entirely.`
  }
}

export function ConfirmGoal(props: ConfirmGoalProps): JSX.Element {
  const isClear = (): boolean => props.intent.kind === "clear"
  const phrase = (): string => `clear goal ${props.intent.goal.sessionID}`
  const matched = (): boolean => isClear() && (props.confirmInput ?? "") === phrase()
  return (
    <box
      data-testid="goals-confirm"
      flexGrow={1}
      minHeight={0}
      flexDirection="column"
      alignItems="center"
      paddingTop={1}
    >
      <box width="100%" maxWidth={80} flexDirection="column">
        <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>
          Confirm goal mutation
        </text>
        <box paddingTop={1}>
          <text>{prompt(props.intent)}</text>
        </box>
        {props.intent.kind === "pause" ? (
          <box flexDirection="column" paddingTop={1}>
            <text fg={props.api.theme.current.textMuted}>reason (optional):</text>
            <input
              value={props.reasonInput ?? ""}
              onInput={(value) => props.onReasonChange?.(value)}
              placeholder="why are we pausing?"
              focused
              cursorColor={props.api.theme.current.primary}
            />
          </box>
        ) : null}
        {isClear() ? (
          <box flexDirection="column" paddingTop={1}>
            <text fg={props.api.theme.current.textMuted}>{`type exactly: ${phrase()}`}</text>
            <input
              value={props.confirmInput ?? ""}
              onInput={(value) => props.onConfirmInputChange?.(value)}
              placeholder={phrase()}
              focused
              cursorColor={props.api.theme.current.primary}
            />
          </box>
        ) : null}
        {props.status === "loading" ? (
          <text fg={props.api.theme.current.textMuted}>working...</text>
        ) : props.status === "error" ? (
          <text fg={props.api.theme.current.error ?? props.api.theme.current.text}>
            {`unable to commit: ${props.errorMessage ?? "unknown error"}`}
          </text>
        ) : null}
        <box paddingTop={1}>
          <text fg={props.api.theme.current.textMuted}>
            {`↵ confirm · esc cancel${
              matched() ? "" : isClear() ? " (type the phrase to enable confirm)" : ""
            }`}
          </text>
        </box>
      </box>
    </box>
  )
}
