import { describe, expect, test } from "bun:test"
import { mkdtemp, readFile } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { Effect } from "effect"
import { ScheduleStore } from "../src/store"

const now = 1_700_000_000_000

async function store() {
  const home = await mkdtemp(join(tmpdir(), "positronic-schedule-store-"))
  return { home, schedules: new ScheduleStore({ home, now: () => now }) }
}

describe("ScheduleStore", () => {
  test("creates a Markdown interval definition and indexes its next run", async () => {
    const { home, schedules } = await store()
    const created = await Effect.runPromise(
      schedules.create({
        name: "deploy-poll",
        kind: "interval",
        intervalMs: 300_000,
        trigger: "wake_session",
        sessionID: "ses_123",
        prompt: "Check the deployment status.",
      }),
    )

    expect(created.schedule.name).toBe("deploy-poll")
    expect(created.nextRunAt).toBe(now + 300_000)
    expect(await readFile(join(home, "schedules", "deploy-poll.md"), "utf8")).toContain("kind: \"interval\"")
  })

  test("lists Markdown definitions and preserves a paused state", async () => {
    const { schedules } = await store()
    await Effect.runPromise(
      schedules.create({
        name: "daily-report",
        kind: "cron",
        cron: "0 9 * * 1-5",
        trigger: "run_skill",
        skill: "report",
        prompt: "Create the daily report.",
      }),
    )

    const paused = await Effect.runPromise(schedules.pause("daily-report"))
    const listed = await Effect.runPromise(schedules.list())

    expect(paused.schedule.enabled).toBeFalse()
    expect(paused.nextRunAt).toBeUndefined()
    expect(listed).toHaveLength(1)
    expect(listed[0]?.schedule.enabled).toBeFalse()
  })

  test("claims due runs exactly once and records completion history", async () => {
    const { schedules } = await store()
    const created = await Effect.runPromise(
      schedules.create({
        name: "once-notice",
        kind: "once",
        runAt: now + 1,
        trigger: "notify_only",
        prompt: "Time to review the release.",
      }),
    )

    expect(await Effect.runPromise(schedules.due(now))).toHaveLength(0)
    expect(await Effect.runPromise(schedules.due(now + 1))).toEqual([created.schedule])
    const run = await Effect.runPromise(schedules.claimDue(created.schedule.id, now + 1))
    const duplicate = await Effect.runPromise(schedules.claimDue(created.schedule.id, now + 1))
    const complete = await Effect.runPromise(schedules.completeRun(run!.id, "succeeded", "notification delivered"))
    const history = await Effect.runPromise(schedules.history(created.schedule.id))

    expect(duplicate).toBeUndefined()
    expect(complete.status).toBe("succeeded")
    expect(history).toEqual([complete])
  })

  test("rejects trigger definitions without their required target", async () => {
    const { schedules } = await store()

    await expect(
      Effect.runPromise(
        schedules.create({
          name: "missing-session",
          kind: "interval",
          intervalMs: 60_000,
          trigger: "wake_session",
          prompt: "Wake up.",
        }),
      ),
    ).rejects.toMatchObject({ reason: "corrupt-definition" })
  })
})
