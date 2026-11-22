import type { Accessor } from "solid-js"
import { OPENCODE_BASE_MODE, useBindings } from "../../../keymap"

export type Mode = "browse" | "help"
type Action = "tab1" | "pause" | "refresh" | "help" | "close" | "cancel"
type Binding = { key: string; action: Action; desc: string }

const bindings: Record<Mode, readonly Binding[]> = {
  browse: [
    { key: "1", action: "tab1", desc: "Show the Agent tab" },
    { key: "space", action: "pause", desc: "Pause or resume the automatic sampling" },
    { key: "r", action: "refresh", desc: "Read a new sample now" },
    { key: "?", action: "help", desc: "Agent Stats help" },
    { key: "q,escape", action: "close", desc: "Return to the previous screen" },
  ],
  help: [{ key: "?,q,escape", action: "cancel", desc: "Close help" }],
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
