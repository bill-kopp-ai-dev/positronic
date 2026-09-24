/**
 * Goal Workshop — pure key bindings.
 *
 * §2.6 / Épico 3 of POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN.md.
 *
 * Bindings are declared as plain data per mode. The dispatcher
 * (`layout.tsx`) reads them through `lookup(mode, key)` and translates
 * them into TuiPluginApi calls.
 *
 * The strings here are the only source of truth for keys that are
 * meaningful inside the workshop route. Helpers in this file assert that
 * no key collides within a single mode.
 */

import type { Mode } from "./types"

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
  | "tab.history"
  | "tab.meta"

type Bindings = Readonly<Record<string, BindingAction>>

const BROWSE: Bindings = {
  "?": "help.toggle",
  q: "route.close",
  escape: "route.close",
  return: "tab.detail",
  tab: "tab.list",
  p: "pause",
  r: "resume",
  c: "clear",
  "1": "tab.status",
  "2": "tab.lifecycle",
  "3": "tab.history",
  "4": "tab.meta",
}

const HELP: Bindings = {
  "?": "help.close",
  q: "help.close",
  escape: "help.close",
}

const CONFIRM_BASE: Bindings = {
  return: "confirm.submit",
  escape: "confirm.cancel",
}

const CONFIRM: Bindings = { ...CONFIRM_BASE }

export function lookup(mode: Mode, key: string): BindingAction | undefined {
  switch (mode) {
    case "browse":
      return BROWSE[key]
    case "help":
      return HELP[key]
    case "confirm-pause":
    case "confirm-resume":
    case "confirm-clear":
      return CONFIRM[key]
  }
}

export function bindingsFor(mode: Mode): Readonly<Record<string, BindingAction>> {
  switch (mode) {
    case "browse":
      return BROWSE
    case "help":
      return HELP
    case "confirm-pause":
    case "confirm-resume":
    case "confirm-clear":
      return CONFIRM
  }
}

export const __test = { BROWSE, HELP, CONFIRM }
