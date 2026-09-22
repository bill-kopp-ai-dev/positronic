import { expect, test } from "bun:test"
import { projectBindingCommand, projectsBindings } from "../../../src/feature-plugins/positronic/projects/bindings"

test("projects bindings match each navigator mode", () => {
  expect(projectsBindings("browse")).toMatchObject([
    { key: "up", action: "movePrevious" },
    { key: "down", action: "moveNext" },
    { key: "return", action: "open" },
    { key: "l", action: "expand" },
    { key: "/", action: "filter" },
    { key: "c", action: "close" },
    { key: "n", action: "create" },
    { key: "r", action: "refresh" },
    { key: "q", action: "closeRoute" },
    { key: "?", action: "help" },
  ])
  expect(projectsBindings("filter")).toMatchObject([
    { key: "escape", action: "clearFilter" },
    { key: "return", action: "open" },
    { key: "q", action: "exitFilter" },
  ])
  expect(projectsBindings("tree")).toMatchObject([
    { key: "up", action: "movePrevious" },
    { key: "down", action: "moveNext" },
    { key: "return", action: "open" },
    { key: "l", action: "expand" },
    { key: "h", action: "collapse" },
    { key: "e", action: "edit" },
    { key: "shift+r", action: "refresh" },
    { key: "shift+h", action: "toggleHidden" },
    { key: "shift+i", action: "toggleIgnored" },
    { key: "f", action: "filter" },
    { key: "escape", action: "exitFilter" },
  ])
  expect(projectsBindings("tabs")).toMatchObject([
    { key: "1", action: "tab1" },
    { key: "2", action: "tab2" },
    { key: "3", action: "tab3" },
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
  // `edit-structured` and `edit-arbitrary` both expose two ways to abort:
  //  - `ctrl+c` for editors that respect SIGINT (e.g. nano)
  //  - `escape` for editors that capture Ctrl+C as SIGINT (Vim)
  // This dual binding is the fix for the "Vim with no way back" bug:
  // ESC reaches the keymap because Vim does not consume it.
  expect(projectsBindings("edit-structured")).toMatchObject([
    { key: "ctrl+c", action: "cancelEditor" },
    { key: "escape", action: "cancelEditor" },
  ])
  expect(projectsBindings("edit-arbitrary")).toMatchObject([
    { key: "ctrl+c", action: "cancelEditor" },
    { key: "escape", action: "cancelEditor" },
  ])
  expect(projectsBindings("journal")).toEqual([])
  expect(projectsBindings("loading")).toEqual([])
  expect(projectsBindings("error")).toEqual([])
})

test("projects bindings use the dedicated command namespace", () => {
  for (const binding of projectsBindings("tree")) {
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

test("Story 5.3: tree mode covers the R/H/I refresh + filter toggles", () => {
  const bindings = projectsBindings("tree")
  const refresh = bindings.find((b) => b.key === "shift+r")
  const hidden = bindings.find((b) => b.key === "shift+h")
  const ignored = bindings.find((b) => b.key === "shift+i")
  expect(refresh?.action).toBe("refresh")
  expect(hidden?.action).toBe("toggleHidden")
  expect(ignored?.action).toBe("toggleIgnored")
})

test("Story 8.x: `escape` is bound to cancelEditor so the operator can leave Vim", () => {
  // Vim captures `Ctrl+C` as a SIGINT request and never returns control
  // to the keymap, leaving the TUI stranded. Binding `escape` to
  // `cancelEditor` is the primary path out of the editor; `ctrl+c`
  // stays as a best-effort fallback for editors that respect SIGINT.
  for (const mode of ["edit-structured", "edit-arbitrary"] as const) {
    const bindings = projectsBindings(mode)
    const escape = bindings.find((b) => b.key === "escape")
    const ctrlC = bindings.find((b) => b.key === "ctrl+c")
    expect(escape?.action).toBe("cancelEditor")
    expect(ctrlC?.action).toBe("cancelEditor")
    // Both bindings are wired into the same command so the dispatch
    // path stays uniform.
    if (escape && ctrlC) {
      expect(projectBindingCommand(escape.action)).toBe(projectBindingCommand(ctrlC.action))
    }
  }
})