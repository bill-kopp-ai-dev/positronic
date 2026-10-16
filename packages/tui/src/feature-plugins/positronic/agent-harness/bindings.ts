import type { Accessor } from "solid-js"
import { OPENCODE_BASE_MODE, useBindings } from "../../../keymap"

export type Mode = "browse" | "busy" | "help" | "search" | "create" | "reconcile" | "discard"
type Action =
  | "tab1"
  | "tab2"
  | "tab3"
  | "edit"
  | "refresh"
  | "help"
  | "close"
  | "confirm"
  | "cancel"
  | "source"
  | "search"
  | "nextMatch"
  | "previousMatch"
  | "nextSection"
  | "previousSection"
  | "clearSearch"
type Binding = { key: string; action: Action; desc: string }
const confirm: readonly Binding[] = [
  { key: "y", action: "confirm", desc: "Confirm" },
  { key: "n,escape", action: "cancel", desc: "Cancel" },
]
const bindings: Record<Mode, readonly Binding[]> = {
  browse: [
    { key: "1", action: "tab1", desc: "Show Rules (AGENTS.md)" },
    { key: "2", action: "tab2", desc: "Show Identity (SOUL.md)" },
    { key: "3", action: "tab3", desc: "Show Operator (USER.md)" },
    { key: "e", action: "edit", desc: "Edit or recover draft" },
    { key: "shift+r", action: "refresh", desc: "Refresh document" },
    { key: "v", action: "source", desc: "Toggle Reading/Source" },
    { key: "/", action: "search", desc: "Search document" },
    { key: "n", action: "nextMatch", desc: "Next matching block" },
    { key: "shift+n", action: "previousMatch", desc: "Previous matching block" },
    { key: "]", action: "nextSection", desc: "Next section" },
    { key: "[", action: "previousSection", desc: "Previous section" },
    { key: "?", action: "help", desc: "Agent Harness help" },
    { key: "q,escape", action: "close", desc: "Return to previous screen" },
  ],
  busy: [],
  search: [
    { key: "return,escape", action: "cancel", desc: "Finish search" },
    { key: "ctrl+u", action: "clearSearch", desc: "Clear search" },
  ],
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
