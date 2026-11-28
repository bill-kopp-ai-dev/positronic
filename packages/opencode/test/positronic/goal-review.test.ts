import { describe, expect, test } from "bun:test"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { GoalStore } from "@positronic/goal/store"
import { Deferred, Effect, Fiber } from "effect"
import { Model } from "@opencode-ai/llm"
import * as OpenAIChat from "@opencode-ai/llm/protocols/openai-chat"
import { recoverReview, recoverStoredReviews, reviewIdle, type AdmissionState, type ReviewAdmission, type ReviewPorts } from "../../src/positronic/goal-review"
import { reviewRequest } from "../../src/positronic/goal-idle-boundary"

const evidence = {
  summary: "Implemented and verified the requested change.",
  criteria: [{ criterion: "tests pass", evidence: "bun test" }],
  checks: [{ name: "unit tests", status: "passed" as const }],
  changedFiles: ["src/example.ts"],
}

async function openedStore() {
  const home = await mkdtemp(join(tmpdir(), "positronic-goal-review-"))
  const store = new GoalStore({ home, now: () => 1_700_000_000_000 })
  const goal = await Effect.runPromise(
    store.create({
      sessionID: "ses_review",
      projectKey: "demo",
      projectPath: "/tmp/demo",
      displayName: "Demo",
      objective: "Finish the capsule.",
    }),
  )
  await Effect.runPromise(store.setContinuation("ses_review", "on"))
  return { store, goal }
}

function harness(
  store: GoalStore,
  reply: string | undefined,
  options?: { readonly prepare?: boolean; readonly promoted?: boolean },
) {
  const admitted: ReviewAdmission[] = []
  const calls: string[] = []
  let promoted = options?.promoted ?? false
  let human = false
  let files: readonly string[] = []
  const wakes: string[] = []
  const disposed: ReviewAdmission[] = []
  let respond = () => {
    calls.push(reply ?? "")
    return Effect.succeed({ outcome: { type: "text" as const, text: reply ?? "", tokens: 11 } })
  }
  const ports: ReviewPorts = {
    read: (sessionID) => store.read(sessionID),
    saveReview: (sessionID, input) => store.saveReview(sessionID, input),
    recordUsage: (sessionID, usage) => store.recordUsage(sessionID, usage),
    pause: (sessionID, reason) => store.pause(sessionID, reason),
    complete: (sessionID, evidence) => store.complete(sessionID, evidence),
    history: () => Effect.succeed("user: start"),
    prepare: () => Effect.succeed(options?.prepare ?? true),
    call: () => respond(),
    humanPending: () => Effect.succeed(human),
    enforceBudget: (sessionID) => store.enforceBudget(sessionID),
    noteStall: (sessionID, stamp, advance) => store.noteStall(sessionID, stamp, advance),
    files: () => Effect.succeed(files),
    wake: (sessionID) =>
      Effect.sync(() => {
        wakes.push(sessionID)
      }),
    dispose: (input) =>
      Effect.sync(() => {
        disposed.push(input)
      }),
    admission: (input) => {
      const known = admitted.find((row) => row.messageID === input.messageID)
      if (known && promoted) return Effect.succeed("promoted" as AdmissionState)
      if (known) return Effect.succeed("pending" as AdmissionState)
      admitted.push(input)
      return Effect.succeed("pending" as AdmissionState)
    },
  }
  return {
    ports,
    admitted,
    calls,
    markPromoted: () => (promoted = true),
    replaceCall: (next: typeof respond) => {
      respond = next
    },
    setHuman: () => {
      human = true
    },
    disposed,
    wakes,
    setFiles: (next: readonly string[]) => {
      files = next
    },
  }
}

const settledGoal = { ambiguous: false, origin: { type: "goal" } }

