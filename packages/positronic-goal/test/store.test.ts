import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, rm, utimes, writeFile } from "node:fs/promises"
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

  test("does not steal an old lock held by a live process", async () => {
    const home = await mkdtemp(join(tmpdir(), "positronic-goal-live-lock-"))
    const directory = join(home, "goals")
    const path = join(directory, "session-1.json.lock")
    await mkdir(directory)
    await writeFile(path, `${process.pid}\n`)
    const old = new Date(Date.now() - 120_000)
    await utimes(path, old, old)
    const goalStore = new GoalStore({ home })
    const pending = create(goalStore)
    expect(await Promise.race([pending.then(() => "created"), Bun.sleep(100).then(() => "waiting")])).toBe("waiting")
    expect(await readFile(path, "utf8")).toBe(`${process.pid}\n`)
    await rm(path)
    expect((await pending).status).toBe("active")
  })

  test("recovers a legacy lock only after its owner has exited", async () => {
    const home = await mkdtemp(join(tmpdir(), "positronic-goal-dead-lock-"))
    const directory = join(home, "goals")
    const exited = Bun.spawn({ cmd: [process.execPath, "-e", ""], stdout: "ignore", stderr: "ignore" })
    await exited.exited
    await mkdir(directory)
    await writeFile(join(directory, "session-1.json.lock"), `${exited.pid}\n`)
    expect((await create(new GoalStore({ home }))).status).toBe("active")
  })

  test("serializes goal creation across separate processes", async () => {
    const home = await mkdtemp(join(tmpdir(), "positronic-goal-process-lock-"))
    const script = `import { GoalStore } from "./src/store"; import { Effect } from "effect";
      const store = new GoalStore({ home: process.argv[1] });
      await Effect.runPromise(store.create({sessionID:"session-1", projectKey:"key", projectPath:"/tmp/project", displayName:"Project", objective:"work"}));`
    const run = () => Bun.spawn({ cmd: [process.execPath, "-e", script, home], cwd: join(import.meta.dir, ".."), stdout: "ignore", stderr: "ignore" })
    const first = run()
    const second = run()
    const exits = await Promise.all([first.exited, second.exited])
    expect(exits.toSorted()).toEqual([0, 1])
    expect((await Effect.runPromise(new GoalStore({ home }).read("session-1")))?.status).toBe("active")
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

  test("reads a v1 shard as revision 1 with continuation off", async () => {
    const home = await mkdtemp(join(tmpdir(), "positronic-goal-store-"))
    const goalStore = new GoalStore({ home, now: () => 1_700_000_000_000 })
    const created = await create(goalStore)
    const path = join(home, "goals", "session-1.json")
    const { revision: _revision, continuation: _continuation, review: _review, ...v1 } = created
    await Bun.write(path, JSON.stringify(v1))

    const restored = await Effect.runPromise(goalStore.read("session-1"))
    expect(restored).toMatchObject({ revision: 1, continuation: "off", id: created.id })
    expect(restored?.review).toBeUndefined()
  })

  test("increments revision on lifecycle writes and keeps continuation across resume", async () => {
    const goalStore = await store()
    const created = await create(goalStore)
    expect(created).toMatchObject({ revision: 1, continuation: "off" })

    const opted = await Effect.runPromise(goalStore.setContinuation("session-1", "on"))
    expect(opted).toMatchObject({ revision: 2, continuation: "on" })
    const same = await Effect.runPromise(goalStore.setContinuation("session-1", "on"))
    expect(same.revision).toBe(2)

    const paused = await Effect.runPromise(goalStore.pause("session-1", "operator request"))
    expect(paused).toMatchObject({ revision: 3, continuation: "on", status: "paused" })
    const resumed = await Effect.runPromise(goalStore.resume("session-1"))
    expect(resumed).toMatchObject({ revision: 4, continuation: "on", status: "active" })

    const blocked = await Effect.runPromise(goalStore.block("session-1", "external window"))
    expect(blocked.revision).toBe(5)
    await Effect.runPromise(goalStore.resume("session-1"))
    const used = await Effect.runPromise(goalStore.recordUsage("session-1", { turns: 1, tokens: 10 }))
    expect(used.revision).toBe(6)
    const limited = await Effect.runPromise(goalStore.updateLimits("session-1", { maxTurns: 1, maxTokens: 10 }))
    expect(limited).toMatchObject({ revision: 7, status: "budget_limited", continuation: "on" })
    await Effect.runPromise(goalStore.updateLimits("session-1", { maxTurns: 10, maxTokens: 1000 }))
    await Effect.runPromise(goalStore.resume("session-1"))
    const edited = await Effect.runPromise(goalStore.edit("session-1", "Ship the verified package"))
    expect(edited.revision).toBe(10)
    const completed = await Effect.runPromise(goalStore.complete("session-1", evidence))
    expect(completed).toMatchObject({ revision: 11, continuation: "on", status: "complete" })
  })

  test("reconciles one decision only for the current goal revision", async () => {
    const goalStore = await store()
    const created = await create(goalStore)
    const decision = {
      kind: "continue" as const,
      decisionID: "decision-1",
      goalID: created.id,
      revision: created.revision,
      reason: "objective still open",
    }

    const first = await Effect.runPromise(goalStore.recordDecision("session-1", decision))
    const second = await Effect.runPromise(goalStore.recordDecision("session-1", decision))
    expect(second).toEqual(first)
    expect(first).toMatchObject({ state: "decided", decision: "continue", decisionID: "decision-1" })

    await expect(
      Effect.runPromise(goalStore.recordDecision("session-1", { ...decision, reason: "different" })),
    ).rejects.toMatchObject({ reason: "invalid-input" })
    await expect(
      Effect.runPromise(goalStore.recordDecision("session-1", { kind: "continue" })),
    ).rejects.toMatchObject({ reason: "invalid-input", message: "invalid goal decision" })
    await expect(
      Effect.runPromise(
        goalStore.recordDecision("session-1", {
          kind: "propose_complete",
          decisionID: "decision-2",
          goalID: created.id,
          revision: created.revision,
          evidence: { summary: "no" },
        }),
      ),
    ).rejects.toMatchObject({ reason: "invalid-input" })

    await Effect.runPromise(goalStore.pause("session-1", "operator request"))
    await expect(
      Effect.runPromise(goalStore.recordDecision("session-1", decision)),
    ).rejects.toMatchObject({ reason: "invalid-transition", message: "decision revision is not current" })

    const current = await Effect.runPromise(goalStore.read("session-1"))
    const proposed = await Effect.runPromise(
      goalStore.recordDecision("session-1", {
        kind: "propose_complete",
        decisionID: "decision-3",
        goalID: created.id,
        revision: current?.revision,
        evidence,
      }),
    )
    expect(proposed).toMatchObject({ state: "decided", decision: "propose_complete", evidence })
    expect(JSON.stringify(proposed)).not.toContain("prompt")
    expect((await Effect.runPromise(goalStore.read("session-1")))?.status).toBe("paused")
  })

  test("counts one V2 operation once and keeps review usage apart", async () => {
    const goalStore = await store()
    await create(goalStore)
    const first = await Effect.runPromise(
      goalStore.recordUsage("session-1", { turns: 1, tokens: 40, operationID: "msg_step", kind: "execution" }),
    )
    const again = await Effect.runPromise(
      goalStore.recordUsage("session-1", { turns: 1, tokens: 40, operationID: "msg_step", kind: "execution" }),
    )
    expect(again.progress).toEqual(first.progress)
    expect(again.updatedAt).toBe(first.updatedAt)
    expect(again.usageKeys).toEqual(["execution:msg_step"])

    const review = await Effect.runPromise(
      goalStore.recordUsage("session-1", { turns: 1, tokens: 7, operationID: "msg_step", kind: "review" }),
    )
    expect(review.progress).toEqual({ turns: 2, tokens: 47, noProgressTurns: 0 })
    const legacy = await Effect.runPromise(goalStore.recordUsage("session-1", { turns: 1, tokens: 3 }))
    expect(legacy.progress.tokens).toBe(50)
    expect(legacy.revision).toBe(1)
  })

  test("advances one review receipt and keeps an in-flight review", async () => {
    const goalStore = await store()
    const created = await create(goalStore)
    const started = {
      decisionID: "decision-review",
      goalID: created.id,
      revision: created.revision,
      state: "started" as const,
    }
    const first = await Effect.runPromise(goalStore.saveReview("session-1", started))
    const again = await Effect.runPromise(goalStore.saveReview("session-1", started))
    expect(again).toEqual(first)
    const decided = await Effect.runPromise(
      goalStore.saveReview("session-1", { ...started, state: "decided", decision: "continue", reason: "still open" }),
    )
    expect(decided.state).toBe("decided")
    await expect(
      Effect.runPromise(
        goalStore.saveReview("session-1", { ...started, state: "decided", decision: "pause", reason: "other" }),
      ),
    ).rejects.toMatchObject({ reason: "invalid-input" })
    await Effect.runPromise(
      goalStore.saveReview("session-1", { ...decided, state: "admitted", messageIDs: ["msg_decision-review"] }),
    )
    await expect(
      Effect.runPromise(
        goalStore.saveReview("session-1", {
          decisionID: "decision-other",
          goalID: created.id,
          revision: created.revision,
          state: "started",
        }),
      ),
    ).rejects.toMatchObject({ reason: "invalid-transition" })
  })

  test("one of two concurrent resumes wins and the other sees the active goal", async () => {
    const goalStore = await store()
    await create(goalStore)
    await Effect.runPromise(goalStore.pause("session-1", "hold"))
    const resumed = await Promise.allSettled([
      Effect.runPromise(goalStore.resume("session-1")),
      Effect.runPromise(goalStore.resume("session-1")),
    ])
    const fulfilled = resumed.filter((result) => result.status === "fulfilled")
    const rejected = resumed.filter((result) => result.status === "rejected")
    expect(fulfilled).toHaveLength(1)
    expect(rejected).toHaveLength(1)
    expect((await Effect.runPromise(goalStore.read("session-1")))?.status).toBe("active")
  })

  test("a new stall baseline resets the unchanged count", async () => {
    const goalStore = await store()
    await create(goalStore)
    await Effect.runPromise(goalStore.noteStall("session-1", "a", false))
    await Effect.runPromise(goalStore.noteStall("session-1", "a", true))
    const reset = await Effect.runPromise(goalStore.noteStall("session-1", "b", false))
    expect(reset.stall).toEqual({ stamp: "b", turns: 0 })
    expect(reset.revision).toBe(1)
    expect(await Effect.runPromise(goalStore.listSessionIDs())).toEqual(["session-1"])
  })

  test("clears a goal shard", async () => {
    const goalStore = await store()
    await create(goalStore)

    expect(await Effect.runPromise(goalStore.clear("session-1"))).toBe(true)
    expect(await Effect.runPromise(goalStore.read("session-1"))).toBeUndefined()
  })
})
