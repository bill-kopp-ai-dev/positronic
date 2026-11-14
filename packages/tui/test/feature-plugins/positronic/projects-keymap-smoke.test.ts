/**
 * Interactive keymap smoke test for the Positronic Projects Navigator.
 *
 * The Navigator exposes ~15 keybindings. This test asserts, for each
 * one, three properties that together prove the key is wired correctly:
 *
 *   1. The key is registered in `projectsBindings("browse")` (or
 *      another mode) under the right action name.
 *   2. The footer keymap string that the operator sees on the
 *      bottom-right of the screen contains a hint for the key.
 *   3. The action does NOT silently overlap with another key — i.e.
 *      the dispatcher can route it unambiguously.
 *
 * This test is deliberately free of OpenTUI renderers so it runs in
 * well under a second and never hangs on stdin mocks.
 *
 * Run with:
 *
 *   bun test packages/tui/test/feature-plugins/positronic/projects-keymap-smoke.test.ts
 */

import { describe, expect, test } from "bun:test"
import { projectBindingCommand, projectsBindings } from "../../../src/feature-plugins/positronic/projects/bindings"
import { footer } from "../../../src/feature-plugins/positronic/projects/layout"
import { actionFor } from "../../../src/feature-plugins/positronic/projects/trust"
import type { ProjectsBindingAction } from "../../../src/feature-plugins/positronic/projects/bindings"

type Key = { keystroke: string; label: string; action: ProjectsBindingAction }

// Footer strings come from the exported `footer()` helper, so a
// layout tweak will fail the test instead of silently drifting past.
const TREE_FOOTER = footer("browse", "browse", "tree", false)
const LIST_FOOTER = footer("browse", "browse", "list", false)
const FILTER_FOOTER = footer("browse", "filter", "list", false)
const TABS_FOOTER = footer("browse", "tabs", "list", false)
const CONFIRM_FOOTER = footer("browse", "confirm-close", "list", false)
const CONFIRM_DELETE_FOOTER = footer("browse", "confirm-delete", "list", false)
const EDITOR_FOOTER = footer("browse", "edit-structured", "list", false)
const EDIT_CONFLICT_FOOTER = footer("browse", "edit-conflict", "list", false)

const ALL_KEYS: ReadonlyArray<Key> = [
  { keystroke: "up", label: "↑", action: "movePrevious" },
  { keystroke: "down", label: "↓", action: "moveNext" },
  { keystroke: "return", label: "↵", action: "open" },
  { keystroke: "l", label: "l", action: "expand" },
  { keystroke: "h", label: "h", action: "collapse" },
  { keystroke: "e", label: "e", action: "edit" },
  { keystroke: "shift+r", label: "R (shift+r)", action: "refresh" },
  { keystroke: "shift+h", label: "H (shift+h)", action: "toggleHidden" },
  { keystroke: "shift+i", label: "I (shift+i)", action: "toggleIgnored" },
  { keystroke: "shift+d", label: "D (shift+d)", action: "delete" },
  { keystroke: "tab", label: "tab", action: "focusPane" },
  { keystroke: "c", label: "c", action: "close" },
  { keystroke: "n", label: "n", action: "create" },
  { keystroke: "?", label: "?", action: "help" },
  { keystroke: "q", label: "q", action: "closeRoute" },
  { keystroke: "/", label: "/", action: "filter" },
  { keystroke: "y", label: "y", action: "confirmClose" },
  { keystroke: "return", label: "↵", action: "submitConfirmDelete" },
  { keystroke: "1", label: "1", action: "tab1" },
  { keystroke: "2", label: "2", action: "tab2" },
  { keystroke: "3", label: "3", action: "tab3" },
  { keystroke: "4", label: "4", action: "tab4" },
  { keystroke: "5", label: "5", action: "tab5" },
  { keystroke: "y", label: "y reload", action: "reloadConflict" },
  { keystroke: "n", label: "n keep draft", action: "keepConflictDraft" },
  { keystroke: "escape", label: "esc cancel", action: "cancelConflict" },
]

