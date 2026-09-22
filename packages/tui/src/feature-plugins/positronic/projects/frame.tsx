/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi, TuiRouteCurrent } from "@opencode-ai/plugin/tui"
import { TextAttributes } from "@opentui/core"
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

export function Frame(props: { api: TuiPluginApi; title: string; children: JSX.Element }) {
  return (
    <box flexDirection="column" width="100%" height="100%" paddingLeft={1} paddingRight={1}>
      <box flexShrink={0} justifyContent="space-between">
        <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.text}>
          {props.title}
        </text>
        <text fg={props.api.theme.current.textMuted}>q close</text>
      </box>
      <box flexGrow={1} minHeight={0} flexDirection="column">
        {props.children}
      </box>
    </box>
  )
}
