import { expect, test } from "bun:test"
import { projectBindingCommand, projectsBindings } from "../../../src/feature-plugins/positronic/projects/bindings"

test("projects bindings match each navigator mode", () => {
  expect(projectsBindings("browse")).toMatchObject([
    { key: "up", action: "movePrevious" },
    { key: "down", action: "moveNext" },
    { key: "return", action: "open" },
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
  expect(projectsBindings("confirm-close")).toMatchObject([
    { key: "y", action: "confirmClose" },
    { key: "n,escape,return", action: "cancelClose" },
  ])
  expect(projectsBindings("confirm-edit")).toMatchObject([
    { key: "y", action: "confirmEdit" },
    { key: "n,escape,return", action: "cancelEdit" },
  ])
  expect(projectsBindings("edit-structured")).toMatchObject([{ key: "ctrl+c", action: "cancelEditor" }])
  expect(projectsBindings("edit-arbitrary")).toMatchObject([{ key: "ctrl+c", action: "cancelEditor" }])
  expect(projectsBindings("journal")).toEqual([])
  expect(projectsBindings("loading")).toEqual([])
  expect(projectsBindings("error")).toEqual([])
})

test("projects bindings use the dedicated command namespace", () => {
  for (const binding of projectsBindings("tree")) {
    expect(projectBindingCommand(binding.action)).toStartWith("positronic.projects.view.")
  }
})