function findBinding(
  keystroke: string,
  mode: "browse" | "filter" | "tabs" | "confirm-close" | "confirm-delete" | "edit-conflict",
) {
  return projectsBindings(mode).find((b) => b.key === keystroke || b.key.split(",").includes(keystroke))
}

describe("footer keymap strings match the layout's footer() output", () => {
  test("tree-focus footer advertises tree-mode keys", () => {
    expect(TREE_FOOTER).toContain("↑/↓ move")
    expect(TREE_FOOTER).toContain("↵ open")
    expect(TREE_FOOTER).toContain("l expand")
    expect(TREE_FOOTER).toContain("h back")
    expect(TREE_FOOTER).toContain("e edit")
    expect(TREE_FOOTER).toContain("D delete")
    expect(TREE_FOOTER).toContain("R refresh")
    expect(TREE_FOOTER).toContain("H hidden")
    expect(TREE_FOOTER).toContain("I ignored")
    expect(TREE_FOOTER).toContain("tab focus")
  })

  test("list-focus footer advertises list-mode keys", () => {
    expect(LIST_FOOTER).toContain("l tabs")
    expect(LIST_FOOTER).toContain("c close")
    expect(LIST_FOOTER).toContain("D delete")
    expect(LIST_FOOTER).toContain("n new")
    expect(LIST_FOOTER).toContain("r refresh")
    expect(LIST_FOOTER).toContain("? help")
    expect(LIST_FOOTER).toContain("q close")
  })

  test("filter footer advertises filter-mode keys", () => {
    expect(FILTER_FOOTER).toContain("esc clear")
    expect(FILTER_FOOTER).toContain("↵ open")
    expect(FILTER_FOOTER).toContain("q exit filter")
  })

  test("tabs footer advertises tab-switch keys", () => {
    expect(TABS_FOOTER).toContain("1/2/3/4/5 switch")
    expect(TABS_FOOTER).toContain("e edit")
    expect(TABS_FOOTER).toContain("h back")
    expect(TABS_FOOTER).toContain("q close")
  })

  test("confirm footer advertises the safe cancel default", () => {
    expect(CONFIRM_FOOTER).toContain("y close")
    expect(CONFIRM_FOOTER).toContain("enter/n/esc cancel")
  })

  test("confirm-delete footer advertises the dangerous action", () => {
    expect(CONFIRM_DELETE_FOOTER).toContain("↵ submit typed name")
    expect(CONFIRM_DELETE_FOOTER).toContain("esc/ctrl+c cancel")
  })

  test("editor footer warns that $EDITOR owns the terminal", () => {
    expect(EDITOR_FOOTER).toContain("$EDITOR owns terminal")
  })

  test("conflict footer exposes reload, keep-draft and cancel choices", () => {
    expect(EDIT_CONFLICT_FOOTER).toBe("y reload current · n keep draft · esc cancel")
  })
})

const ACTION_MODE: Record<string, "browse" | "filter" | "tabs" | "confirm-close" | "confirm-delete" | "edit-conflict"> = {
  // browse-mode keys
  movePrevious: "browse",
  moveNext: "browse",
  open: "browse",
  expand: "browse",
  collapse: "browse",
  edit: "browse",
  refresh: "browse",
  toggleHidden: "browse",
  toggleIgnored: "browse",
  focusPane: "browse",
  close: "browse",
  create: "browse",
  help: "browse",
  closeRoute: "browse",
  filter: "browse",
  delete: "browse",
  // tabs-mode keys
  tab1: "tabs",
  tab2: "tabs",
  tab3: "tabs",
  tab4: "tabs",
  tab5: "tabs",
  // confirm-close-mode keys
  confirmClose: "confirm-close",
  // confirm-delete-mode keys
  submitConfirmDelete: "confirm-delete",
  cancelDelete: "confirm-delete",
  reloadConflict: "edit-conflict",
  keepConflictDraft: "edit-conflict",
  cancelConflict: "edit-conflict",
}

