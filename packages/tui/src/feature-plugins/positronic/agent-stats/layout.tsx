/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { useTerminalDimensions } from "@opentui/solid"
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
  const dimensions = useTerminalDimensions()
  const compact = () => dimensions().width < 90
  onMount(() => state.start())
  onCleanup(() => { state.stop(); mcp.stop(); projects.stop() })
  function selectTab(next: 1 | 2 | 3) {
    setTab(next)
    if (next === 1) state.release()
    else state.hold()
    if (next === 2) {
      projects.stop()
      mcp.start()
      return
    }
    mcp.stop()
    if (next === 3) {
      projects.start()
      return
    }
    projects.stop()
  }
  function leave() {
    if (mode() === "help") {
      setMode("browse")
      return
    }
    mcp.stop()
    projects.stop()
    state.stop()
    navigateToReturnRoute(props.api)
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
      if (tab() === 2) {
        if (mcp.paused()) mcp.resume()
        else mcp.pause()
        return
      }
      if (tab() === 3) return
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
    detail: () => {
      if (mode() !== "browse" || !compact()) return
      if (tab() === 2) mcp.toggleDetail()
      if (tab() === 3) projects.toggleDetail()
    },
    help: () => {
      if (mode() === "browse") setMode("help")
    },
    close: () => leave(),
    dismiss: () => {
      if (mode() === "help") {
        setMode("browse")
        return
      }
      if (compact() && tab() === 2 && mcp.detailOpen()) {
        mcp.closeDetail()
        return
      }
      if (compact() && tab() === 3 && projects.detailOpen()) {
        projects.closeDetail()
        return
      }
      leave()
    },
    cancel: () => setMode("browse"),
    leaveHelp: () => setMode("browse"),
    dismissHelp: () => setMode("browse"),
  })
  return <AgentStatsScreen api={props.api} state={state} mcp={mcp} projects={projects} tab={tab()} selectTab={selectTab} help={() => setMode("help")} helpOpen={mode() === "help"} />
}