describe("goal review", () => {
  test("waits while the parent has an open delegation", async () => {
    const { store } = await openedStore()
    const { ports, calls, admitted } = harness(store, JSON.stringify({ kind: "continue", reason: "still open" }))
    expect(await Effect.runPromise(reviewIdle("ses_review", { ...ports, delegationOpen: () => Effect.succeed(true) }))).toBe(false)
    expect(calls).toHaveLength(0)
    expect(admitted).toHaveLength(0)
  })

  test("continue admits one queue input and finds it again", async () => {
    const { store } = await openedStore()
    const { ports, admitted, calls } = harness(store, JSON.stringify({ kind: "continue", reason: "still open" }))
    expect(await Effect.runPromise(reviewIdle("ses_review", ports))).toBe(true)
    expect(await Effect.runPromise(reviewIdle("ses_review", ports))).toBe(true)
    expect(admitted).toHaveLength(1)
    expect(calls).toHaveLength(1)
    expect(admitted[0]?.delivery).toBe("queue")
    expect(admitted[0]?.origin.type).toBe("goal")
    expect(admitted[0]?.messageID).toBe(`msg_${admitted[0]?.origin.decisionID}`)
    const goal = await Effect.runPromise(store.read("ses_review"))
    expect(goal?.review).toMatchObject({ state: "admitted", decision: "continue" })
    expect(goal?.status).toBe("active")
    expect(goal?.usageKeys?.[0]?.startsWith("review:")).toBe(true)
  })

  test("admits the same continue again when the inbox row is gone", async () => {
    const { store } = await openedStore()
    const { ports, admitted } = harness(store, JSON.stringify({ kind: "continue" }))
    expect(await Effect.runPromise(reviewIdle("ses_review", ports))).toBe(true)
    admitted.splice(0, admitted.length)
    expect(await Effect.runPromise(reviewIdle("ses_review", ports))).toBe(true)
    expect(admitted).toHaveLength(1)
  })

  test("does not admit a promoted continue again", async () => {
    const { store } = await openedStore()
    const { ports, admitted, calls, markPromoted, replaceCall } = harness(store, JSON.stringify({ kind: "continue" }))
    expect(await Effect.runPromise(reviewIdle("ses_review", ports))).toBe(true)
    markPromoted()
    replaceCall(() => {
      calls.push("wait")
      return Effect.succeed({ outcome: { type: "text" as const, text: JSON.stringify({ kind: "wait" }), tokens: 2 } })
    })
    expect(await Effect.runPromise(reviewIdle("ses_review", ports, settledGoal))).toBe(false)
    expect(admitted).toHaveLength(1)
    expect(calls).toHaveLength(2)
    const goal = await Effect.runPromise(store.read("ses_review"))
    expect(goal?.review?.decision).toBe("wait")
  })

  test("pause, wait, and complete each have one effect", async () => {
    const paused = await openedStore()
    const pause = harness(paused.store, JSON.stringify({ kind: "pause", reason: "needs a person" }))
    expect(await Effect.runPromise(reviewIdle("ses_review", pause.ports))).toBe(false)
    expect(pause.admitted).toHaveLength(0)
    expect((await Effect.runPromise(paused.store.read("ses_review")))?.status).toBe("paused")

    const waiting = await openedStore()
    const wait = harness(waiting.store, JSON.stringify({ kind: "wait", reason: "nothing to add" }))
    expect(await Effect.runPromise(reviewIdle("ses_review", wait.ports))).toBe(false)
    expect(wait.admitted).toHaveLength(0)
    expect((await Effect.runPromise(waiting.store.read("ses_review")))?.status).toBe("active")

    const done = await openedStore()
    const complete = harness(done.store, JSON.stringify({ kind: "propose_complete", evidence }))
    expect(await Effect.runPromise(reviewIdle("ses_review", complete.ports))).toBe(false)
    expect(complete.admitted).toHaveLength(0)
    expect((await Effect.runPromise(done.store.read("ses_review")))?.status).toBe("complete")
  })

  test("invalid evidence and an unreadable reply do not continue", async () => {
    const invalid = await openedStore()
    const evidencePorts = harness(invalid.store, JSON.stringify({ kind: "propose_complete", evidence: { summary: "no" } }))
    expect(await Effect.runPromise(reviewIdle("ses_review", evidencePorts.ports))).toBe(false)
    const invalidGoal = await Effect.runPromise(invalid.store.read("ses_review"))
    expect(invalidGoal?.status).toBe("active")
    expect(invalidGoal?.review).toMatchObject({ state: "decided", reason: "invalid-evidence" })

    const garbled = await openedStore()
    const text = harness(garbled.store, "not json")
    expect(await Effect.runPromise(reviewIdle("ses_review", text.ports))).toBe(false)
    expect((await Effect.runPromise(garbled.store.read("ses_review")))?.review?.reason).toBe("invalid-decision")
    expect(text.admitted).toHaveLength(0)
  })

  test("waits without a model call when the session model is unavailable", async () => {
    const { store } = await openedStore()
    const { ports, calls, admitted } = harness(store, JSON.stringify({ kind: "continue" }), { prepare: false })
    expect(await Effect.runPromise(reviewIdle("ses_review", ports))).toBe(false)
    expect(calls).toHaveLength(0)
    expect(admitted).toHaveLength(0)
    expect((await Effect.runPromise(store.read("ses_review")))?.review).toMatchObject({
      state: "decided",
      decision: "wait",
      reason: "model-unavailable",
    })
  })

  test("discards the review when the generation changes during the call", async () => {
    const { store } = await openedStore()
    const { ports, admitted, replaceCall } = harness(store, JSON.stringify({ kind: "continue" }))
    replaceCall(() =>
      Effect.gen(function* () {
        yield* store.edit("ses_review", "A different objective")
        return { outcome: { type: "text" as const, text: JSON.stringify({ kind: "continue" }), tokens: 4 } }
      }).pipe(Effect.orDie),
    )
    expect(await Effect.runPromise(reviewIdle("ses_review", ports))).toBe(false)
    expect(admitted).toHaveLength(0)
    const goal = await Effect.runPromise(store.read("ses_review"))
    expect(goal?.review?.state).toBe("discarded")
    expect(goal?.review?.reason).toBe("generation-changed")
    expect(goal?.usageKeys?.some((key) => key.startsWith("review:"))).toBe(true)
  })

  test("discards the review when it is interrupted", async () => {
    const { store } = await openedStore()
    const { ports, replaceCall } = harness(store, JSON.stringify({ kind: "continue" }))
    await Effect.runPromise(
      Effect.gen(function* () {
        const gate = yield* Deferred.make<void>()
        replaceCall(() =>
          Deferred.await(gate).pipe(
            Effect.as({ outcome: { type: "text" as const, text: JSON.stringify({ kind: "wait" }), tokens: 1 } }),
          ),
        )
        const fiber = yield* Effect.forkChild(reviewIdle("ses_review", ports))
        for (let attempt = 0; attempt < 20; attempt++) {
          const goal = yield* store.read("ses_review")
          if (goal?.review?.state === "started") break
          yield* Effect.sleep("10 millis")
        }
        yield* Fiber.interrupt(fiber)
      }),
    )
    expect((await Effect.runPromise(store.read("ses_review")))?.review).toMatchObject({
      state: "discarded",
      reason: "interrupted",
    })
    expect((await Effect.runPromise(store.read("ses_review")))?.status).toBe("active")
  })

  test("waits for a human after schedule or ambiguous work and reviews the next human chain", async () => {
    const scheduled = await openedStore()
    const schedule = harness(scheduled.store, JSON.stringify({ kind: "continue" }))
    expect(
      await Effect.runPromise(
        reviewIdle("ses_review", schedule.ports, { ambiguous: false, origin: { type: "schedule" } }),
      ),
    ).toBe(false)
    expect(schedule.calls).toHaveLength(0)
    expect(schedule.admitted).toHaveLength(0)
    expect((await Effect.runPromise(scheduled.store.read("ses_review")))?.review?.reason).toBe("waiting-human")
    expect(
      await Effect.runPromise(
        reviewIdle("ses_review", schedule.ports, { ambiguous: false, origin: { type: "human" } }),
      ),
    ).toBe(true)
    expect(schedule.calls).toHaveLength(1)
    expect(schedule.admitted[0]?.origin).toEqual({
      type: "goal",
      goalID: schedule.admitted[0]?.origin.goalID,
      decisionID: schedule.admitted[0]?.origin.decisionID,
      revision: schedule.admitted[0]?.origin.revision,
    })

    const mixed = await openedStore()
    const ambiguous = harness(mixed.store, JSON.stringify({ kind: "continue" }))
    expect(await Effect.runPromise(reviewIdle("ses_review", ambiguous.ports, { ambiguous: true }))).toBe(false)
    expect(ambiguous.calls).toHaveLength(0)
    expect((await Effect.runPromise(mixed.store.read("ses_review")))?.review?.reason).toBe("waiting-human")
  })

  test("discards the review when a human steer arrives during the call", async () => {
    const { store } = await openedStore()
    const { ports, admitted, calls, setHuman, replaceCall } = harness(store, JSON.stringify({ kind: "continue" }))
    replaceCall(() => {
      setHuman()
      calls.push("continue")
      return Effect.succeed({ outcome: { type: "text" as const, text: JSON.stringify({ kind: "continue" }), tokens: 6 } })
    })
    expect(await Effect.runPromise(reviewIdle("ses_review", ports))).toBe(true)
    expect(admitted).toHaveLength(0)
    const goal = await Effect.runPromise(store.read("ses_review"))
    expect(goal?.review).toMatchObject({ state: "discarded", reason: "human-input" })
    expect(goal?.usageKeys?.some((key) => key.startsWith("review:"))).toBe(true)
  })

  test("yields when a human queue is already ahead of the review", async () => {
    const { store } = await openedStore()
    const { ports, admitted, calls, setHuman } = harness(store, JSON.stringify({ kind: "continue" }))
    setHuman()
    expect(await Effect.runPromise(reviewIdle("ses_review", ports))).toBe(true)
    expect(calls).toHaveLength(0)
    expect(admitted).toHaveLength(0)
    expect((await Effect.runPromise(store.read("ses_review")))?.review).toBeUndefined()
  })

  test("drops an admitted continuation when the goal generation changes", async () => {
    const { store } = await openedStore()
    const { ports, disposed } = harness(store, JSON.stringify({ kind: "continue" }))
    expect(await Effect.runPromise(reviewIdle("ses_review", ports))).toBe(true)
    await Effect.runPromise(store.edit("ses_review", "A revised objective"))
    expect(await Effect.runPromise(reviewIdle("ses_review", ports))).toBe(false)
    expect(disposed).toHaveLength(1)
    expect((await Effect.runPromise(store.read("ses_review")))?.review).toMatchObject({
      state: "discarded",
      reason: "generation-changed",
    })
  })

  test("a child session does not read or review the parent goal", async () => {
    const { store } = await openedStore()
    const parent = await Effect.runPromise(store.read("ses_review"))
    expect(await Effect.runPromise(store.context("ses_child"))).toBeUndefined()
    const { ports, calls } = harness(store, JSON.stringify({ kind: "continue" }))
    expect(await Effect.runPromise(reviewIdle("ses_child", ports, { ambiguous: false, origin: { type: "schedule" } }))).toBe(false)
    expect(calls).toHaveLength(0)
    expect(await Effect.runPromise(store.read("ses_review"))).toEqual(parent)
  })

  test("limits the budget before calling the reviewer", async () => {
    let now = 1_700_000_000_000
    const home = await mkdtemp(join(tmpdir(), "positronic-goal-budget-"))
    const store = new GoalStore({ home, now: () => now })
    await Effect.runPromise(
      store.create({
        sessionID: "ses_review",
        projectKey: "demo",
        projectPath: "/tmp/demo",
        displayName: "Demo",
        objective: "Finish the capsule.",
      }),
    )
    await Effect.runPromise(store.setContinuation("ses_review", "on"))
    now += 1_800_000 + 1
    const { ports, calls, admitted } = harness(store, JSON.stringify({ kind: "continue" }))
    expect(await Effect.runPromise(reviewIdle("ses_review", ports))).toBe(false)
    expect(calls).toHaveLength(0)
    expect(admitted).toHaveLength(0)
    const goal = await Effect.runPromise(store.read("ses_review"))
    expect(goal?.status).toBe("budget_limited")
    expect(goal?.reason).toBe("maximum duration reached")
    expect(goal?.objective).toBe("Finish the capsule.")
  })

  test("pauses after continue turns that do not change evidence, files, or status", async () => {
    const home = await mkdtemp(join(tmpdir(), "positronic-goal-stall-"))
    const store = new GoalStore({ home, now: () => 1_700_000_000_000 })
    await Effect.runPromise(
      store.create({
        sessionID: "ses_review",
        projectKey: "demo",
        projectPath: "/tmp/demo",
        displayName: "Demo",
        objective: "Finish the capsule.",
        limits: { maxTurns: 75, maxDurationSeconds: 1800, maxTokens: 1_000_000, maxNoProgressTurns: 2, minProgressTokens: 50 },
      }),
    )
    await Effect.runPromise(store.setContinuation("ses_review", "on"))
    const { ports, calls, admitted, markPromoted } = harness(store, JSON.stringify({ kind: "continue" }))
    expect(await Effect.runPromise(reviewIdle("ses_review", ports, settledGoal))).toBe(true)
    markPromoted()
    expect(await Effect.runPromise(reviewIdle("ses_review", ports, settledGoal))).toBe(true)
    markPromoted()
    expect(await Effect.runPromise(reviewIdle("ses_review", ports, settledGoal))).toBe(false)
    expect(calls).toHaveLength(2)
    expect(admitted).toHaveLength(2)
    expect((await Effect.runPromise(store.read("ses_review")))?.status).toBe("paused")
    expect((await Effect.runPromise(store.read("ses_review")))?.reason).toBe("no-progress")
  })

  test("a changed observed file resets stagnation", async () => {
    const home = await mkdtemp(join(tmpdir(), "positronic-goal-files-"))
    const store = new GoalStore({ home, now: () => 1_700_000_000_000 })
    await Effect.runPromise(
      store.create({
        sessionID: "ses_review",
        projectKey: "demo",
        projectPath: "/tmp/demo",
        displayName: "Demo",
        objective: "Finish the capsule.",
        limits: { maxTurns: 75, maxDurationSeconds: 1800, maxTokens: 1_000_000, maxNoProgressTurns: 2, minProgressTokens: 50 },
      }),
    )
    await Effect.runPromise(store.setContinuation("ses_review", "on"))
    const box = harness(store, JSON.stringify({ kind: "continue" }))
    expect(await Effect.runPromise(reviewIdle("ses_review", box.ports, settledGoal))).toBe(true)
    box.markPromoted()
    box.setFiles(["/tmp/demo/src/example.ts"])
    expect(await Effect.runPromise(reviewIdle("ses_review", box.ports, settledGoal))).toBe(true)
    expect((await Effect.runPromise(store.read("ses_review")))?.status).toBe("active")
    expect(box.calls).toHaveLength(2)
  })

  test("startup recovery wakes one pending continuation and does not call the model", async () => {
    const { store } = await openedStore()
    const goal = await Effect.runPromise(store.read("ses_review"))
    await Effect.runPromise(
      store.saveReview("ses_review", {
        decisionID: "goaldecpending",
        goalID: goal!.id,
        revision: goal!.revision,
        state: "admitted",
        decision: "continue",
      }),
    )
    const { ports, calls } = harness(store, JSON.stringify({ kind: "continue" }))
    const woken: string[] = []
    await Effect.runPromise(
      recoverStoredReviews(["ses_review"], ports, (sessionID) =>
        Effect.sync(() => {
          woken.push(sessionID)
        }),
      ),
    )
    expect(calls).toHaveLength(0)
    expect(woken).toEqual(["ses_review"])
  })

  test("recovers a started review once and does not call the model again", async () => {
    const { store } = await openedStore()
    const { ports, calls } = harness(store, JSON.stringify({ kind: "continue" }))
    await Effect.runPromise(
      store.saveReview("ses_review", {
        decisionID: "goaldecstarted",
        goalID: (await Effect.runPromise(store.read("ses_review")))!.id,
        revision: (await Effect.runPromise(store.read("ses_review")))!.revision,
        state: "started",
      }),
    )
    expect(await Effect.runPromise(recoverReview("ses_review", ports))).toBe(false)
    expect(calls).toHaveLength(0)
    expect((await Effect.runPromise(store.read("ses_review")))?.review?.state).toBe("uncertain")
  })

  test("accounts review usage once when the crash left a started receipt", async () => {
    const { store } = await openedStore()
    const goal = await Effect.runPromise(store.read("ses_review"))
    await Effect.runPromise(store.recordUsage("ses_review", { turns: 1, tokens: 9, operationID: "goaldecused", kind: "review" }))
    await Effect.runPromise(
      store.saveReview("ses_review", {
        decisionID: "goaldecused",
        goalID: goal!.id,
        revision: goal!.revision,
        state: "started",
        usage: { turns: 1, tokens: 9, operationID: "goaldecused", kind: "review" },
      }),
    )
    const { ports, calls } = harness(store, JSON.stringify({ kind: "continue" }))
    const before = await Effect.runPromise(store.read("ses_review"))
    expect(await Effect.runPromise(recoverReview("ses_review", ports))).toBe(false)
    expect(await Effect.runPromise(recoverReview("ses_review", ports))).toBe(false)
    const after = await Effect.runPromise(store.read("ses_review"))
    expect(calls).toHaveLength(0)
    expect(after?.progress.tokens).toBe(before?.progress.tokens)
    expect(after?.usageKeys?.filter((key) => key === "review:goaldecused")).toHaveLength(1)
    expect(after?.review?.state).toBe("uncertain")
  })

  test("recovers the usage saved in a started receipt when accounting did not finish", async () => {
    const { store } = await openedStore()
    const goal = await Effect.runPromise(store.read("ses_review"))
    await Effect.runPromise(
      store.saveReview("ses_review", {
        decisionID: "goaldecpendingusage",
        goalID: goal!.id,
        revision: goal!.revision,
        state: "started",
        usage: { turns: 1, tokens: 9, operationID: "goaldecpendingusage", kind: "review" },
      }),
    )
    const { ports } = harness(store, JSON.stringify({ kind: "continue" }))

    expect(await Effect.runPromise(recoverReview("ses_review", ports))).toBe(false)
    expect(await Effect.runPromise(recoverReview("ses_review", ports))).toBe(false)

    const recovered = await Effect.runPromise(store.read("ses_review"))
    expect(recovered?.progress.tokens).toBe(9)
    expect(recovered?.usageKeys?.filter((key) => key === "review:goaldecpendingusage")).toHaveLength(1)
    expect(recovered?.review?.state).toBe("uncertain")
  })

  test("readmits one decided continue and wakes one pending admission", async () => {
    const { store } = await openedStore()
    const goal = await Effect.runPromise(store.read("ses_review"))
    const decided = harness(store, JSON.stringify({ kind: "continue" }))
    await Effect.runPromise(
      store.saveReview("ses_review", {
        decisionID: "goaldecagain",
        goalID: goal!.id,
        revision: goal!.revision,
        state: "decided",
        decision: "continue",
      }),
    )
    expect(await Effect.runPromise(recoverReview("ses_review", decided.ports))).toBe(true)
    expect(decided.calls).toHaveLength(0)
    expect(decided.admitted).toHaveLength(1)
    expect(decided.wakes).toHaveLength(0)
    const pending = harness(store, JSON.stringify({ kind: "continue" }))
    pending.admitted.push(decided.admitted[0]!)
    expect(await Effect.runPromise(recoverReview("ses_review", pending.ports))).toBe(true)
    expect(pending.admitted).toHaveLength(1)
    expect(pending.wakes).toEqual(["ses_review"])
    expect(pending.calls).toHaveLength(0)
  })

  test("does not replay a promoted continuation that may have called a tool", async () => {
    const { store } = await openedStore()
    const { ports, admitted, calls, markPromoted } = harness(store, JSON.stringify({ kind: "continue" }))
    expect(await Effect.runPromise(reviewIdle("ses_review", ports))).toBe(true)
    markPromoted()
    const tools = { calls: 1 }
    expect(await Effect.runPromise(recoverReview("ses_review", ports))).toBe(false)
    expect(tools.calls).toBe(1)
    expect(calls).toHaveLength(1)
    expect(admitted).toHaveLength(1)
    expect((await Effect.runPromise(store.read("ses_review")))?.review?.state).toBe("uncertain")
  })

  test("turning continuation off keeps the objective, balance, and receipt", async () => {
    const { store } = await openedStore()
    const { ports, admitted, replaceCall } = harness(store, JSON.stringify({ kind: "continue" }))
    replaceCall(() =>
      Effect.gen(function* () {
        yield* store.setContinuation("ses_review", "off")
        return { outcome: { type: "text" as const, text: JSON.stringify({ kind: "continue" }), tokens: 6 } }
      }).pipe(Effect.orDie),
    )
    expect(await Effect.runPromise(reviewIdle("ses_review", ports))).toBe(false)
    expect(admitted).toHaveLength(0)
    const goal = await Effect.runPromise(store.read("ses_review"))
    expect(goal?.continuation).toBe("off")
    expect(goal?.objective).toBe("Finish the capsule.")
    expect(goal?.progress.tokens).toBe(6)
    expect(goal?.review?.state).toBe("discarded")
  })

  test("asks the model with no tools", () => {
    const model = Model.make({ id: "fake-model", provider: "fake", route: OpenAIChat.route })
    const request = reviewRequest(model, "Finish the capsule.", "user: start")
    expect(request.tools).toEqual([])
    expect(request.toolChoice?.type).toBe("none")
    expect(request.generation?.maxTokens).toBe(1024)
  })
})
