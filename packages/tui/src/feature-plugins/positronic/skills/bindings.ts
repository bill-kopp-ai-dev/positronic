import type { Accessor } from "solid-js"
import { useBindings } from "../../../keymap"
import type { Mode } from "./types"

export type SkillsBindingAction =
  | "movePrevious"
  | "moveNext"
  | "open"
  | "filter"
  | "refresh"
  | "help"
  | "exitFilter"
  | "exitEdit"
  | "closeRoute"
  | "tabStaging"
  | "tabGlobal"
  | "tabLocal"
  | "edit"
  | "delete"
  | "approve"
  | "reject"
  | "confirmGlobal"
  | "cancelGlobal"
  | "confirmReject"
  | "cancelReject"
  | "phraseInput"

export type SkillsBindingActions = Record<SkillsBindingAction, () => void>

type SkillBinding = {
  key: string
  action: SkillsBindingAction
  desc: string
}

const BINDINGS: Record<Mode, readonly SkillBinding[]> = {
  browse: [
    { key: "up", action: "movePrevious", desc: "Move selection up" },
    { key: "down", action: "moveNext", desc: "Move selection down" },
    { key: "return", action: "open", desc: "Open skill detail" },
    { key: "tab", action: "tabLocal", desc: "Switch to Local Skills" },
    { key: "shift+tab", action: "tabStaging", desc: "Switch to Staging" },
    { key: "/", action: "filter", desc: "Filter skills" },
    { key: "r", action: "refresh", desc: "Refresh skills" },
    { key: "?", action: "help", desc: "Show keybindings" },
    { key: "q", action: "closeRoute", desc: "Close Skill Workshop" },
  ],
  filter: [
    { key: "escape", action: "exitFilter", desc: "Exit filter" },
    { key: "return", action: "open", desc: "Open highlighted match" },
  ],
  tabs: [
    { key: "1", action: "tabStaging", desc: "Staging tab" },
    { key: "2", action: "tabGlobal", desc: "Global Skills tab" },
    { key: "3", action: "tabLocal", desc: "Local Skills tab" },
    { key: "e", action: "edit", desc: "Edit selected skill (Local: direct, Global: stage update)" },
    { key: "d", action: "delete", desc: "Delete selected skill" },
    { key: "r", action: "refresh", desc: "Refresh skills" },
    { key: "q", action: "closeRoute", desc: "Close Skill Workshop" },
  ],
  "tab-staging": [
    { key: "up", action: "movePrevious", desc: "Previous proposal" },
    { key: "down", action: "moveNext", desc: "Next proposal" },
    { key: "return", action: "approve", desc: "Approve selected proposal" },
    { key: "x", action: "reject", desc: "Reject selected proposal" },
    { key: "1", action: "tabStaging", desc: "Staging tab" },
    { key: "2", action: "tabGlobal", desc: "Global Skills tab" },
    { key: "3", action: "tabLocal", desc: "Local Skills tab" },
    { key: "r", action: "refresh", desc: "Refresh proposals" },
    { key: "q", action: "closeRoute", desc: "Close Skill Workshop" },
  ],
  "tab-global": [
    { key: "up", action: "movePrevious", desc: "Previous global skill" },
    { key: "down", action: "moveNext", desc: "Next global skill" },
    { key: "return", action: "open", desc: "Show SKILL.md" },
    { key: "e", action: "edit", desc: "Stage update proposal (requires --i-understand-this-is-global)" },
    { key: "d", action: "delete", desc: "Stage delete proposal (requires --i-understand-this-is-global)" },
    { key: "1", action: "tabStaging", desc: "Staging tab" },
    { key: "2", action: "tabGlobal", desc: "Global Skills tab" },
    { key: "3", action: "tabLocal", desc: "Local Skills tab" },
    { key: "r", action: "refresh", desc: "Refresh skills" },
    { key: "q", action: "closeRoute", desc: "Close Skill Workshop" },
  ],
  "tab-local": [
    { key: "up", action: "movePrevious", desc: "Previous local skill" },
    { key: "down", action: "moveNext", desc: "Next local skill" },
    { key: "return", action: "open", desc: "Show SKILL.md" },
    { key: "e", action: "edit", desc: "Edit in place" },
    { key: "d", action: "delete", desc: "Delete in place" },
    { key: "1", action: "tabStaging", desc: "Staging tab" },
    { key: "2", action: "tabGlobal", desc: "Global Skills tab" },
    { key: "3", action: "tabLocal", desc: "Local Skills tab" },
    { key: "r", action: "refresh", desc: "Refresh skills" },
    { key: "q", action: "closeRoute", desc: "Close Skill Workshop" },
  ],
  "confirm-global": [
    { key: "return", action: "phraseInput", desc: "Confirm phrase" },
    { key: "escape", action: "cancelGlobal", desc: "Cancel global mutation" },
  ],
  "confirm-reject": [
    { key: "return", action: "confirmReject", desc: "Confirm rejection" },
    { key: "escape", action: "cancelReject", desc: "Cancel rejection" },
  ],
  edit: [
    { key: "escape", action: "exitEdit", desc: "Back to tabs" },
    { key: "return", action: "exitEdit", desc: "Dismiss result" },
  ],
  loading: [],
  error: [],
}

export function skillsBindings(mode: Mode) {
  return BINDINGS[mode]
}

export function skillBindingCommand(action: SkillsBindingAction) {
  return `positronic.skills.view.${action}`
}

export function useSkillsBindings(mode: Accessor<Mode>, actions: SkillsBindingActions) {
  useBindings(() => {
    const bindings = skillsBindings(mode())
    return {
      commands: bindings.map((binding) => ({
        name: skillBindingCommand(binding.action),
        title: binding.desc,
        category: "Positronic Skills",
        run: actions[binding.action],
      })),
      bindings: bindings.map((binding) => ({
        key: binding.key,
        cmd: skillBindingCommand(binding.action),
        desc: binding.desc,
      })),
    }
  })
}
