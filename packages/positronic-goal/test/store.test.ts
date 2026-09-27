import { describe, expect, test } from "bun:test"
import { mkdtemp } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { Effect } from "effect"
import { GoalStore } from "../src/store"

const evidence = {
  summary: "Implemented and verified the requested change.",
  criteria: [{ criterion: "tests pass", evidence: "bun test packages/positronic-goal/test" }],
  checks: [{ name: "unit tests", status: "passed" as const }],
  changedFiles: ["src/example.ts"],
}

async function store() {
  const home = await mkdtemp(join(tmpdir(), "positronic-goal-store-"))
  return new GoalStore({ home, now: () => 1_700_000_000_000 })
}

async function create(store: GoalStore, sessionID = "session-1") {
  return Effect.runPromise(
    store.create({
      sessionID,
      projectKey: "project-key",
      projectPath: "/tmp/Projects/example",
      displayName: "Example",
      objective: "Ship the goal package",
    }),
  )
}

describe("GoalStore", () => {
  test("persists an active goal in a session shard", async () => {
    const goalStore = await store()
    const created = await create(goalStore)
    const restored = await Effect.runPromise(goalStore.read("session-1"))

    expect(created.status).toBe("active")
    expect(restored).toEqual(created)
  })

  test("allows only one non-terminal goal per session", async () => {
    const goalStore = await store()
    await create(goalStore)

    await expect(create(goalStore)).rejects.toMatchObject({ reason: "active-goal-exists" })
  })

  test("rejects invalid limit overrides before persisting a shard", async () => {
    const goalStore = await store()
    await expect(
      Effect.runPromise(
        goalStore.create({
          sessionID: "session-1",
          projectKey: "project-key",
          projectPath: "/tmp/Projects/example",
          displayName: "Example",
          objective: "Ship the goal package",
          limits: { maxTurns: 0 },
        }),
      ),
    ).rejects.toMatchObject({ reason: "invalid-input" })
    expect(await Effect.runPromise(goalStore.read("session-1"))).toBeUndefined()
  })

  test("serializes concurrent creates for the same session", async () => {
    const goalStore = await store()
    const results = await Promise.allSettled([create(goalStore), create(goalStore)])

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1)
    const rejected = results.find((result) => result.status === "rejected")
    expect(rejected?.reason).toMatchObject({
      reason: "active-goal-exists",
    })
  })

  test("serializes concurrent creates from independent store instances", async () => {
    const home = await mkdtemp(join(tmpdir(), "positronic-goal-store-"))
    const first = new GoalStore({ home })
    const second = new GoalStore({ home })
    const results = await Promise.allSettled([create(first), create(second)])
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1)
    expect(await Effect.runPromise(first.read("session-1"))).toBeDefined()
  })

  test("pauses and resumes a goal", async () => {
    const goalStore = await store()
    await create(goalStore)

    expect((await Effect.runPromise(goalStore.pause("session-1", "operator request"))).status).toBe("paused")
    expect((await Effect.runPromise(goalStore.resume("session-1"))).status).toBe("active")
  })

  test("requires structured evidence before completion", async () => {
    const goalStore = await store()
    await create(goalStore)

    await expect(Effect.runPromise(goalStore.complete("session-1", {} as never))).rejects.toMatchObject({
      reason: "evidence-required",
    })
    await expect(
      Effect.runPromise(
        goalStore.complete("session-1", {
          ...evidence,
          criteria: [{ criterion: "tests pass", evidence: "   " }],
        }),
      ),
    ).rejects.toMatchObject({ reason: "evidence-required" })
    const completed = await Effect.runPromise(goalStore.complete("session-1", evidence))
    expect(completed.status).toBe("complete")
    expect(completed.evidence).toEqual(evidence)
  })

  test("updates turn and token ceilings without resetting usage", async () => {
    const goalStore = await store()
    await create(goalStore)
    await Effect.runPromise(goalStore.recordUsage("session-1", { turns: 2, tokens: 150 }))

    const updated = await Effect.runPromise(
      goalStore.updateLimits("session-1", { maxTurns: 10, maxTokens: 500 }),
    )
    expect(updated).toMatchObject({
      status: "active",
      progress: { turns: 2, tokens: 150 },
      limits: { maxTurns: 10, maxTokens: 500 },
    })
    expect(updated.limits.maxDurationSeconds).toBeGreaterThan(0)
  })

  test("edits the task and its budget atomically while retaining usage", async () => {
    const goalStore = await store()
    await create(goalStore)
    await Effect.runPromise(goalStore.recordUsage("session-1", { turns: 2, tokens: 150 }))
    const before = await Effect.runPromise(goalStore.read("session-1"))

    await expect(
      Effect.runPromise(goalStore.edit("session-1", "New task", { maxTurns: 0, maxTokens: 500 })),
    ).rejects.toMatchObject({ reason: "invalid-input" })
    expect(await Effect.runPromise(goalStore.read("session-1"))).toEqual(before)

    const edited = await Effect.runPromise(
      goalStore.edit("session-1", "New task", { maxTurns: 5, maxTokens: 100 }),
    )
    expect(edited).toMatchObject({
      objective: "New task",
      status: "budget_limited",
      reason: "maximum tokens reached",
      progress: { turns: 2, tokens: 150 },
      limits: { maxTurns: 5, maxTokens: 100 },
    })
    expect(await Effect.runPromise(goalStore.read("session-1"))).toEqual(edited)
  })

  test("lowering an active limit below current usage immediately limits the goal", async () => {
    const goalStore = await store()
    await create(goalStore)
    await Effect.runPromise(goalStore.recordUsage("session-1", { turns: 2, tokens: 150 }))

    const updated = await Effect.runPromise(
      goalStore.updateLimits("session-1", { maxTurns: 1, maxTokens: 500 }),
    )
    expect(updated).toMatchObject({ status: "budget_limited", reason: "maximum turns reached" })
    expect(updated.progress).toMatchObject({ turns: 2, tokens: 150 })
  })

  test("a budget-limited goal cannot resume until reached ceilings are raised", async () => {
    const goalStore = await store()
    await Effect.runPromise(
      goalStore.create({
        sessionID: "session-1",
        projectKey: "project-key",
        projectPath: "/tmp/Projects/example",
        displayName: "Example",
        objective: "Ship the goal package",
        limits: { maxTurns: 1, maxTokens: 100 },
      }),
    )
    await Effect.runPromise(goalStore.recordUsage("session-1", { turns: 1, tokens: 50 }))

    await expect(Effect.runPromise(goalStore.resume("session-1"))).rejects.toMatchObject({
      reason: "invalid-transition",
      message: "cannot resume: raise the maximum turn limit before resuming",
    })
    await Effect.runPromise(goalStore.updateLimits("session-1", { maxTurns: 3, maxTokens: 100 }))
    expect((await Effect.runPromise(goalStore.resume("session-1"))).status).toBe("active")
  })

  test("rejects zero, fractional and unsafe limit updates", async () => {
    const goalStore = await store()
    await create(goalStore)
    for (const limits of [
      { maxTurns: 0, maxTokens: 500 },
      { maxTurns: 2.5, maxTokens: 500 },
      { maxTurns: 5, maxTokens: Number.MAX_SAFE_INTEGER + 1 },
    ]) {
      await expect(Effect.runPromise(goalStore.updateLimits("session-1", limits))).rejects.toMatchObject({
        reason: "invalid-input",
      })
    }
  })

  test("blocks a goal only with a concrete reason", async () => {
    const goalStore = await store()
    await create(goalStore)

    await expect(Effect.runPromise(goalStore.block("session-1", "  "))).rejects.toMatchObject({
      reason: "invalid-input",
    })
    const blocked = await Effect.runPromise(goalStore.block("session-1", "waiting for operator credentials"))
    expect(blocked).toMatchObject({ status: "blocked", reason: "waiting for operator credentials" })
  })

  test("reports an empty block reason even when the goal is not active", async () => {
    const goalStore = await store()
    await create(goalStore)
    await Effect.runPromise(goalStore.pause("session-1", "operator handoff"))

    // Operators should not have to resume a paused goal just to find
    // out their block reason was empty.
    await expect(Effect.runPromise(goalStore.block("session-1", "   "))).rejects.toMatchObject({
      reason: "invalid-input",
    })
  })

  test("limits an active goal when its turn budget is reached", async () => {
    const goalStore = await store()
    await Effect.runPromise(
      goalStore.create({
        sessionID: "session-1",
        projectKey: "project-key",
        projectPath: "/tmp/Projects/example",
        displayName: "Example",
        objective: "Ship the goal package",
        limits: { maxTurns: 1 },
      }),
    )

    const limited = await Effect.runPromise(
      goalStore.recordUsage("session-1", { turns: 1, tokens: 10 }),
    )
    expect(limited).toMatchObject({ status: "budget_limited", reason: "maximum turns reached" })
  })

  test("limits an active goal when its token budget is reached", async () => {
    const goalStore = await store()
    await Effect.runPromise(goalStore.create({
      sessionID: "session-1",
      projectKey: "project-key",
      projectPath: "/tmp/Projects/example",
      displayName: "Example",
      objective: "Ship the goal package",
      limits: { maxTokens: 100 },
    }))

    const limited = await Effect.runPromise(goalStore.recordUsage("session-1", { turns: 1, tokens: 100 }))
    expect(limited).toMatchObject({ status: "budget_limited", reason: "maximum tokens reached" })
  })

  test("starts a fresh duration window when a timed-out goal is resumed", async () => {
    let now = 1_700_000_000_000
    const home = await mkdtemp(join(tmpdir(), "positronic-goal-store-"))
    const goalStore = new GoalStore({ home, now: () => now })
    const created = await Effect.runPromise(goalStore.create({
      sessionID: "session-1",
      projectKey: "project-key",
      projectPath: "/tmp/Projects/example",
      displayName: "Example",
      objective: "Ship the goal package",
      limits: { maxDurationSeconds: 30 },
    }))
    now += 31_000
    const limited = await Effect.runPromise(goalStore.recordUsage("session-1", { turns: 1, tokens: 10 }))
    expect(limited).toMatchObject({ status: "budget_limited", reason: "maximum duration reached" })

    const resumed = await Effect.runPromise(goalStore.resume("session-1"))
    expect(resumed.createdAt).toBe(created.createdAt)
    expect(resumed.runStartedAt).toBe(now)
    now += 1_000
    const continued = await Effect.runPromise(goalStore.recordUsage("session-1", { turns: 1, tokens: 10 }))
    expect(continued.status).toBe("active")
  })

  test("does not stop useful short tool steps before the approved budget is spent", async () => {
    const goalStore = await store()
    await create(goalStore)

    for (let step = 1; step <= 4; step++) {
      const updated = await Effect.runPromise(goalStore.recordUsage("session-1", { turns: 1, tokens: 17_000 }))
      expect(updated).toMatchObject({
        status: "active",
        progress: { turns: step, tokens: step * 17_000, noProgressTurns: 0 },
      })
    }
  })

  test("resumes a legacy no-progress-limited goal without retaining its stale counter", async () => {
    const home = await mkdtemp(join(tmpdir(), "positronic-goal-store-"))
    const goalStore = new GoalStore({ home, now: () => 1_700_000_000_000 })
    const created = await create(goalStore)
    const path = join(home, "goals", "session-1.json")
    await Bun.write(path, JSON.stringify({
      ...created,
      runStartedAt: undefined,
      status: "budget_limited",
      reason: "no progress threshold reached",
      progress: { turns: 4, tokens: 68_161, noProgressTurns: 2 },
    }))

    const resumed = await Effect.runPromise(goalStore.resume("session-1"))
    expect(resumed).toMatchObject({ status: "active", progress: { turns: 4, tokens: 68_161, noProgressTurns: 0 } })
    const updated = await Effect.runPromise(goalStore.recordUsage("session-1", { turns: 1, tokens: 17_000 }))
    expect(updated).toMatchObject({ status: "active", progress: { turns: 5, noProgressTurns: 0 } })
  })

  test("omits paused goals from system context and bounds active objectives", async () => {
    const goalStore = await store()
    await Effect.runPromise(
      goalStore.create({
        sessionID: "session-1",
        projectKey: "project-key",
        projectPath: "/tmp/Projects/example",
        displayName: "Example",
        objective: "x".repeat(3000),
      }),
    )

    const active = await Effect.runPromise(goalStore.context("session-1"))
    expect(active).toContain("<positronic_active_goal>")
    expect(active).toContain("...")
    await Effect.runPromise(goalStore.pause("session-1"))
    expect(await Effect.runPromise(goalStore.context("session-1"))).toBeUndefined()
  })

  test("clears a goal shard", async () => {
    const goalStore = await store()
    await create(goalStore)

    expect(await Effect.runPromise(goalStore.clear("session-1"))).toBe(true)
    expect(await Effect.runPromise(goalStore.read("session-1"))).toBeUndefined()
  })
})
