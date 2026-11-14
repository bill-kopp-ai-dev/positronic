import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import type { BoxRenderable } from "@opentui/core"
import { createSignal, Show, type Accessor } from "solid-js"
import { useTuiPaths } from "../../../context/runtime"
import { fit, projectPath } from "./format"
import type { IndicatorState } from "./store"

export function ProjectPath(props: { api: TuiPluginApi; path: string; width: number }) {
  const path = () => fit(props.path, props.width)
  const split = () => path().lastIndexOf("/") + 1
  return (
    <text wrapMode="none">
      <span style={{ fg: props.api.theme.current.textMuted }}>{path().slice(0, split())}</span>
      <span style={{ fg: props.api.theme.current.text }}>{path().slice(split())}</span>
    </text>
  )
}

export function ProjectSidebar(props: { api: TuiPluginApi; state: Accessor<IndicatorState> }) {
  const paths = useTuiPaths()
  const [width, setWidth] = createSignal(37)
  return (
    <Show when={props.state().active || props.state().error}>
      <box
        gap={0}
        width="100%"
        onSizeChange={function (this: BoxRenderable) {
          setWidth(this.width)
        }}
      >
        <text fg={props.api.theme.current.text}>
          <b>Project</b>
        </text>
        <Show when={props.state().active}>
          {(project) => (
            <>
              <text fg={props.api.theme.current.text} wrapMode="none">
                {fit(project().displayName, width())}
              </text>
              <text fg={props.api.theme.current.textMuted} wrapMode="none">
                {fit(projectPath(project(), paths.home), width())}
              </text>
            </>
          )}
        </Show>
        <Show when={props.state().metadataError}>
          <text fg={props.api.theme.current.textMuted}>Project details unavailable</text>
        </Show>
        <Show when={props.state().error}>
          <text fg={props.api.theme.current.textMuted} wrapMode="none">
            {fit(props.state().active ? "Project unavailable · stale" : "Project unavailable", width())}
          </text>
        </Show>
      </box>
    </Show>
  )
}
