/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi, TuiRouteCurrent } from "@opencode-ai/plugin/tui"
import { TextAttributes } from "@opentui/core"
import { useTerminalDimensions } from "@opentui/solid"
import type { JSX } from "solid-js"
import { useBindings } from "../../../keymap"

function returnRoute(api: TuiPluginApi) {
  const value: Record<string, unknown> | undefined =
    "params" in api.route.current ? api.route.current.params : undefined
  return isRoute(value?.returnRoute) ? value.returnRoute : undefined
}

function isRoute(value: unknown): value is TuiRouteCurrent {
  return typeof value === "object" && value !== null && "name" in value && typeof value.name === "string"
}

export function navigateToReturnRoute(api: TuiPluginApi) {
  const route = returnRoute(api)
  api.route.navigate(route?.name ?? "home", route && "params" in route ? route.params : undefined)
}

export function useCloseRoute(api: TuiPluginApi) {
  useBindings(() => ({
    commands: [
      {
        name: "positronic.close",
        title: "Close Positronic route",
        category: "Positronic",
        run() {
          navigateToReturnRoute(api)
        },
      },
    ],
    bindings: [{ key: "q,escape", cmd: "positronic.close", desc: "Close Positronic route" }],
  }))
}

/**
 * Frame provides the chrome that wraps the Projects Navigator content.
 *
 * Layout (top to bottom):
 *   ┌───────────────────────────────────────────────┐
 *   │  ❮ Title                          ⓘ Close  │   ← header (border bottom)
 *   ├───────────────────────────────────────────────┤
 *   │  body (flexGrow=1)                           │
 *   │                                               │
 *   ├───────────────────────────────────────────────┤
 *   │  hint  •  status  •  keymap                   │   ← footer (border top)
 *   └───────────────────────────────────────────────┘
 *
 * Renderers are free to inject any `body` content: <ProjectsBrowse>,
 * <ProjectTree>, etc. The footer is split in three zones so the
 * operator can scan keymaps at a glance without scrolling.
 */
export function Frame(props: {
  api: TuiPluginApi
  title: string
  hint?: string
  status?: string
  keymap?: string
  headerHint?: string
  compact?: boolean
  footer?: JSX.Element
  children: JSX.Element
}): JSX.Element {
  const dimensions = useTerminalDimensions()
  const compact = () => props.compact ?? dimensions().height < 16
  return (
    <box
      data-testid="positronic-frame"
      flexDirection="column"
      width="100%"
      height="100%"
      border={["left", "right"]}
      borderColor={props.api.theme.current.borderSubtle ?? props.api.theme.current.textMuted}
      backgroundColor={props.api.theme.current.background}
    >
      <box
        data-testid="positronic-frame-header"
        flexShrink={0}
        flexDirection="row"
        justifyContent="space-between"
        paddingTop={compact() ? 0 : 1}
        paddingBottom={compact() ? 0 : 1}
        paddingLeft={compact() ? 1 : 3}
        paddingRight={compact() ? 1 : 3}
        border={["bottom"]}
        borderColor={props.api.theme.current.borderActive ?? props.api.theme.current.primary}
        backgroundColor={props.api.theme.current.backgroundPanel}
      >
        <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>
          {`❮ ${props.title}`}
        </text>
        <text fg={props.api.theme.current.textMuted}>[{props.headerHint ?? "? help · esc close"}]</text>
      </box>
      <box
        data-testid="positronic-frame-body"
        flexGrow={1}
        minHeight={0}
        flexDirection="column"
        paddingTop={compact() ? 0 : 1}
        paddingBottom={compact() ? 0 : 1}
        paddingLeft={compact() ? 1 : 2}
        paddingRight={compact() ? 1 : 2}
      >
        {props.children}
      </box>
      <box
        data-testid="positronic-frame-footer"
        flexShrink={0}
        flexDirection="row"
        justifyContent="space-between"
        paddingTop={compact() ? 0 : 1}
        paddingBottom={compact() ? 0 : 1}
        paddingLeft={compact() ? 1 : 3}
        paddingRight={compact() ? 1 : 3}
        border={["top"]}
        borderColor={props.api.theme.current.borderActive ?? props.api.theme.current.primary}
        backgroundColor={props.api.theme.current.backgroundPanel}
      >
        {props.footer ?? (
          <>
            <text fg={props.api.theme.current.textMuted}>{props.hint ?? ""}</text>
            <text fg={props.api.theme.current.text}>{props.status ?? ""}</text>
            <text fg={props.api.theme.current.textMuted}>{props.keymap ?? ""}</text>
          </>
        )}
      </box>
    </box>
  )
}
