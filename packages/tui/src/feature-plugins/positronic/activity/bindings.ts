/**
 * Activity panel — key bindings.
 *
 * The keys are plain data so the navigation can be exercised without a
 * terminal. Every command carries the `positronic.activity-panel.` prefix
 * to stay clear of the rest of the TUI namespace.
 */

import type { Accessor } from "solid-js"
import { useBindings } from "../../../keymap"
import type { ActivitySourceID, Mode } from "./types"

export type BindingAction =
  | "help.toggle"
  | "help.close"
  | "route.close"
  | "source.work"
  | "source.goal"
  | "previous"
  | "next"
  | "focus.toggle"
  | "open"
  | "action.cancel"
  | "workshop.schedule"
  | "workshop.goal"
  | "refresh"

export type Binding = { key: string; action: BindingAction; desc: string }

export const ACTIVITY_BINDING_COMMAND_PREFIX = "positronic.activity-panel."

const BROWSE: ReadonlyArray<Binding> = [
  { key: "?", action: "help.toggle", desc: "Toggle help" },
  { key: "q,escape", action: "route.close", desc: "Close the activity panel" },
  { key: "1", action: "source.work", desc: "Work source" },
  { key: "2", action: "source.goal", desc: "Goal source" },
  { key: "up,k", action: "previous", desc: "Previous entry" },
  { key: "down,j", action: "next", desc: "Next entry" },
  { key: "tab", action: "focus.toggle", desc: "Switch list and detail" },
  { key: "return", action: "open", desc: "Open the selected destination" },
  { key: "x", action: "action.cancel", desc: "Cancel the selected work" },
  { key: "w", action: "workshop.schedule", desc: "Open the Schedule Workshop" },
  { key: "g", action: "workshop.goal", desc: "Open the Goal Workshop" },
  { key: "r,f5", action: "refresh", desc: "Refresh the sources" },
]

const HELP: ReadonlyArray<Binding> = [
  { key: "?", action: "help.close", desc: "Close help" },
  { key: "q,escape", action: "help.close", desc: "Close help" },
]

export function lookupBindings(mode: Mode): ReadonlyArray<Binding> {
  return mode === "help" ? HELP : BROWSE
}

export function commandName(action: BindingAction): string {
  return `${ACTIVITY_BINDING_COMMAND_PREFIX}${action}`
}

export type ActivityBindingActions = {
  [K in BindingAction]: () => void
}

export function useActivityBindings(mode: Accessor<Mode>, actions: ActivityBindingActions): void {
  useBindings(() => {
    const bindings = lookupBindings(mode())
    return {
      commands: bindings.map((binding) => ({
        name: commandName(binding.action),
        title: binding.desc,
        category: "Positronic Activity Panel",
        run: actions[binding.action],
      })),
      bindings: bindings.map((binding) => ({
        key: binding.key,
        cmd: commandName(binding.action),
        desc: binding.desc,
      })),
    }
  })
}

/** Sources in the order the panel shows them. */
export const SOURCES: ReadonlyArray<{ id: ActivitySourceID; label: string }> = [
  { id: "work", label: "WORK" },
  { id: "goal", label: "GOAL" },
]