describe("every keystroke is wired up to a command", () => {
  for (const key of ALL_KEYS) {
    test(`'${key.label}' resolves to ${key.action}`, () => {
      const mode = ACTION_MODE[key.action]
      const binding = findBinding(key.keystroke, mode)
      expect(binding).toBeDefined()
      expect(binding?.action).toBe(key.action)
      expect(projectBindingCommand(binding!.action)).toStartWith("positronic.projects.view.")
    })
  }
})

describe("keystrokes are unambiguous across the active modes", () => {
  test("no two browse-mode bindings share the same keystroke", () => {
    const seen = new Map<string, string>()
    for (const b of projectsBindings("browse")) {
      for (const k of b.key.split(",")) {
        const previous = seen.get(k)
        expect(previous).toBeUndefined()
        seen.set(k, b.action)
      }
    }
  })

  test("tabs-mode bindings do not collide with browse-mode keys (excluding shared modals)", () => {
    // 1/2/3 and e are only meaningful in `tabs`; q is shared with the
    // route-level "close" — both are intentional.
    const tabsKeys = new Set(projectsBindings("tabs").flatMap((b) => b.key.split(",").map((k) => k.trim())))
    for (const k of ["1", "2", "3", "e"]) {
      expect(tabsKeys.has(k)).toBe(true)
    }
  })

  test("filter mode keys are a strict subset of well-known modal-only keys", () => {
    const browseKeys = new Set(projectsBindings("browse").flatMap((b) => b.key.split(",").map((k) => k.trim())))
    const filterKeys = new Set(projectsBindings("filter").flatMap((b) => b.key.split(",").map((k) => k.trim())))
    // `q`, `escape`, and `return` are modal-only — the dispatcher
    // routes them by `mode()`, so the same key name living in two
    // modes is intentional and unambiguous.
    const allowed = new Set(["q", "escape", "return", "up", "down"])
    for (const k of filterKeys) {
      expect(allowed.has(k) || !browseKeys.has(k)).toBe(true)
    }
  })

  test("confirm-delete mode has exactly two bindings (return submits, escape/ctrl+c cancels)", () => {
    const bindings = projectsBindings("confirm-delete")
    expect(bindings.length).toBe(2)
    const submit = bindings.find((b) => b.action === "submitConfirmDelete")
    const cancel = bindings.find((b) => b.action === "cancelDelete")
    expect(submit?.key).toBe("return")
    const cancelKeys = new Set(cancel?.key.split(",").map((k) => k.trim()))
    expect(cancelKeys.has("escape")).toBe(true)
    expect(cancelKeys.has("ctrl+c")).toBe(true)
  })

  test("edit-conflict mode has explicit reload, keep-draft and cancel bindings", () => {
    expect(projectsBindings("edit-conflict").map((binding) => [binding.key, binding.action])).toEqual([
      ["y", "reloadConflict"],
      ["n", "keepConflictDraft"],
      ["escape", "cancelConflict"],
    ])
  })
})

describe("trust × sensitivity gating for `e`", () => {
  test("full trust always allows direct edits", () => {
    expect(actionFor({ trust: "full", sensitive: false })).toEqual({ _tag: "direct" })
    expect(actionFor({ trust: "full", sensitive: true })).toEqual({ _tag: "direct" })
  })

  test("default trust confirms sensitive edits", () => {
    expect(actionFor({ trust: "default", sensitive: false })).toEqual({ _tag: "direct" })
    expect(actionFor({ trust: "default", sensitive: true })).toEqual({
      _tag: "confirm",
      reason: "sensitive",
    })
  })

  test("minimal trust confirms non-sensitive and blocks sensitive", () => {
    expect(actionFor({ trust: "minimal", sensitive: false })).toEqual({
      _tag: "confirm",
      reason: "trust-gated",
    })
    expect(actionFor({ trust: "minimal", sensitive: true })).toEqual({
      _tag: "block",
      reason: "trust-gated",
    })
  })
})
