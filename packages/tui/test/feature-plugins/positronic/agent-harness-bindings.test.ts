import { expect, test } from "bun:test"
import { harnessBindings } from "../../../src/feature-plugins/positronic/agent-harness/bindings"

test("harness navigation has three tabs, edit, refresh, help and return", () => {
  expect(harnessBindings("browse").map((b) => b.key)).toEqual([
    "1",
    "2",
    "3",
    "e",
    "shift+r",
    "v",
    "/",
    "n",
    "shift+n",
    "]",
    "[",
    "?",
    "q,escape",
  ])
  expect(harnessBindings("busy")).toEqual([])
})
test("search isolates input from edit, tab navigation, source and route exit", () => {
  expect(harnessBindings("search").map((b) => b.key)).toEqual(["return,escape", "ctrl+u"])
})
test("help and confirmations consume escape without closing the route", () => {
  expect(harnessBindings("help")).toEqual([{ key: "?,q,escape", action: "cancel", desc: "Close help" }])
  for (const mode of ["create", "reconcile", "discard"] as const) {
    expect(harnessBindings(mode).map((b) => [b.key, b.action])).toEqual([
      ["y", "confirm"],
      ["n,escape", "cancel"],
    ])
  }
})
