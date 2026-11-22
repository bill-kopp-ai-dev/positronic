/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createSignal, onCleanup, onMount } from "solid-js"
import { navigateToReturnRoute } from "../projects/frame"
import { useAgentStatsBindings, type Mode } from "./bindings"
import { createAgentStatsController } from "./controller"
import { AgentStatsScreen } from "./screen"

export function AgentStatsLayout(props: { api: TuiPluginApi }) {
  const [mode, setMode] = createSignal<Mode>("browse")
  const state = createAgentStatsController(props.api)
  onMount(() => state.start())
  onCleanup(() => state.stop())
  useAgentStatsBindings(mode, {
    tab1: () => {
      if (mode() !== "browse") return
      setMode("browse")
    },
    pause: () => {
      if (mode() !== "browse") return
      if (state.paused()) state.resume()
      else state.pause()
    },
    refresh: () => {
      if (mode() !== "browse") return
      state.refresh()
    },
    help: () => {
      if (mode() === "browse") setMode("help")
    },
    close: () => {
      if (mode() === "help") {
        setMode("browse")
        return
      }
      navigateToReturnRoute(props.api)
    },
    cancel: () => setMode("browse"),
  })
  return <AgentStatsScreen api={props.api} state={state} help={() => setMode("help")} helpOpen={mode() === "help"} />
}
