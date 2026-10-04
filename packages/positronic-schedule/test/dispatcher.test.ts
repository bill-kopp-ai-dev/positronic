import { describe, expect, test } from "bun:test"
import { mkdtemp, readFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import { makeDispatcher } from "../src/dispatcher"
import { ScheduleStore } from "../src/store"

async function setup(now = 1_700_000_000_000) {
  const home = await mkdtemp(join(tmpdir(), "positronic-schedule-dispatcher-"))
  return { home, dispatcher: makeDispatcher({ home, now: () => now, trigger: () => Effect.succeed({ status: "succeeded" }) }), store: new ScheduleStore({ home, now: () => now }) }
}

describe("ScheduleDispatcher", () => {
  test("tick() returns an empty list when nothing is due", async () => {
    const { dispatcher } = await setup()
    const outcomes = await Effect.runPromise(dispatcher.tick())
    expect(outcomes).toEqual([])
  })

  test("tick() dispatches every due schedule and records terminal runs", async () => {
    const { dispatcher, store, home } = await setup()
    const created = await Effect.runPromise(
      store.create({
        name: "deploy-poll",
        kind: "once",
        runAt: 1_700_000_001_000,
        trigger: "notify_only",
        prompt: "Check the release.",
      }),
    )
    const outcomes = await Effect.runPromise(dispatcher.tick(1_700_000_001_000))
    expect(outcomes).toHaveLength(1)
    expect(outcomes[0]).toMatchObject({
      scheduleID: created.schedule.id,
      scheduleName: "deploy-poll",
      status: "succeeded",
      runID: expect.any(String) as string,
    })

    const history = await Effect.runPromise(store.history(created.schedule.id))
    expect(history).toHaveLength(1)
    expect(history[0]?.status).toBe("succeeded")

    const markdown = await readFile(join(home, "schedules", "deploy-poll.md"), "utf8")
    expect(markdown).toContain("enabled: true")
  })

  test("runOne() returns skipped when the schedule is not due yet", async () => {
    const { dispatcher, store } = await setup()
    const created = await Effect.runPromise(
      store.create({
        name: "future-poll",
        kind: "once",
        runAt: 1_700_000_010_000,
        trigger: "notify_only",
        prompt: "Future event.",
      }),
    )
    const outcome = await Effect.runPromise(dispatcher.runOne(created.schedule.id))
    expect(outcome.status).toBe("not-due")
  })

  test("runOne() returns skipped with detail when the schedule is unknown", async () => {
    const { dispatcher } = await setup()
    const outcome = await Effect.runPromise(dispatcher.runOne("nonexistent"))
    expect(outcome).toMatchObject({
      scheduleID: "nonexistent",
      status: "skipped",
      detail: "schedule not found",
    })
  })

  test("tick() processes multiple due schedules", async () => {
    const { dispatcher, store } = await setup(1_700_000_000_000)
    await Effect.runPromise(
      store.create({
        name: "first",
        kind: "interval",
        intervalMs: 60_000,
        trigger: "notify_only",
        prompt: "First poll.",
      }),
    )
    await Effect.runPromise(
      store.create({
        name: "second",
        kind: "interval",
        intervalMs: 60_000,
        trigger: "notify_only",
        prompt: "Second poll.",
      }),
    )

    const outcomes = await Effect.runPromise(dispatcher.tick(1_700_000_060_000))
    expect(outcomes).toHaveLength(2)
    expect(outcomes.map((o) => o.scheduleName).toSorted()).toEqual(["first", "second"])
    expect(outcomes.every((o) => o.status === "succeeded")).toBe(true)
  })

  test("recovers a failed once delivery with the same run ID", async () => {
    const { home, store } = await setup()
    const created = await Effect.runPromise(store.create({
      name: "recover-once",
      kind: "once",
      runAt: 1_700_000_001_000,
      trigger: "wake_session",
      sessionID: "ses_123",
      prompt: "Send the report.",
    }))
    const attempted: string[] = []
    let current = 1_700_000_001_000
    const dispatcher = makeDispatcher({
      home,
      now: () => current,
      trigger: (_schedule, run) => Effect.sync(() => {
        attempted.push(run.id)
        if (attempted.length === 1) throw new Error("provider unavailable")
        return { status: "succeeded" as const }
      }),
    })
    const first = await Effect.runPromise(dispatcher.tick())
    expect(first[0]?.status).toBe("failed")
    expect((await Effect.runPromise(store.history(created.schedule.id)))[0]?.status).toBe("running")
    expect((await Effect.runPromise(dispatcher.tick()))[0]?.status).toBe("not-due")
    current += 30_000
    const second = await Effect.runPromise(dispatcher.tick())
    expect(second[0]?.status).toBe("succeeded")
    const runID = first[0]?.runID
    if (!runID) throw new Error("claimed run ID missing")
    expect(attempted).toEqual([runID, runID])
    expect(await Effect.runPromise(store.history(created.schedule.id))).toHaveLength(1)
  })

  test("only one dispatcher owner can hold the lease", async () => {
    const { store } = await setup()
    expect(await Effect.runPromise(store.acquireDispatcherLease("first", 1_700_000_000_000))).toBe(true)
    expect(await Effect.runPromise(store.acquireDispatcherLease("second", 1_700_000_001_000))).toBe(false)
    expect(await Effect.runPromise(store.acquireDispatcherLease("second", 1_700_000_015_000))).toBe(true)
  })
})
