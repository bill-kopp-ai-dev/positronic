import { describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import { GoalStore } from "@positronic/goal/store"
import { executionUsage } from "../../src/positronic/goal-v2-usage"

describe("V2 goal usage", () => {
  test("applies one step once and leaves a second delivery unchanged", async () => {
    const home = await mkdtemp(join(tmpdir(), "positronic-goal-v2-usage-"))
    try {
      const goalStore = new GoalStore({ home, now: () => 1_700_000_000_000 })
      await Effect.runPromise(
        goalStore.create({
          sessionID: "ses_usage",
          projectKey: "demo",
          projectPath: "/tmp/demo",
          displayName: "Demo",
          objective: "Count the step once.",
        }),
      )
      const usage = executionUsage({
        assistantMessageID: "msg_step",
        tokens: { input: 3, output: 4, reasoning: 1, cache: { read: 2, write: 0 } },
      })
      expect(usage).toMatchObject({ turns: 1, tokens: 10, operationID: "msg_step", kind: "execution" })
      const first = await Effect.runPromise(goalStore.recordUsage("ses_usage", usage))
      const second = await Effect.runPromise(goalStore.recordUsage("ses_usage", usage))
      expect(second.progress).toEqual(first.progress)
      expect(second.usageKeys).toEqual(["execution:msg_step"])
    } finally {
      await rm(home, { recursive: true, force: true })
    }
  })
})
