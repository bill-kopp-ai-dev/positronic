/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { For, Show } from "solid-js"
import type { DiagramLayout } from "./layout"
export function Diagram(props: { api: TuiPluginApi; layout: DiagramLayout; truncated: boolean }) {
  return (
    <box
      flexDirection="column"
      flexShrink={0}
      height={
        props.layout.lines.length +
        Number(props.layout.compact) +
        Number(props.layout.truncated || props.truncated) +
        Number(props.layout.supplemental)
      }
      data-testid="memory-diagram"
    >
      <For each={props.layout.lines}>
        {(line) => (
          <text height={1} flexShrink={0} fg={props.api.theme.current.text}>
            {line}
          </text>
        )}
      </For>
      <Show when={props.layout.compact}>
        <text height={1} flexShrink={0}>
          Compact view: use the relation list below.
        </text>
      </Show>
      <Show when={props.layout.truncated || props.truncated}>
        <text height={1} flexShrink={0} fg={props.api.theme.current.warning}>
          Some relations are outside this diagram. Enter opens the relation list.
        </text>
      </Show>
      <Show when={props.layout.supplemental}>
        <text height={1} flexShrink={0}>
          Cycles and additional relations are listed in the detail.
        </text>
      </Show>
    </box>
  )
}
