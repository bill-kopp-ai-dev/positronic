/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createSignal, onCleanup, onMount } from "solid-js"
import { navigateToReturnRoute } from "../projects/frame"
import { useAgentStatsBindings, type Mode } from "./bindings"
import { createAgentStatsController } from "./controller"
import { AgentStatsScreen } from "./screen"
import { createMcpStatsController } from "./mcp-controller"
import { createProjectStatsController } from "./projects-controller"

export function AgentStatsLayout(props: { api: TuiPluginApi }) {
  const [mode, setMode] = createSignal<Mode>("browse")
  const [tab, setTab] = createSignal<1 | 2 | 3>(1)
  const state = createAgentStatsController(props.api)
  const mcp = createMcpStatsController(props.api)
  const projects = createProjectStatsController(props.api)
  onMount(() => state.start())
  onCleanup(() => { state.stop(); mcp.stop(); projects.stop() })
  function selectTab(next: 1 | 2 | 3) {
    setTab(next)
    if (next === 2) {
      state.pause()
      projects.stop()
      mcp.start()
      return
    }
    mcp.stop()
    if (next === 3) {
      state.pause()
      projects.start()
      return
    }
    projects.stop()
    state.resume()
  }
  useAgentStatsBindings(mode, {
    tab1: () => {
      if (mode() !== "browse") return
      selectTab(1)
    },
    tab2: () => { if (mode() === "browse") selectTab(2) },
    tab3: () => { if (mode() === "browse") selectTab(3) },
    up: () => { if (mode() === "browse" && tab() === 2) mcp.move(-1); if (mode() === "browse" && tab() === 3) projects.move(-1) },
    down: () => { if (mode() === "browse" && tab() === 2) mcp.move(1); if (mode() === "browse" && tab() === 3) projects.move(1) },
    nextPage: () => { if (mode() === "browse" && tab() === 2) mcp.nextPage(); if (mode() === "browse" && tab() === 3) projects.nextPage() },
    previousPage: () => { if (mode() === "browse" && tab() === 2) mcp.previousPage(); if (mode() === "browse" && tab() === 3) projects.previousPage() },
    pause: () => {
      if (mode() !== "browse") return
      if (state.paused()) state.resume()
      else state.pause()
    },
    refresh: () => {
      if (mode() !== "browse") return
      if (tab() === 1) state.refresh()
      else if (tab() === 2) mcp.refreshNow()
      else projects.refresh()
    },
    measure: () => { if (mode() === "browse" && tab() === 3) void projects.measure() },
    detail: () => { if (mode() === "browse" && tab() === 3) projects.toggleDetail() },
    help: () => {
      if (mode() === "browse") setMode("help")
    },
    close: () => {
      if (mode() === "help") {
        setMode("browse")
        return
      }
        mcp.stop()
        projects.stop()
        state.stop()
        navigateToReturnRoute(props.api)
    },
    cancel: () => setMode("browse"),
  })
  return <AgentStatsScreen api={props.api} state={state} mcp={mcp} projects={projects} tab={tab()} selectTab={selectTab} help={() => setMode("help")} helpOpen={mode() === "help"} />
}
