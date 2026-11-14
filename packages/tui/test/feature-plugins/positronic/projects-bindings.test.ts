import { expect, test } from "bun:test"
import { projectBindingCommand, projectsBindings } from "../../../src/feature-plugins/positronic/projects/bindings"

test("projects bindings match each navigator mode", () => {
  expect(projectsBindings("browse")).toMatchObject([
    { key: "up", action: "movePrevious" },
    { key: "down", action: "moveNext" },
    { key: "return", action: "open" },
    { key: "l", action: "expand" },
    { key: "h", action: "collapse" },
    { key: "e", action: "edit" },
    { key: "/", action: "filter" },
    { key: "c", action: "close" },
    { key: "n", action: "create" },
    { key: "r", action: "refresh" },
    { key: "shift+r", action: "refresh" },
    { key: "shift+h", action: "toggleHidden" },
    { key: "shift+i", action: "toggleIgnored" },
    { key: "shift+d", action: "delete" },
    { key: "tab", action: "focusPane" },
    { key: "q", action: "closeRoute" },
    { key: "escape", action: "closeRoute" },
    { key: "?", action: "help" },
  ])
  expect(projectsBindings("filter")).toMatchObject([
    { key: "up", action: "movePrevious" },
    { key: "down", action: "moveNext" },
    { key: "escape", action: "clearFilter" },
    { key: "return", action: "open" },
    { key: "q", action: "exitFilter" },
  ])
  expect(projectsBindings("tabs")).toMatchObject([
    { key: "1", action: "tab1" },
    { key: "2", action: "tab2" },
    { key: "3", action: "tab3" },
    { key: "4", action: "tab4" },
    { key: "5", action: "tab5" },
    { key: "r", action: "refresh" },
    { key: "e", action: "edit" },
    { key: "h,escape", action: "collapse" },
    { key: "q", action: "closeRoute" },
  ])
  expect(projectsBindings("confirm-close")).toMatchObject([
    { key: "y", action: "confirmClose" },
    { key: "n,escape,return", action: "cancelClose" },
  ])
  expect(projectsBindings("confirm-edit")).toMatchObject([
    { key: "y", action: "confirmEdit" },
    { key: "n,escape,return", action: "cancelEdit" },
  ])
  expect(projectsBindings("edit-structured")).toEqual([])
  expect(projectsBindings("edit-arbitrary")).toEqual([])
  expect(projectsBindings("journal")).toEqual([])
  expect(projectsBindings("loading")).toEqual([])
  expect(projectsBindings("error")).toMatchObject([
    { key: "r", action: "refresh" },
    { key: "q", action: "closeRoute" },
    { key: "escape", action: "closeRoute" },
  ])
})

test("projects bindings use the dedicated command namespace", () => {
  for (const binding of projectsBindings("browse")) {
    expect(projectBindingCommand(binding.action)).toStartWith("positronic.projects.view.")
  }
})

test("Story 3.3: `n` in browse maps to create (handled by layout, no slash command)", () => {
  const binding = projectsBindings("browse").find((b) => b.key === "n")
  expect(binding?.action).toBe("create")
  // Layout renders the contextual hint; it never calls api.keymap.run.
})

test("Story 3.2: confirm-close treats enter as cancel (default action is `n`)", () => {
  const bindings = projectsBindings("confirm-close")
  const y = bindings.find((b) => b.key === "y")
  const cancel = bindings.find((b) => b.key === "n,escape,return")
  expect(y?.action).toBe("confirmClose")
  expect(cancel?.action).toBe("cancelClose")
  // `return` is part of the cancel binding so an accidental Enter does NOT close.
})

test("Story 5.3: unified browse exposes the R/H/I refresh + filter toggles", () => {
  // The previous standalone tree mode is gone — its bindings now live
  // in `browse` and the dispatcher routes them based on which pane
  // owns the keyboard (list vs. tree).
  const bindings = projectsBindings("browse")
  const refresh = bindings.find((b) => b.key === "shift+r")
  const hidden = bindings.find((b) => b.key === "shift+h")
  const ignored = bindings.find((b) => b.key === "shift+i")
  expect(refresh?.action).toBe("refresh")
  expect(hidden?.action).toBe("toggleHidden")
  expect(ignored?.action).toBe("toggleIgnored")
})

test("Story 8.x: editor modes do not claim keys while $EDITOR owns the terminal", () => {
  for (const mode of ["edit-structured", "edit-arbitrary"] as const) {
    expect(projectsBindings(mode)).toEqual([])
  }
})
