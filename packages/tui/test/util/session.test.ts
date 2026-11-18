import { describe, expect, test } from "bun:test"
import { isDefaultTitle, suggestTitle } from "../../src/util/session"

describe("util.session", () => {
  test("recognizes generated parent and child titles", () => {
    expect(isDefaultTitle("New session - 2026-06-06T12:34:56.789Z")).toBeTrue()
    expect(isDefaultTitle("Child session - 2026-06-06T12:34:56.789Z")).toBeTrue()
    expect(isDefaultTitle("New session - custom")).toBeFalse()
  })

  test("suggests a normalized local title from message text", () => {
    expect(suggestTitle("Fix the login redirect")).toBe("Fix the login redirect")
    expect(suggestTitle("  Fix\n the   redirect ")).toBe("Fix the redirect")
  })

  test("limits suggestion size", () => {
    const text = "a".repeat(150)
    expect(suggestTitle(text)).toHaveLength(100)
    expect(suggestTitle("a".repeat(100))).toHaveLength(100)
  })

  test("returns no suggestion for text without eligible content", () => {
    expect(suggestTitle("")).toBeUndefined()
    expect(suggestTitle(" \n\t ")).toBeUndefined()
  })
})
