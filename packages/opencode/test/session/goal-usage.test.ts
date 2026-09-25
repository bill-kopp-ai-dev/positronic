import { describe, expect, test } from "bun:test"
import { goalUsage } from "../../src/session/processor"
import type { Session } from "../../src/session/session"

type Tokens = ReturnType<typeof Session.getUsage>["tokens"]

describe("goal usage accounting", () => {
  test("counts one finished step and its output tokens", () => {
    const usage = goalUsage({
      input: 900,
      output: 120,
      reasoning: 30,
      cache: { read: 40, write: 10 },
      total: 1100,
    } as Tokens)
    expect(usage).toEqual({ turns: 1, tokens: 1100, outputTokens: 120 })
  })

  test("falls back to component totals when provider omits total", () => {
    const usage = goalUsage({
      input: 500,
      output: 80,
      reasoning: 20,
      cache: { read: 25, write: 5 },
    } as Tokens)
    expect(usage).toEqual({ turns: 1, tokens: 630, outputTokens: 80 })
  })
})
