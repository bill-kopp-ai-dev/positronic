/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { TextAttributes } from "@opentui/core"
import { Match, Show, Switch } from "solid-js"
import type { ProjectListItem, ProjectSummary } from "./types"
import { Card, StatusBadge } from "./chrome"
import { safeStats } from "./types"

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

export type ConfirmDeleteProps = {
  api: TuiPluginApi
  item: ProjectListItem | undefined
  status: "idle" | "loading" | "error"
  errorMessage?: string
  typedName: string
  onTypedNameChange: (next: string) => void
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
    <box
      data-testid="confirm-close"
      flexGrow={1}
      minHeight={0}
      flexDirection="column"
      alignItems="center"
      justifyContent="center"
      paddingLeft={2}
      paddingRight={2}
    >
      <Show
        when={summary()}
        fallback={
          <text fg={props.api.theme.current.textMuted}>Select an open project to close.</text>
        }
      >
        {(s) => (
          <box
            data-testid="confirm-close-dialog"
            width="70%"
            minWidth={44}
            maxWidth={76}
            flexDirection="column"
            border
            borderStyle="rounded"
            borderColor={props.api.theme.current.warning ?? props.api.theme.current.primary}
            title=" Close project? "
            titleColor={props.api.theme.current.warning ?? props.api.theme.current.primary}
            paddingTop={1}
            paddingBottom={1}
            paddingLeft={3}
            paddingRight={3}
            backgroundColor={props.api.theme.current.backgroundPanel}
          >
            <box flexDirection="column" gap={1}>
              <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.warning ?? props.api.theme.current.primary}>
                {s().displayName}
              </text>
              <text fg={props.api.theme.current.textMuted}>{s().projectRoot}</text>
              <box flexDirection="row" gap={1}>
                <Show when={s().git}>
                  <text fg={props.api.theme.current.success ?? props.api.theme.current.textMuted}>
                    {`⎇ ${safeStats(s()).branch ?? "git"}`}
                  </text>
                </Show>
                <text fg={props.api.theme.current.textMuted}>Effective selection</text>
              </box>
              <text fg={props.api.theme.current.text}>
                Closing clears the current session selection or Home destination.
              </text>
              <text fg={props.api.theme.current.textMuted}>
                Files, Git history, journal, project data and the persisted operator selection remain untouched.
              </text>
              <box flexDirection="row" gap={2} paddingTop={1}>
                <box paddingLeft={1} paddingRight={1} backgroundColor={props.api.theme.current.backgroundElement}>
                  <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>
                    [Enter / n / Esc] Cancel
                  </text>
                </box>
                <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.warning ?? props.api.theme.current.primary}>
                  [y] Close project
                </text>
              </box>
              <Switch>
                <Match when={props.status === "loading"}>
                  <StatusBadge api={props.api} kind="loading" label="closing..." />
                </Match>
                <Match when={props.status === "error"}>
                  <StatusBadge api={props.api} kind="error" label="unable to close" />
                  <text fg={props.api.theme.current.error ?? "red"}>
                    unable to close: {props.errorMessage ?? "unknown error"}
                  </text>
                </Match>
              </Switch>
            </box>
          </box>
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
      <Card api={props.api} tone={props.sensitive ? "danger" : "warn"} title={props.sensitive ? "Sensitive file" : "Trust gate"}>
        <box flexDirection="row">
          <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>
            Edit {props.relpath}?
          </text>
          <Show when={props.sensitive}>
            <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.error ?? "red"}>
              {"  ⚠ sensitive"}
            </text>
          </Show>
        </box>
        <text fg={props.api.theme.current.textMuted}>
          {props.sensitive
            ? "this file is sensitive; the trust gate requires explicit confirmation."
            : "trust gate requires explicit confirmation."}
        </text>
        <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>[Y/n] confirm</text>
      </Card>
      <Switch>
        <Match when={props.status === "loading"}>
          <StatusBadge api={props.api} kind="loading" label="starting editor..." />
        </Match>
        <Match when={props.status === "error"}>
          <StatusBadge api={props.api} kind="error" label="unable to start editor" />
          <text fg="red">unable to start editor: {props.errorMessage ?? "unknown error"}</text>
        </Match>
      </Switch>
    </box>
  )
}

