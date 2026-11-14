import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import type { BoxRenderable } from "@opentui/core"
import { createMemo, createSignal, Show, type Accessor } from "solid-js"
import { useTuiPaths } from "../../../context/runtime"
import { abbreviateHome } from "../../../runtime"
import { fit, projectPath, shortVersion } from "./format"
import { ProjectPath } from "./sidebar"
import type { IndicatorState } from "./store"
import { Wordmark } from "./wordmark"

export function ProjectChatFooter(props: { api: TuiPluginApi; state: Accessor<IndicatorState>; sessionID: string }) {
  const paths = useTuiPaths()
  const [width, setWidth] = createSignal(38)
  const theme = () => props.api.theme.current
  const has = createMemo(() =>
    props.api.state.provider.some(
      (item) => item.id !== "opencode" || Object.values(item.models).some((model) => model.cost?.input !== 0),
    ),
  )
  const show = () => !has() && !props.api.kv.get("dismissed_getting_started", false)
  const path = createMemo(() => {
    const project = props.state().active
    if (project) return projectPath(project, paths.home)
    const session = props.api.state.session.get(props.sessionID)
    const dir = props.state().directory || session?.directory || props.api.state.path.directory || paths.cwd
    const branch = session?.directory === props.api.state.path.directory ? props.api.state.vcs?.branch : undefined
    return abbreviateHome(dir, paths.home) + (branch ? `:${branch}` : "")
  })

  return (
    <box
      gap={1}
      width="100%"
      onSizeChange={function (this: BoxRenderable) {
        setWidth(this.width)
      }}
    >
      <Show when={show()}>
        <box
          backgroundColor={theme().backgroundElement}
          paddingTop={1}
          paddingBottom={1}
          paddingLeft={2}
          paddingRight={2}
          flexDirection="row"
          gap={1}
        >
          <text flexShrink={0} fg={theme().text}>
            ⬖
          </text>
          <box flexGrow={1} gap={1}>
            <box flexDirection="row" justifyContent="space-between">
              <text fg={theme().text}>
                <b>Getting started</b>
              </text>
              <text fg={theme().textMuted} onMouseDown={() => props.api.kv.set("dismissed_getting_started", true)}>
                ✕
              </text>
            </box>
            <text fg={theme().textMuted}>{"<positronic> includes free models so you can start immediately."}</text>
            <text fg={theme().textMuted}>
              Connect from 75+ providers to use other models, including Claude, GPT, Gemini etc
            </text>
            <box flexDirection="row" gap={1} justifyContent="space-between">
              <text fg={theme().text}>Connect provider</text>
              <text fg={theme().textMuted}>/connect</text>
            </box>
          </box>
        </box>
      </Show>
      <box>
        <Show when={props.state().active}>
          {(project) => (
            <text fg={theme().text} wrapMode="none">
              <span style={{ fg: theme().accent ?? theme().primary }}>● </span>
              {fit(project().displayName, width() - 2)}
            </text>
          )}
        </Show>
        <ProjectPath api={props.api} path={path()} width={width()} />
        <Show when={props.state().metadataError}>
          <text fg={props.api.theme.current.textMuted}>Project details unavailable</text>
        </Show>
        <Show when={props.state().error}>
          <text fg={theme().textMuted}>
            {fit(props.state().active ? "Project unavailable · stale" : "Project unavailable", width())}
          </text>
        </Show>
      </box>
      <text fg={theme().textMuted} wrapMode="none">
        <span style={{ fg: theme().success }}>•</span> <Wordmark api={props.api} />{" "}
        {fit(shortVersion(props.api.app.version), width() - 16)}
      </text>
    </box>
  )
}
