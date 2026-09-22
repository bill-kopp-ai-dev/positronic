import type { Accessor } from "solid-js"
import { useBindings } from "../../../keymap"
import type { Mode } from "./types"

export type ProjectsBindingAction =
  | "movePrevious"
  | "moveNext"
  | "open"
  | "filter"
  | "close"
  | "create"
  | "refresh"
  | "closeRoute"
  | "help"
  | "clearFilter"
  | "exitFilter"
  | "expand"
  | "collapse"
  | "edit"
  | "toggleHidden"
  | "toggleIgnored"
  | "confirmClose"
  | "cancelClose"
  | "confirmEdit"
  | "cancelEdit"
  | "cancelEditor"
  | "tab1"
  | "tab2"
  | "tab3"

export type ProjectsBindingActions = Record<ProjectsBindingAction, () => void>

type ProjectBinding = {
  key: string
  action: ProjectsBindingAction
  desc: string
}

const BINDINGS: Record<Mode, readonly ProjectBinding[]> = {
  browse: [
    { key: "up", action: "movePrevious", desc: "Move selection up" },
    { key: "down", action: "moveNext", desc: "Move selection down" },
    { key: "return", action: "open", desc: "Open project" },
    { key: "l", action: "expand", desc: "Show project tabs" },
    { key: "/", action: "filter", desc: "Filter projects" },
    { key: "c", action: "close", desc: "Close project" },
    { key: "n", action: "create", desc: "Create project" },
    { key: "r", action: "refresh", desc: "Refresh projects" },
    { key: "q", action: "closeRoute", desc: "Close Projects Navigator" },
    { key: "?", action: "help", desc: "Show project keybindings" },
  ],
  filter: [
    { key: "escape", action: "clearFilter", desc: "Clear filter" },
    { key: "return", action: "open", desc: "Open project" },
    { key: "q", action: "exitFilter", desc: "Exit filter" },
  ],
  tree: [
    { key: "up", action: "movePrevious", desc: "Move selection up" },
    { key: "down", action: "moveNext", desc: "Move selection down" },
    { key: "return", action: "open", desc: "Open tree item" },
    { key: "l", action: "expand", desc: "Expand directory" },
    { key: "h", action: "collapse", desc: "Collapse directory" },
    { key: "e", action: "edit", desc: "Edit file" },
    { key: "shift+r", action: "refresh", desc: "Refresh tree" },
    { key: "shift+h", action: "toggleHidden", desc: "Toggle hidden files" },
    { key: "shift+i", action: "toggleIgnored", desc: "Toggle ignored files" },
    { key: "f", action: "filter", desc: "Filter tree" },
    { key: "escape", action: "exitFilter", desc: "Back to projects" },
  ],
  tabs: [
    { key: "1", action: "tab1", desc: "Show PROJECT.md" },
    { key: "2", action: "tab2", desc: "Show policy.json" },
    { key: "3", action: "tab3", desc: "Show journal" },
    { key: "e", action: "edit", desc: "Edit current tab" },
    { key: "h,escape", action: "collapse", desc: "Back to detail" },
    { key: "q", action: "closeRoute", desc: "Close Projects Navigator" },
  ],
  "confirm-close": [
    { key: "y", action: "confirmClose", desc: "Confirm close" },
    { key: "n,escape,return", action: "cancelClose", desc: "Cancel close" },
  ],
  "confirm-edit": [
    { key: "y", action: "confirmEdit", desc: "Confirm edit" },
    { key: "n,escape,return", action: "cancelEdit", desc: "Cancel edit" },
  ],
  // `ESC` is the canonical "leave the editor" key: Vim captures `Ctrl+C`
  // as SIGINT before our keymap can register, leaving the operator stuck
  // inside the editor with no way back to the TUI. `Ctrl+C` is kept as a
  // best-effort fallback for editors that respect it (e.g. nano).
  "edit-structured": [
    { key: "ctrl+c", action: "cancelEditor", desc: "Cancel editor" },
    { key: "escape", action: "cancelEditor", desc: "Cancel editor" },
  ],
  "edit-arbitrary": [
    { key: "ctrl+c", action: "cancelEditor", desc: "Cancel editor" },
    { key: "escape", action: "cancelEditor", desc: "Cancel editor" },
  ],
  journal: [],
  loading: [],
  error: [],
}

export function projectsBindings(mode: Mode) {
  return BINDINGS[mode]
}

export function projectBindingCommand(action: ProjectsBindingAction) {
  return `positronic.projects.view.${action}`
}

export function useProjectsBindings(mode: Accessor<Mode>, actions: ProjectsBindingActions) {
  useBindings(() => {
    const bindings = projectsBindings(mode())
    return {
      commands: bindings.map((binding) => ({
        name: projectBindingCommand(binding.action),
        title: binding.desc,
        category: "Positronic Projects",
        run: actions[binding.action],
      })),
      bindings: bindings.map((binding) => ({
        key: binding.key,
        cmd: projectBindingCommand(binding.action),
        desc: binding.desc,
      })),
    }
  })
}
