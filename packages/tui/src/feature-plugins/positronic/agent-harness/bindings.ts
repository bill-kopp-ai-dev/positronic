import type { Accessor } from "solid-js"
import { OPENCODE_BASE_MODE, useBindings } from "../../../keymap"

export type Mode = "browse" | "busy" | "help" | "create" | "reconcile" | "discard"
type Action = "tab1" | "tab2" | "tab3" | "edit" | "refresh" | "help" | "close" | "confirm" | "cancel"
type Binding = { key: string; action: Action; desc: string }
const confirm: readonly Binding[] = [
  { key: "y", action: "confirm", desc: "Confirm" },
  { key: "n,escape", action: "cancel", desc: "Cancel" },
]
const bindings: Record<Mode, readonly Binding[]> = {
  browse: [
    { key: "1", action: "tab1", desc: "Show AGENTS.md" },
    { key: "2", action: "tab2", desc: "Show SOUL.md" },
    { key: "3", action: "tab3", desc: "Show USER.md" },
    { key: "e", action: "edit", desc: "Edit or recover draft" },
    { key: "shift+r", action: "refresh", desc: "Refresh current document" },
    { key: "?", action: "help", desc: "Harness help" },
    { key: "q,escape", action: "close", desc: "Close Agent Harness" },
  ],
  busy: [],
  help: [{ key: "?,q,escape", action: "cancel", desc: "Close help" }],
  create: confirm,
  reconcile: confirm,
  discard: confirm,
}
export const harnessBindings = (mode: Mode) => bindings[mode]
export function useHarnessBindings(mode: Accessor<Mode>, actions: Record<Action, () => void>) {
  useBindings(() => ({
    mode: OPENCODE_BASE_MODE,
    commands: harnessBindings(mode()).map((b) => ({
      name: `positronic.agent.harness.${b.action}`,
      title: b.desc,
      category: "Agent Harness",
      run: actions[b.action],
    })),
    bindings: harnessBindings(mode()).map((b) => ({
      key: b.key,
      cmd: `positronic.agent.harness.${b.action}`,
      desc: b.desc,
    })),
  }))
}
