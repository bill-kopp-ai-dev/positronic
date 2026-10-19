/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { TextAttributes } from "@opentui/core"
import { Card, KeyChip } from "../projects/chrome"
import type { ConfirmationIntent } from "./actions"

export type ConfirmTypedPhraseProps = {
  api: TuiPluginApi
  intent: ConfirmationIntent
  phrase: string
  input: string
  onInputChange: (next: string) => void
  status: "idle" | "loading" | "error"
  errorMessage?: string
}

/**
 * Inline overlay that gates any destructive or globally-scoped operation
 * in the Skills Navigator.
 *
 *   - `global` (any operation) requires the operator to type the full
 *     `<op> global skill <name>` phrase. Mismatch keeps the dialog open
 *     and shows the expected phrase.
 *   - `delete-local` requires the operator to type the skill name back
 *     (rm -I style). The phrase contains no operator prefix.
 *
 * The component is presentation-only: it does not know whether to call
 * `acknowledgeGlobal`. The dispatcher decides once `input === phrase`.
 */
export function ConfirmTypedPhrase(props: ConfirmTypedPhraseProps) {
  const prompt = (): string => {
    const intent = props.intent
    if (intent.kind === "delete-local") {
      return `Delete local skill "${intent.name}" — type the name to confirm:`
    }
    const op = intent.operation
    return `${op} global skill "${intent.name}" — type the phrase to confirm: ${op} global skill ${intent.name}`
  }
  const danger = (): boolean =>
    props.intent.kind === "delete-local" || (props.intent.kind === "global" && props.intent.operation === "delete")
  return (
    <box
      data-testid="confirm-typed-phrase"
      flexGrow={1}
      minHeight={0}
      flexDirection="column"
      alignItems="center"
      paddingTop={1}
    >
      <box width="100%" maxWidth={72} flexDirection="column">
        <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>
          {danger() ? "Confirm destructive action" : "Confirm Global Skill mutation"}
        </text>
        <box paddingTop={1}>
          <Card api={props.api} tone={danger() ? "danger" : "warn"} title={danger() ? "danger" : "review required"}>
            <text>{prompt()}</text>
            <text fg={props.api.theme.current.textMuted}>{`Type exactly: ${props.phrase}`}</text>
          </Card>
        </box>
        <box
          flexDirection="column"
          paddingLeft={1}
          paddingRight={1}
          paddingBottom={1}
          backgroundColor={props.api.theme.current.backgroundElement}
        >
          <input
            value={props.input}
            onInput={(value) => props.onInputChange(value)}
            placeholder={props.phrase}
            focused
            focusedBackgroundColor={props.api.theme.current.backgroundElement}
            cursorColor={props.api.theme.current.primary}
          />
        </box>
        {props.status === "loading" ? (
          <text fg={props.api.theme.current.textMuted}>working...</text>
        ) : props.status === "error" ? (
          <text fg={props.api.theme.current.error ?? props.api.theme.current.text}>
            {`unable to commit: ${props.errorMessage ?? "unknown error"}`}
          </text>
        ) : null}
        <box flexDirection="row" gap={1} paddingTop={1}>
          <KeyChip api={props.api} label="↵ confirm" emphasis="primary" />
          <KeyChip api={props.api} label="esc cancel" />
        </box>
      </box>
    </box>
  )
}

export type ConfirmRejectProps = {
  api: TuiPluginApi
  proposalName: string
  reason: string
  onReasonChange: (next: string) => void
  status: "idle" | "loading" | "error"
  errorMessage?: string
}

export function ConfirmReject(props: ConfirmRejectProps) {
  return (
    <box
      data-testid="confirm-reject"
      flexGrow={1}
      minHeight={0}
      flexDirection="column"
      alignItems="center"
      paddingTop={1}
    >
      <box width="100%" maxWidth={72} flexDirection="column">
        <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>
          Reject proposal
        </text>
        <box paddingTop={1}>
          <Card api={props.api} tone="warn" title="decision note">
            <text>{`Reject proposal ${props.proposalName}? Provide a reason:`}</text>
            <text fg={props.api.theme.current.textMuted}>The proposal remains available for audit.</text>
          </Card>
        </box>
        <box
          flexDirection="column"
          paddingLeft={1}
          paddingRight={1}
          paddingBottom={1}
          backgroundColor={props.api.theme.current.backgroundElement}
        >
          <input
            value={props.reason}
            onInput={(value) => props.onReasonChange(value)}
            placeholder="reason (required)"
            focused
            focusedBackgroundColor={props.api.theme.current.backgroundElement}
            cursorColor={props.api.theme.current.primary}
          />
        </box>
        {props.status === "loading" ? (
          <text fg={props.api.theme.current.textMuted}>rejecting...</text>
        ) : props.status === "error" ? (
          <text fg={props.api.theme.current.error ?? props.api.theme.current.text}>
            {`unable to reject: ${props.errorMessage ?? "unknown error"}`}
          </text>
        ) : null}
        <box flexDirection="row" gap={1} paddingTop={1}>
          <KeyChip api={props.api} label="↵ reject" emphasis="primary" />
          <KeyChip api={props.api} label="esc cancel" />
        </box>
      </box>
    </box>
  )
}
