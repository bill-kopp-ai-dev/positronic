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
      goalStore.recordUsage("session-1", { turns: 1, tokens: 10, outputTokens: 60 }),
    )
    expect(limited).toMatchObject({ status: "budget_limited", reason: "maximum turns reached" })
  })

  test("limits an active goal after consecutive low-progress turns", async () => {
    const goalStore = await store()
    await create(goalStore)

    await Effect.runPromise(goalStore.recordUsage("session-1", { turns: 1, tokens: 10, outputTokens: 0 }))
    const limited = await Effect.runPromise(
      goalStore.recordUsage("session-1", { turns: 1, tokens: 10, outputTokens: 0 }),
    )
    expect(limited).toMatchObject({ status: "budget_limited", reason: "no progress threshold reached" })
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
