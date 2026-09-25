import { describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, Layer } from "effect"
import { Goal } from "@positronic/goal"
import { GoalStore } from "@positronic/goal/store"
import { Agent } from "../../src/agent/agent"
import { MessageID, SessionID } from "../../src/session/schema"
import { GoalBlockTool } from "../../src/tool/goal_block"
import { GoalCompleteTool } from "../../src/tool/goal_complete"
import { Tool } from "../../src/tool/tool"
import { Truncate } from "../../src/tool/truncate"

const evidence = {
  summary: "Verified the requested change.",
  criteria: [{ criterion: "tests pass", evidence: "bun test succeeded" }],
  checks: [{ name: "unit tests", status: "passed" as const }],
  changedFiles: ["src/example.ts"],
}

const context = (sessionID: string): Tool.Context => ({
  sessionID: SessionID.make(sessionID),
  messageID: MessageID.make("msg_goal"),
  agent: "build",
  abort: new AbortController().signal,
  messages: [],
  metadata: () => Effect.void,
  ask: () => Effect.void,
})

describe("goal terminal tools", () => {
  test("complete and block affect only the calling session", async () => {
    const home = await mkdtemp(join(tmpdir(), "positronic-goal-tools-"))
    try {
      const store = new GoalStore({ home })
      for (const sessionID of ["ses_complete", "ses_block", "ses_untouched"]) {
        await Effect.runPromise(
          store.create({
            sessionID,
            projectKey: "demo",
            projectPath: "/projects/demo",
            displayName: "Demo",
            objective: "Verify the change",
          }),
        )
      }
      const layer = Layer.mergeAll(
        Layer.mock(Goal.Service, {
          complete: store.complete.bind(store),
          block: store.block.bind(store),
        }),
        Layer.mock(Truncate.Service, {
          output: (value: string) => Effect.succeed({ content: value, truncated: false as const }),
        }),
        Layer.mock(Agent.Service, {
          get: () => Effect.succeed({ name: "build", mode: "primary", permission: [], options: {} } as Agent.Info),
        }),
      )
      const complete = await Effect.runPromise(Effect.provide(GoalCompleteTool.pipe(Effect.flatMap(Tool.init)), layer))
      const block = await Effect.runPromise(Effect.provide(GoalBlockTool.pipe(Effect.flatMap(Tool.init)), layer))
      const completed = await Effect.runPromise(complete.execute({ evidence }, context("ses_complete")))
      expect(completed.metadata.status).toBe("complete")
      const blocked = await Effect.runPromise(
        block.execute({ reason: "waiting for credentials" }, context("ses_block")),
      )
      expect(blocked.metadata.status).toBe("blocked")
      const missing = await Effect.runPromise(block.execute({ reason: "waiting" }, context("ses_missing")))
      expect(missing.metadata.status).toBe("error")
      expect((await Effect.runPromise(store.read("ses_complete")))?.evidence).toEqual(evidence)
      expect((await Effect.runPromise(store.read("ses_block")))?.reason).toBe("waiting for credentials")
      expect((await Effect.runPromise(store.read("ses_untouched")))?.status).toBe("active")
    } finally {
      await rm(home, { recursive: true, force: true })
    }
  })
})
