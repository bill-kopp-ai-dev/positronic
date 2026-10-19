/**
 * Goal Workshop — key bindings.
 *
 * §2.6 / Épico 3 of POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN.md.
 *
 * Bindings are declared as pure data per mode in `lookupBindings(mode)`
 * and the dispatcher (`layout.tsx`) wires them into the keymap engine
 * via `useBindings`. The strings here are the only source of truth for
 * keys that are meaningful inside the workshop route.
 *
 * Stable command names: every command is prefixed with
 * `positronic.goal-workshop.` so it does not collide with the rest of
 * the TUI namespace.
 */

import type { Accessor } from "solid-js"
import { evaluate, type GoalOp } from "./actions"
import { useBindings } from "../../../keymap"
import type { GoalRecord, Mode } from "./types"

export type BindingAction =
  | "help.toggle"
  | "help.close"
  | "route.close"
  | "confirm.submit"
  | "confirm.cancel"
  | "pause"
  | "resume"
  | "clear"
  | "tab.list"
  | "tab.detail"
  | "tab.status"
  | "tab.lifecycle"
  | "tab.meta"
  | "tab.limits"
  | "limits.edit"
  | "limits.nextField"

export type BindingKey = "?" | "q" | "escape" | "return" | "tab" | "p" | "r" | "c" | "e" | "l" | "1" | "2" | "3" | "4"

export type Binding = { key: BindingKey; action: BindingAction; desc: string }

export type GoalBindingContext = {
  readonly hasGoal: boolean
  readonly mode: Mode
}

export const GOAL_BINDING_COMMAND_PREFIX = "positronic.goal-workshop."

const BROWSE: ReadonlyArray<Binding> = [
  { key: "?", action: "help.toggle", desc: "Toggle help" },
  { key: "q", action: "route.close", desc: "Close Goal Workshop" },
  { key: "escape", action: "route.close", desc: "Close Goal Workshop" },
  { key: "return", action: "tab.detail", desc: "Toggle detail pane" },
  { key: "tab", action: "tab.list", desc: "Switch summary and detail" },
  { key: "p", action: "pause", desc: "Pause the goal" },
  { key: "r", action: "resume", desc: "Resume the goal" },
  { key: "c", action: "clear", desc: "Clear the goal" },
  { key: "1", action: "tab.status", desc: "Status detail" },
  { key: "2", action: "tab.lifecycle", desc: "Lifecycle detail" },
  { key: "3", action: "tab.meta", desc: "Meta detail" },
  { key: "4", action: "tab.limits", desc: "Limits detail" },
  { key: "l", action: "tab.limits", desc: "Limits detail" },
  { key: "e", action: "limits.edit", desc: "Edit turn and token limits" },
]

const HELP: ReadonlyArray<Binding> = [
  { key: "?", action: "help.close", desc: "Close help" },
  { key: "q", action: "help.close", desc: "Close help" },
  { key: "escape", action: "help.close", desc: "Close help" },
]

const CONFIRM: ReadonlyArray<Binding> = [
  { key: "return", action: "confirm.submit", desc: "Confirm" },
  { key: "escape", action: "confirm.cancel", desc: "Cancel" },
]

const EDIT_LIMITS: ReadonlyArray<Binding> = [
  ...CONFIRM,
  { key: "tab", action: "limits.nextField", desc: "Next limit field" },
]

export function lookupBindings(mode: Mode, goal?: GoalRecord): ReadonlyArray<Binding> {
  switch (mode) {
    case "browse":
      return BROWSE.filter((binding) => {
        if (binding.action === "limits.edit") return Boolean(goal && goal.status !== "complete")
        if (binding.action !== "pause" && binding.action !== "resume" && binding.action !== "clear") return true
        return goal ? evaluate(goal, binding.action).kind === "confirm" : false
      })
    case "help":
      return HELP
    case "confirm-pause":
    case "confirm-resume":
    case "confirm-clear":
      return CONFIRM
    case "edit-limits":
      return EDIT_LIMITS
  }
}

export function commandName(action: BindingAction): string {
  return `${GOAL_BINDING_COMMAND_PREFIX}${action}`
}

export type GoalBindingActions = {
  [K in BindingAction]: () => void
}

/**
 * Wire the binding table to the keymap engine. The dispatcher must
 * pass stable closures (the layout component does this).
 */
export function useGoalBindings(mode: Accessor<Mode>, goal: Accessor<GoalRecord | undefined>, actions: GoalBindingActions): void {
  useBindings(() => {
    const bindings = lookupBindings(mode(), goal())
    return {
      commands: bindings.map((binding) => ({
        name: commandName(binding.action),
        title: binding.desc,
        category: "Positronic Goal Workshop",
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

/**
 * Pure helper used by the unit tests: assert that no key appears twice
 * within a single mode (which would cause silent shadowing).
 */
export function assertNoDuplicateKeys(bindings: ReadonlyArray<Binding>): void {
  const seen = new Set<BindingKey>()
  for (const b of bindings) {
    if (seen.has(b.key)) {
      throw new Error(`duplicate key "${b.key}" in goal workshop bindings`)
    }
    seen.add(b.key)
  }
}

export const __test = { BROWSE, HELP, CONFIRM, EDIT_LIMITS }