/**
 * `<ConfirmDelete>` is the destructive counterpart of `<ConfirmClose>`.
 * Same layout and default-cancel semantics (`enter` cancels, `y` is
 * the only path forward), but with the `error` theme tone and a
 * stronger body copy that explicitly calls out the irreversibility
 * of the action. Mounted while the operator is in `confirm-delete`
 * mode and the left list is rendered with `focusable={false}` so
 * the keymap only observes the `confirm-delete` bindings.
 */
export function ConfirmDelete(props: ConfirmDeleteProps) {
  const summary = (): ProjectSummary | undefined => props.item?.summary
  const errorColor = props.api.theme.current.error ?? "red"
  const mutedColor = props.api.theme.current.textMuted ?? "gray"
  const matches = (): boolean => {
    const target = summary()?.displayName ?? ""
    return props.typedName === target
  }
  return (
    <box
      data-testid="confirm-delete"
      flexGrow={1}
      minHeight={0}
      flexDirection="column"
      alignItems="center"
      justifyContent="center"
      paddingLeft={2}
      paddingRight={2}
    >
      <Show
        when={summary()}
        fallback={
          <text fg={props.api.theme.current.textMuted}>Select a project to delete.</text>
        }
      >
        {(s) => (
          <box
            data-testid="confirm-delete-dialog"
            width="70%"
            minWidth={56}
            maxWidth={88}
            flexDirection="column"
            border
            borderStyle="rounded"
            borderColor={errorColor}
            title=" Delete project? "
            titleColor={errorColor}
            paddingTop={1}
            paddingBottom={1}
            paddingLeft={3}
            paddingRight={3}
            backgroundColor={props.api.theme.current.backgroundPanel}
          >
            <box flexDirection="column" gap={1}>
              <text attributes={TextAttributes.BOLD} fg={errorColor}>
                {s().displayName}
              </text>
              <text fg={mutedColor}>{s().projectRoot}</text>
              <box flexDirection="row" gap={1}>
                <Show when={s().git}>
                  <text fg={props.api.theme.current.success ?? mutedColor}>
                    {`⎇ ${safeStats(s()).branch ?? "git"}`}
                  </text>
                </Show>
                <text fg={mutedColor}>Open project</text>
              </box>
              <text fg={props.api.theme.current.text}>
                Deleting removes this project directory AND every file
                inside it — source, .positronic/, git history, journal.
              </text>
              <text attributes={TextAttributes.BOLD} fg={errorColor}>
                {"⚠ This action cannot be undone."}
              </text>
              <text fg={props.api.theme.current.text}>
                To confirm, type the full project name:
              </text>
              <box
                flexDirection="row"
                gap={1}
                paddingTop={1}
                paddingBottom={1}
                paddingLeft={1}
                paddingRight={1}
                border={["bottom"]}
                borderColor={matches() ? errorColor : props.api.theme.current.border ?? mutedColor}
              >
                <text attributes={TextAttributes.BOLD} fg={mutedColor}>{">"}</text>
                <input
                  data-testid="confirm-delete-input"
                  value={props.typedName}
                  onInput={(value) => props.onTypedNameChange(value)}
                  placeholder={`type "${s().displayName}" and press ↵ to delete`}
                  focused
                  focusedBackgroundColor={props.api.theme.current.backgroundElement}
                  cursorColor={errorColor}
                />
              </box>
              <box flexDirection="row" gap={2} paddingTop={1}>
                <box paddingLeft={1} paddingRight={1} backgroundColor={props.api.theme.current.backgroundElement}>
                  <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>
                    [Esc / Ctrl+C] Cancel
                  </text>
                </box>
                <text
                  attributes={TextAttributes.BOLD}
                  fg={matches() ? errorColor : mutedColor}
                >
                  [↵] Delete project
                </text>
              </box>
              <Switch>
                <Match when={props.status === "loading"}>
                  <StatusBadge api={props.api} kind="loading" label="deleting..." />
                </Match>
                <Match when={props.status === "error"}>
                  <StatusBadge api={props.api} kind="error" label="unable to delete" />
                  <text fg={errorColor}>
                    unable to delete: {props.errorMessage ?? "unknown error"}
                  </text>
                </Match>
              </Switch>
            </box>
          </box>
        )}
      </Show>
    </box>
  )
}
