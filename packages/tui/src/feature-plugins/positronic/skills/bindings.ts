import type { Accessor } from "solid-js"
import { useBindings } from "../../../keymap"
import { SKILL_TABS, type SkillTab } from "./tabs"
import type { Mode, Pane } from "./types"

/**
 * Action names are the boundary between the dispatcher and the renderer:
 * the dispatcher (the closures in `layout.tsx`) implements the action
 * with full closure over the layout state, and the binding table only
 * knows the name + the human-readable description.
 */
export type SkillsBindingAction =
  | "movePrevious"
  | "moveNext"
  | "open"
  | "filter"
  | "refresh"
  | "help"
  | "exitFilter"
  | "exitHelp"
  | "exitEdit"
  | "conflictReload"
  | "conflictKeepDraft"
  | "closeRoute"
  | "focusList"
  | "focusDetail"
  | "tabStaging"
  | "tabGlobal"
  | "tabLocal"
  | "edit"
  | "delete"
  | "approve"
  | "reject"
  | "confirmTypedPhrase"
  | "cancelTypedPhrase"
  | "confirmReject"
  | "cancelReject"
  | "detailSkillMd"
  | "detailFrontmatter"
  | "detailMeta"

export type SkillsBindingActions = Record<SkillsBindingAction, () => void>

type SkillBinding = {
  key: string
  action: SkillsBindingAction
  desc: string
}

type SkillBindingContext = {
  activeTab: SkillTab
  pane: Pane
  selectedScope: "global" | "local" | "staging" | undefined
}

/**
 * Build the binding table for a given (mode, tab, pane, selected scope)
 * snapshot. The dispatcher calls this every time any of the four inputs
 * change so `1`/`2`/`3` resolves correctly: tabs in list-focus, sub-tabs
 * in detail-focus.
 *
 * The returned list is deduplicated: a keybinding may match more than
 * one rule (e.g. `q` close-route is always registered last).
 */
export function skillsBindings(
  mode: Mode,
  context: SkillBindingContext,
): readonly SkillBinding[] {
  if (mode === "filter") {
    return [
      { key: "escape", action: "exitFilter", desc: "Exit filter" },
      { key: "return", action: "open", desc: "Open highlighted match" },
    ]
  }
  if (mode === "help") {
    return [
      { key: "escape", action: "exitHelp", desc: "Close help" },
      { key: "?", action: "exitHelp", desc: "Close help" },
      { key: "q", action: "exitHelp", desc: "Close help" },
    ]
  }
  if (mode === "confirm-typed-phrase") {
    return [
      { key: "return", action: "confirmTypedPhrase", desc: "Confirm phrase" },
      { key: "escape", action: "cancelTypedPhrase", desc: "Cancel" },
    ]
  }
  if (mode === "confirm-reject") {
    return [
      { key: "return", action: "confirmReject", desc: "Confirm rejection" },
      { key: "escape", action: "cancelReject", desc: "Cancel rejection" },
    ]
  }
  if (mode === "edit") {
    return [
      { key: "escape", action: "exitEdit", desc: "Back to tabs" },
      { key: "return", action: "exitEdit", desc: "Dismiss result" },
      { key: "y", action: "conflictReload", desc: "Reload current version" },
      { key: "n", action: "conflictKeepDraft", desc: "Keep draft" },
    ]
  }
  // mode === "browse"
  const bindings: SkillBinding[] = []
  // Always-available navigation
  bindings.push(
    { key: "up", action: "movePrevious", desc: "Previous" },
    { key: "down", action: "moveNext", desc: "Next" },
    { key: "tab", action: "focusDetail", desc: "Focus detail" },
    { key: "shift+tab", action: "focusList", desc: "Focus list" },
  )
  // Primary tab switching: only valid in list-focus
  if (context.pane === "list") {
    bindings.push(
      { key: "1", action: "tabStaging", desc: "Staging tab" },
      { key: "2", action: "tabGlobal", desc: "Global Skills tab" },
      { key: "3", action: "tabLocal", desc: "Local Skills tab" },
    )
  } else if (context.pane === "detail") {
    // Detail sub-tabs: only when an installed skill is open
    if (context.selectedScope === "global" || context.selectedScope === "local") {
      bindings.push(
        { key: "1", action: "detailSkillMd", desc: "SKILL.md" },
        { key: "2", action: "detailFrontmatter", desc: "FRONTMATTER" },
        { key: "3", action: "detailMeta", desc: "META" },
      )
    }
    if (context.selectedScope === "staging") {
      bindings.push(
        { key: "1", action: "tabStaging", desc: "Staging tab" },
        { key: "2", action: "tabGlobal", desc: "Global Skills tab" },
        { key: "3", action: "tabLocal", desc: "Local Skills tab" },
      )
    }
  }
  // Open/act
  if (context.activeTab === "staging") {
    bindings.push(
      { key: "return", action: "open", desc: "Inspect selected proposal" },
      { key: "a", action: "approve", desc: "Approve selected proposal" },
      { key: "x", action: "reject", desc: "Reject selected proposal" },
    )
  } else {
    bindings.push(
      { key: "return", action: "open", desc: "Open skill detail" },
      { key: "e", action: "edit", desc: "Edit skill" },
      { key: "d", action: "delete", desc: "Delete skill" },
    )
  }
  // Universal
  bindings.push(
    { key: "/", action: "filter", desc: "Filter" },
    { key: "r", action: "refresh", desc: "Refresh" },
    { key: "?", action: "help", desc: "Show keybindings" },
    { key: "q", action: "closeRoute", desc: "Close Skills Navigator" },
    { key: "escape", action: "closeRoute", desc: "Close Skills Navigator" },
  )
  return bindings
}

export function skillBindingCommand(action: SkillsBindingAction) {
  return `positronic.skills-navigator.${action}`
}

/**
 * Wire the binding table to the keymap engine. The dispatcher must
 * pass stable closures (the layout component does this).
 */
export function useSkillsBindings(
  mode: Accessor<Mode>,
  context: Accessor<SkillBindingContext>,
  actions: SkillsBindingActions,
) {
  useBindings(() => {
    const bindings = skillsBindings(mode(), context())
    return {
      commands: bindings.map((binding) => ({
        name: skillBindingCommand(binding.action),
        title: binding.desc,
        category: "Positronic Skills Navigator",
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

/**
 * Re-export the canonical tab list for layout consumers that still need
 * to iterate. The same set lives in `tabs.ts`; we re-export here so the
 * `bindings.ts` API surface is self-contained.
 */
export const SKILL_TABS_FOR_BINDINGS = SKILL_TABS

// Re-export the layout-facing types so renderer consumers don't have
// to import `./types` twice.
export type { Mode, Pane }
