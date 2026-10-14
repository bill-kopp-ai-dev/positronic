/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import type { ScrollBoxRenderable } from "@opentui/core"
import { useTerminalDimensions } from "@opentui/solid"
import type { JSX } from "solid-js"
import { useBindings } from "../../../keymap"

function Review(props: { api: TuiPluginApi; reserve: number; children: JSX.Element }) {
  const dimensions = useTerminalDimensions()
  let scroll: ScrollBoxRenderable | undefined
  useBindings(() => ({
    priority: 2,
    bindings: [
      { key: "pageup", cmd: () => scroll?.scrollBy(-5), desc: "Previous review lines" },
      { key: "pagedown", cmd: () => scroll?.scrollBy(5), desc: "Next review lines" },
    ],
  }))
  return (
    <box flexDirection="column">
      <scrollbox
        ref={(value) => (scroll = value)}
        maxHeight={Math.max(3, Math.floor(dimensions().height * 0.75) - props.reserve)}
      >
        {props.children}
      </scrollbox>
      <text fg={props.api.theme.current.textMuted}>PgUp/PgDn scroll · Esc cancel</text>
    </box>
  )
}
export function prompt(
  api: TuiPluginApi,
  title: string,
  value = "",
  description?: string,
): Promise<string | undefined> {
  return new Promise((resolve) =>
    api.ui.dialog.replace(
      () => (
        <api.ui.DialogPrompt
          title={title}
          value={value}
          description={
            description
              ? () => (
                  <Review api={api} reserve={11}>
                    <text>{description}</text>
                  </Review>
                )
              : undefined
          }
          onConfirm={(value) => {
            resolve(value)
            api.ui.dialog.clear()
          }}
          onCancel={() => {
            resolve(undefined)
            api.ui.dialog.clear()
          }}
        />
      ),
      () => resolve(undefined),
    ),
  )
}
export function confirm(api: TuiPluginApi, title: string, message: string): Promise<boolean> {
  return new Promise((resolve) =>
    api.ui.dialog.replace(
      () => (
        <Review api={api} reserve={3}>
          <api.ui.DialogConfirm
            title={title}
            message={message}
            onConfirm={() => {
              resolve(true)
              api.ui.dialog.clear()
            }}
            onCancel={() => {
              resolve(false)
              api.ui.dialog.clear()
            }}
          />
        </Review>
      ),
      () => resolve(false),
    ),
  )
}
