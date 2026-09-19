import { describe, expect, test } from "bun:test"
import { mkdtemp, readFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import { makeDispatcher } from "../src/dispatcher"
import { ScheduleStore } from "../src/store"

async function setup(now = 1_700_000_000_000) {
  const home = await mkdtemp(join(tmpdir(), "positronic-schedule-dispatcher-"))
  return { home, dispatcher: makeDispatcher({ home, now: () => now }), store: new ScheduleStore({ home, now: () => now }) }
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
})
