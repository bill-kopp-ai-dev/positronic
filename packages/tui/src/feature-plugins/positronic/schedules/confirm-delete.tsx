/** @jsxImportSource @opentui/solid */
import { TextAttributes, type RGBA } from "@opentui/core"
import type { JSX } from "solid-js"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { KeyChip } from "../projects/chrome"

export type ConfirmDeleteScheduleProps = {
  api: TuiPluginApi
  name: string
  input: string
  onInputChange: (next: string) => void
  status: "idle" | "loading" | "error"
  errorMessage?: string
}

/**
 * Inline overlay that gates the destructive `delete` action from the
 * Schedules tab of the Schedule Workshop. The operator must type the
 * exact phrase `delete <name>` to enable the destructive keybinding.
 *
 *   - `Type exactly: delete <name>` is shown above the input so the
 *     expected phrase is always visible.
 *   - The input is single-line (`<input>`) with the same phrase as
 *     `placeholder`, so an empty submit only happens by accident.
 *   - The `[↵ confirm]` chip is rendered with `primary` emphasis when
 *     `input === phrase` and `muted` otherwise, giving the operator
 *     live feedback that they have typed the correct phrase.
 *
 * The dispatcher is responsible for actually calling
 * `schedulesApi.delete` once the user submits with a matching input;
 * this component is presentation-only.
 */
export function ConfirmDeleteSchedule(props: ConfirmDeleteScheduleProps): JSX.Element {
  const phrase = (): string => `delete ${props.name}`
  const matched = (): boolean => props.input === phrase()
  const errorColor = (): string | RGBA =>
    props.api.theme.current.error ?? props.api.theme.current.text
  const mutedColor = (): string | RGBA => props.api.theme.current.textMuted
  const borderColor = (): string | RGBA =>
    matched() ? errorColor() : (props.api.theme.current.borderSubtle ?? mutedColor())
  return (
    <box
      data-testid="schedules-confirm-delete"
      flexGrow={1}
      minHeight={0}
      flexDirection="column"
      alignItems="center"
      justifyContent="center"
      paddingLeft={2}
      paddingRight={2}
    >
      <box
        data-testid="schedules-confirm-delete-dialog"
        width="70%"
        minWidth={56}
        maxWidth={88}
        flexDirection="column"
        border
        borderStyle="rounded"
        borderColor={errorColor()}
        title=" Delete schedule? "
        titleColor={errorColor()}
        paddingTop={1}
        paddingBottom={1}
        paddingLeft={3}
        paddingRight={3}
        backgroundColor={props.api.theme.current.backgroundPanel}
      >
        <box flexDirection="column" gap={1}>
          <text attributes={TextAttributes.BOLD} fg={errorColor()}>
            {props.name}
          </text>
          <text fg={props.api.theme.current.text}>
            Deleting removes this schedule. Historical runs remain in storage but
            are no longer available by name.
          </text>
          <text attributes={TextAttributes.BOLD} fg={errorColor()}>
            {"⚠ This action cannot be undone."}
          </text>
          <text fg={props.api.theme.current.text}>To confirm, type the exact phrase:</text>
          <text fg={mutedColor()}>{`Type exactly: ${phrase()}`}</text>
          <box
            flexDirection="row"
            gap={1}
            paddingTop={1}
            paddingBottom={1}
            paddingLeft={1}
            paddingRight={1}
            border={["bottom"]}
            borderColor={borderColor()}
          >
            <text attributes={TextAttributes.BOLD} fg={mutedColor()}>{">"}</text>
            <input
              data-testid="schedules-confirm-delete-input"
              value={props.input}
              onInput={(value) => props.onInputChange(value)}
              placeholder={phrase()}
              focused
              focusedBackgroundColor={props.api.theme.current.backgroundElement}
              cursorColor={errorColor()}
            />
          </box>
          {props.status === "loading" ? (
            <text fg={mutedColor()}>deleting...</text>
          ) : props.status === "error" ? (
            <text fg={errorColor()}>
              {`unable to delete: ${props.errorMessage ?? "unknown error"}`}
            </text>
          ) : null}
          <box flexDirection="row" gap={2} paddingTop={1}>
            <KeyChip api={props.api} label="Esc / Ctrl+C cancel" />
            <KeyChip
              api={props.api}
              label={matched() ? "\u21B5 Delete schedule" : "\u21B5 Type the phrase to enable"}
              emphasis={matched() ? "primary" : "muted"}
            />
          </box>
        </box>
      </box>
    </box>
  )
}