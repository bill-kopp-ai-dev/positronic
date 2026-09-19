import { describe, expect, test } from "bun:test"
import { dreamEntityID, fallbackAnalysis, parseAnalysis, transcriptFor } from "../src/dream"

describe("Dream", () => {
  test("uses structured LLM analysis when the response is valid JSON", () => {
    expect(parseAnalysis('{"summary":"Release blocked","entities":["API","API"],"frictions":["timeout"]}')).toEqual({
      summary: "Release blocked",
      entities: ["API"],
      frictions: ["timeout"],
    })
  })

  test("falls back to a bounded local summary and friction extraction", () => {
    const result = fallbackAnalysis("Build failed after a timeout. Retry the API deployment.")
    expect(result.summary).toBe("Build failed after a timeout. Retry the API deployment.")
    expect(result.frictions).toEqual(["failed", "timeout", "Retry"])
    expect(result.entities).toContain("Build")
  })

  test("collects only text session parts into the LLM input", () => {
    expect(
      transcriptFor([
        { parts: [{ type: "text", text: "first" }, { type: "tool", text: "ignored" }] },
        { parts: [{ type: "text", text: "second" }] },
      ]),
    ).toBe("first\nsecond")
  })

  test("uses distinct stable IDs for entities with the same slug", () => {
    expect(dreamEntityID("API")).not.toBe(dreamEntityID("api"))
    expect(dreamEntityID("Foo Bar")).not.toBe(dreamEntityID("foo-bar"))
    expect(dreamEntityID("API")).toBe(dreamEntityID("API"))
  })
})
