import { describe, expect, test } from "bun:test"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { GoalStore } from "@positronic/goal/store"
import { Effect } from "effect"
import { reviewIdle, type ReviewPorts } from "../../src/positronic/goal-review"

describe("goal idle boundary", () => {
  test("refuses while goal continuation is off", async () => {
    const home = await mkdtemp(join(tmpdir(), "positronic-goal-idle-"))
    const store = new GoalStore({ home, now: () => 1_700_000_000_000 })
    await Effect.runPromise(
      store.create({
        sessionID: "ses_idle",
        projectKey: "demo",
        projectPath: "/tmp/demo",
        displayName: "Demo",
        objective: "Stay idle.",
      }),
    )
    let called = false
    const ports: ReviewPorts = {
      read: (sessionID) => store.read(sessionID),
      saveReview: (sessionID, input) => store.saveReview(sessionID, input),
      recordUsage: (sessionID, usage) => store.recordUsage(sessionID, usage),
      pause: (sessionID, reason) => store.pause(sessionID, reason),
      complete: (sessionID, evidence) => store.complete(sessionID, evidence),
      history: () => Effect.succeed(""),
      prepare: () => Effect.sync(() => {
        called = true
        return true
      }),
      call: () => Effect.die("reviewer must not run while continuation is off"),
      admission: () => Effect.die("continuation must not be admitted"),
    }
    expect(await Effect.runPromise(reviewIdle("ses_idle", ports))).toBe(false)
    expect(called).toBe(false)
  })
})
