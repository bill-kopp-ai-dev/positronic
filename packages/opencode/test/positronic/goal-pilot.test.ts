import { describe, expect, test } from "bun:test"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { GoalStore } from "@positronic/goal/store"
import { Effect } from "effect"
import { reviewIdle, type AdmissionState, type ReviewAdmission, type ReviewPorts } from "../../src/positronic/goal-review"

async function opened(continuation: "off" | "on") {
  const home = await mkdtemp(join(tmpdir(), "positronic-goal-pilot-"))
  const store = new GoalStore({ home, now: () => 1_700_000_000_000 })
  await Effect.runPromise(
    store.create({
      sessionID: "ses_pilot",
      projectKey: "demo",
      projectPath: "/tmp/demo",
      displayName: "Demo",
      objective: "Finish the capsule.",
      continuation,
    }),
  )
  return store
}

function harness(store: GoalStore, reply: string) {
  const admitted: ReviewAdmission[] = []
  const calls: string[] = []
  let promoted = false
  let human = false
  const ports: ReviewPorts = {
    read: (sessionID) => store.read(sessionID),
    saveReview: (sessionID, input) => store.saveReview(sessionID, input),
    recordUsage: (sessionID, usage) => store.recordUsage(sessionID, usage),
    pause: (sessionID, reason) => store.pause(sessionID, reason),
    complete: (sessionID, evidence) => store.complete(sessionID, evidence),
    history: () => Effect.succeed("user: start"),
    prepare: () => Effect.succeed(true),
    call: () => {
      calls.push(reply)
      return Effect.succeed({ outcome: { type: "text" as const, text: reply, tokens: 4 } })
    },
    admission: (input) => {
      const known = admitted.find((row) => row.messageID === input.messageID)
      if (known && promoted) return Effect.succeed("promoted" as AdmissionState)
      if (known) return Effect.succeed("pending" as AdmissionState)
      admitted.push(input)
      return Effect.succeed("pending" as AdmissionState)
    },
    humanPending: () => Effect.succeed(human),
    enforceBudget: (sessionID) => store.enforceBudget(sessionID),
    noteStall: (sessionID, stamp, advance) => store.noteStall(sessionID, stamp, advance),
    files: () => Effect.succeed([]),
  }
  return {
    ports,
    admitted,
    calls,
    markPromoted: () => {
      promoted = true
    },
    setHuman: () => {
      human = true
    },
  }
}

const settled = { ambiguous: false, origin: { type: "human" } }

describe("goal continuation pilot", () => {
  test("admits one continuation and a later human input stops the next review", async () => {
    const store = await opened("on")
    const box = harness(store, JSON.stringify({ kind: "continue", reason: "still open" }))
    expect(await Effect.runPromise(reviewIdle("ses_pilot", box.ports, settled))).toBe(true)
    expect(box.admitted).toHaveLength(1)
    expect(box.calls).toHaveLength(1)
    box.markPromoted()
    box.setHuman()
    expect(await Effect.runPromise(reviewIdle("ses_pilot", box.ports, settled))).toBe(true)
    expect(box.calls).toHaveLength(1)
    expect(box.admitted).toHaveLength(1)
    const goal = await Effect.runPromise(store.read("ses_pilot"))
    expect(goal?.continuation).toBe("on")
    expect(goal?.progress.turns).toBeGreaterThan(0)
    expect(goal?.review?.state).toBe("promoted")
  })

  test("an opt-in that is off does not admit and leaves the drain idle", async () => {
    const store = await opened("off")
    const box = harness(store, JSON.stringify({ kind: "continue" }))
    expect(await Effect.runPromise(reviewIdle("ses_pilot", box.ports, settled))).toBe(false)
    expect(box.calls).toHaveLength(0)
    expect(box.admitted).toHaveLength(0)
    const goal = await Effect.runPromise(store.read("ses_pilot"))
    expect(goal?.continuation).toBe("off")
    expect(goal?.objective).toBe("Finish the capsule.")
    expect(goal?.review).toBeUndefined()
  })
})
