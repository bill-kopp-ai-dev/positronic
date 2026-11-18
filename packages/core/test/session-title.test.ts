import { describe, expect, test } from "bun:test"
import { Prompt } from "@opencode-ai/core/session/prompt"
import { SessionTitle } from "@opencode-ai/core/session/title"

describe("SessionTitle.suggest", () => {
  test("derives a title from prompt text", () => {
    expect(SessionTitle.suggest(Prompt.make({ text: "Fix the login redirect loop" }))).toBe(
      "Fix the login redirect loop",
    )
  })

  test("normalizes whitespace", () => {
    expect(SessionTitle.suggest(Prompt.make({ text: "  Fix\n\tthe   login \n redirect  " }))).toBe(
      "Fix the login redirect",
    )
  })

  test("limits the title size", () => {
    const text = "a".repeat(150)
    const title = SessionTitle.suggest(Prompt.make({ text }))
    expect(title).toHaveLength(100)
    expect(title?.endsWith("...")).toBeTrue()
  })

  test("keeps short titles intact at the boundary", () => {
    const text = "a".repeat(100)
    expect(SessionTitle.suggest(Prompt.make({ text }))).toBe(text)
  })

  test("returns undefined for text without eligible content", () => {
    expect(SessionTitle.suggest(Prompt.make({ text: "" }))).toBeUndefined()
    expect(SessionTitle.suggest(Prompt.make({ text: "  \n\t " }))).toBeUndefined()
  })
})

describe("SessionTitle.isDefaultTitle", () => {
  test("matches creation defaults", () => {
    expect(SessionTitle.isDefaultTitle("New session - 2026-11-18T12:34:56.789Z")).toBeTrue()
    expect(SessionTitle.isDefaultTitle("Child session - 2026-11-18T12:34:56.789Z")).toBeTrue()
  })

  test("rejects manual and partial titles", () => {
    expect(SessionTitle.isDefaultTitle("Fix the login redirect")).toBeFalse()
    expect(SessionTitle.isDefaultTitle("New session - custom")).toBeFalse()
    expect(SessionTitle.isDefaultTitle("New session - 2026-11-18T12:34:56Z")).toBeFalse()
  })
})
