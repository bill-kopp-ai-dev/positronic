import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import type { BoxRenderable } from "@opentui/core"
import { useTerminalDimensions } from "@opentui/solid"
import { createEffect, createMemo, createSignal, Show, type Accessor } from "solid-js"
import { useTuiPaths } from "../../../context/runtime"
import { useSync } from "../../../context/sync"
import { useHomeSessionDestination } from "../../../routes/home/session-destination"
import { abbreviateHome } from "../../../runtime"
import { fit } from "./format"
import { ProjectPath } from "./sidebar"
import type { IndicatorState } from "./store"
import { Wordmark } from "./wordmark"

export function ProjectHome(props: { api: TuiPluginApi; state: Accessor<IndicatorState> }) {
  const paths = useTuiPaths()
  const sync = useSync()
  const destination = useHomeSessionDestination()
  const dimensions = useTerminalDimensions()
  const [width, setWidth] = createSignal(Math.max(1, dimensions().width - 4))
  const directory = createMemo(() => {
    const selected = destination?.explicitDestination()
    if (!selected || selected.type === "new") return ""
    const branch =
      selected.directory === (props.api.state.path.directory || paths.cwd) ? props.api.state.vcs?.branch : undefined
    return abbreviateHome(selected.directory, paths.home) + (branch ? `:${branch}` : "")
  })
  const selected = () => destination?.explicitDestination()
  createEffect(() => {
    const value = selected()
    if (value?.type !== "directory") return
    if (value.directory !== (props.api.state.path.directory || paths.cwd)) return
    void sync.load.vcs().catch(() => {})
  })
  const label = () => {
    const value = selected()
    if (!value) return "no explicit Home destination"
    if (value.type === "new") return "new session destination"
    if (!value.projectKey) return "directory destination"
    return fit(value.displayName ?? value.directory.split("/").filter(Boolean).at(-1) ?? "Project", Infinity)
  }
  const path = () => fit(directory(), Infinity)
  const mcp = createMemo(() => props.api.state.mcp())
  const connected = () => mcp().filter((item) => item.status === "connected").length
  const version = () => fit(props.api.app.version, Infinity)
  const empty = () => {
    const value = selected()
    return value?.type !== "directory" || !value.projectKey
  }
  const stale = () => false
  const inline = () =>
    Bun.stringWidth(
      [
        ["● " + label(), path(), empty() ? "/projects-navigator" : "", stale() ? "Project unavailable · stale" : ""]
          .filter(Boolean)
          .join(" "),
        mcp().length ? `⊙ ${connected()} MCP /status` : "",
        `<positronic>_ ${version()}`,
      ]
        .filter(Boolean)
        .join("  "),
    ) <= width()
  const open = () => props.api.keymap.dispatchCommand("positronic.projects-navigator.open")

  return (
    <box
      width="100%"
      paddingTop={1}
      paddingBottom={1}
      paddingLeft={2}
      paddingRight={2}
      flexShrink={0}
      gap={inline() ? 2 : 0}
      flexDirection={inline() ? "row" : "column"}
      onSizeChange={function (this: BoxRenderable) {
        setWidth(Math.max(1, this.width - 4))
      }}
    >
      <box flexDirection={inline() ? "row" : "column"} gap={inline() ? 1 : 0} flexShrink={0}>
        <text wrapMode="none" fg={props.api.theme.current.text}>
          <span style={{ fg: props.api.theme.current.accent ?? props.api.theme.current.primary }}>
            {empty() ? "○ " : "● "}
          </span>
          {fit(label(), width() - 2)}
        </text>
        <Show when={path()}>
          <ProjectPath api={props.api} path={path()} width={width()} />
        </Show>
        <Show when={empty()}>
          <text fg={props.api.theme.current.textMuted} onMouseDown={open}>
            {fit("/projects-navigator", width())}
          </text>
        </Show>
        <Show when={stale()}>
          <text fg={props.api.theme.current.textMuted}>{fit("Project unavailable · stale", width())}</text>
        </Show>
      </box>
      <Show when={mcp().length > 0}>
        <text fg={props.api.theme.current.text}>
          <span
            style={{
              fg: mcp().some((item) => item.status === "failed")
                ? props.api.theme.current.error
                : connected()
                  ? props.api.theme.current.success
                  : props.api.theme.current.textMuted,
            }}
          >
            ⊙{" "}
          </span>
          {connected()} MCP <span style={{ fg: props.api.theme.current.textMuted }}>/status</span>
        </text>
      </Show>
      <Show when={inline()}>
        <box flexGrow={1} />
      </Show>
      <text fg={props.api.theme.current.textMuted} wrapMode="char" flexShrink={0}>
        <Wordmark api={props.api} /> {version()}
      </text>
    </box>
  )
}
