import { describe, expect, test } from "bun:test"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { GoalStore } from "@positronic/goal/store"
import { Deferred, Effect, Fiber } from "effect"
import { Model } from "@opencode-ai/llm"
import * as OpenAIChat from "@opencode-ai/llm/protocols/openai-chat"
import { reviewIdle, type AdmissionState, type ReviewAdmission, type ReviewPorts } from "../../src/positronic/goal-review"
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
  }
}

describe("goal review", () => {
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
    expect(await Effect.runPromise(reviewIdle("ses_review", ports))).toBe(false)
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

  test("leaves a started receipt when the review is interrupted", async () => {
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
    expect((await Effect.runPromise(store.read("ses_review")))?.review?.state).toBe("started")
  })

  test("asks the model with no tools", () => {
    const model = Model.make({ id: "fake-model", provider: "fake", route: OpenAIChat.route })
    const request = reviewRequest(model, "Finish the capsule.", "user: start")
    expect(request.tools).toEqual([])
    expect(request.toolChoice?.type).toBe("none")
    expect(request.generation?.maxTokens).toBe(1024)
  })
})
