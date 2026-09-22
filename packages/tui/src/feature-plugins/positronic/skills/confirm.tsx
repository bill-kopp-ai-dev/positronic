/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { Match, Show, Switch } from "solid-js"

export type ConfirmGlobalProps = {
  api: TuiPluginApi
  operation: "create" | "update" | "delete"
  name: string
  phrase: string
  input: string
  onInputChange: (next: string) => void
  status: "idle" | "loading" | "error"
  errorMessage?: string
  onCancel?: () => void
}

/**
 * `<ConfirmGlobal>` is the inline overlay shown for any mutation that
 * targets a Global Skill. The operator must type the exact phrase
 * `create global skill <name>` (or `update`/`delete`) — the
 * `--i-understand-this-is-global` policy is enforced in the service
 * layer, so any mistyped phrase returns `forbidden-global-action`.
 */
export function ConfirmGlobal(props: ConfirmGlobalProps) {
  return (
    <box data-testid="confirm-global" flexGrow={1} minHeight={0} flexDirection="column">
      <text fg={props.api.theme.current.primary}>
        Confirm global mutation: {props.operation} {props.name}
      </text>
      <text fg={props.api.theme.current.textMuted}>
        Type exactly: <text fg={props.api.theme.current.text}>{props.phrase}</text>
      </text>
      <input
        value={props.input}
        onInput={(value) => props.onInputChange(value)}
        placeholder={props.phrase}
        focusedBackgroundColor={props.api.theme.current.backgroundElement}
        cursorColor={props.api.theme.current.primary}
      />
      <Switch>
        <Match when={props.status === "loading"}>
          <text fg={props.api.theme.current.textMuted}>staging proposal...</text>
        </Match>
        <Match when={props.status === "error"}>
          <text fg="red">unable to stage: {props.errorMessage ?? "unknown error"}</text>
        </Match>
      </Switch>
      <text fg={props.api.theme.current.textMuted}>return confirm · esc cancel</text>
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
  onCancel?: () => void
}

export function ConfirmReject(props: ConfirmRejectProps) {
  return (
    <box data-testid="confirm-reject" flexGrow={1} minHeight={0} flexDirection="column">
      <text fg={props.api.theme.current.primary}>Reject proposal {props.proposalName}? Provide a reason:</text>
      <input
        value={props.reason}
        onInput={(value) => props.onReasonChange(value)}
        placeholder="reason (required)"
        focusedBackgroundColor={props.api.theme.current.backgroundElement}
        cursorColor={props.api.theme.current.primary}
      />
      <Switch>
        <Match when={props.status === "loading"}>
          <text fg={props.api.theme.current.textMuted}>rejecting...</text>
        </Match>
        <Match when={props.status === "error"}>
          <text fg="red">unable to reject: {props.errorMessage ?? "unknown error"}</text>
        </Match>
      </Switch>
      <text fg={props.api.theme.current.textMuted}>return confirm · esc cancel</text>
    </box>
  )
}
