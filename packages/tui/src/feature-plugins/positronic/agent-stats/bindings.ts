import type { Accessor } from "solid-js"
import { OPENCODE_BASE_MODE, useBindings } from "../../../keymap"

export type Mode = "browse" | "help"
type Action = "tab1" | "tab2" | "tab3" | "up" | "down" | "nextPage" | "previousPage" | "pause" | "refresh" | "measure" | "detail" | "help" | "close" | "dismiss" | "cancel" | "leaveHelp" | "dismissHelp"
type Binding = { key: string; action: Action; desc: string }

const bindings: Record<Mode, readonly Binding[]> = {
  browse: [
    { key: "1", action: "tab1", desc: "Show the Agent tab" },
    { key: "2", action: "tab2", desc: "Show the MCP tab" },
    { key: "3", action: "tab3", desc: "Show the Projects tab" },
    { key: "up", action: "up", desc: "Select the previous row" },
    { key: "down", action: "down", desc: "Select the next row" },
    { key: "n", action: "nextPage", desc: "Show the next page" },
    { key: "p", action: "previousPage", desc: "Show the previous page" },
    { key: "space", action: "pause", desc: "Pause or resume the automatic sampling" },
    { key: "r", action: "refresh", desc: "Refresh the active view" },
    { key: "enter", action: "measure", desc: "Measure the selected project" },
    { key: "d", action: "detail", desc: "Show project details" },
    { key: "?", action: "help", desc: "Agent Stats help" },
    { key: "q", action: "close", desc: "Return to the previous screen" },
    { key: "escape", action: "dismiss", desc: "Return to the previous screen" },
  ],
  help: [
    { key: "?", action: "cancel", desc: "Close help" },
    { key: "q", action: "leaveHelp", desc: "Close help" },
    { key: "escape", action: "dismissHelp", desc: "Close help" },
  ],
}

export const agentStatsBindings = (mode: Mode) => bindings[mode]

export function useAgentStatsBindings(mode: Accessor<Mode>, actions: Record<Action, () => void>) {
  useBindings(() => ({
    mode: OPENCODE_BASE_MODE,
    commands: agentStatsBindings(mode()).map((binding) => ({
      name: `positronic.agent.stats.${binding.action}`,
      title: binding.desc,
      category: "Agent Stats",
      run: actions[binding.action],
    })),
    bindings: agentStatsBindings(mode()).map((binding) => ({
      key: binding.key,
      cmd: `positronic.agent.stats.${binding.action}`,
      desc: binding.desc,
    })),
  }))
}
