/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { Match, Show, Switch } from "solid-js"
import type { ProjectListItem, ProjectSummary } from "./types"

export type ConfirmCloseProps = {
  api: TuiPluginApi
  item: ProjectListItem | undefined
  status: "idle" | "loading" | "error"
  errorMessage?: string
}

export type ConfirmEditProps = {
  api: TuiPluginApi
  relpath: string
  sensitive: boolean
  status: "idle" | "loading" | "error"
  errorMessage?: string
}

/**
 * `<ConfirmClose>` renders the inline `[Y/n]` confirmation prompt in the
 * right pane of the Projects Navigator. While the prompt is active the
 * left list is rendered with `focusable={false}` so the keymap only
 * observes the `confirm-close` bindings.
 *
 * The default action is `n` (cancel): `enter` is treated as `n` so an
 * accidental keypress does not close the project.
 */
export function ConfirmClose(props: ConfirmCloseProps) {
  const summary = (): ProjectSummary | undefined => props.item?.summary
  return (
    <box data-testid="confirm-close" flexGrow={1} minHeight={0} flexDirection="column">
      <Show
        when={summary()}
        fallback={
          <text fg={props.api.theme.current.textMuted}>Select an open project to close.</text>
        }
      >
        {(s) => (
          <>
            <text>Close {s().displayName}? [Y/n]</text>
            <text fg={props.api.theme.current.textMuted}>
              (open: {s().open ? "yes" : "no"}, trust: {s().trust})
            </text>
            <Switch>
              <Match when={props.status === "loading"}>
                <text fg={props.api.theme.current.textMuted}>closing...</text>
              </Match>
              <Match when={props.status === "error"}>
                <text fg="red">unable to close: {props.errorMessage ?? "unknown error"}</text>
              </Match>
            </Switch>
          </>
        )}
      </Show>
    </box>
  )
}

/**
 * `<ConfirmEdit>` renders the right-pane prompt for the `confirm-edit`
 * mode. The trust gate decides whether editing the file even needs a
 * confirmation, so the component is only mounted when the prompt is
 * actually required (e.g. `default` trust + sensitive path).
 *
 * The default action is `y` (proceed). `enter` accepts so the user can
 * confirm with one key.
 */
export function ConfirmEdit(props: ConfirmEditProps) {
  return (
    <box data-testid="confirm-edit" flexGrow={1} minHeight={0} flexDirection="column">
      <text>
        Edit {props.relpath}? {props.sensitive ? "(sense) " : ""}[Y/n]
      </text>
      <text fg={props.api.theme.current.textMuted}>
        {props.sensitive
          ? "(this file is sensitive; the trust gate requires explicit confirmation)"
          : "(trust gate requires explicit confirmation)"}
      </text>
      <Switch>
        <Match when={props.status === "loading"}>
          <text fg={props.api.theme.current.textMuted}>starting editor...</text>
        </Match>
        <Match when={props.status === "error"}>
          <text fg="red">unable to start editor: {props.errorMessage ?? "unknown error"}</text>
        </Match>
      </Switch>
    </box>
  )
}
