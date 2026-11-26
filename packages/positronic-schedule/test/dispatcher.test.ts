import { describe, expect, test } from "bun:test"
import { mkdtemp, readdir, readFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import { ShellJobReceipt } from "../../core/src/shell-job-receipt"
import { shellReceiptDirectory, makeDispatcher } from "../src/dispatcher"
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

  test("does not automatically replay an uncertain once delivery; explicit retry keeps its run ID", async () => {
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
    expect(first[0]?.status).toBe("uncertain")
    expect((await Effect.runPromise(store.history(created.schedule.id)))[0]?.status).toBe("uncertain")
    expect(await Effect.runPromise(dispatcher.tick())).toEqual([])
    const runID = first[0]?.runID
    if (!runID) throw new Error("claimed run ID missing")
    await expect(Effect.runPromise(store.retryRun(runID))).rejects.toMatchObject({ reason: "invalid-input" })
    await Effect.runPromise(store.retryRunWithAcknowledgement(runID, true))
    const second = await Effect.runPromise(dispatcher.tick())
    expect(second[0]?.status).toBe("succeeded")
    expect(attempted).toEqual([runID, runID])
    expect(await Effect.runPromise(store.history(created.schedule.id))).toMatchObject([{ status: "succeeded", attempts: 2 }])
  })

  test("keeps policy-blocked once runs retryable without consuming a new run ID", async () => {
    const { home, store } = await setup()
    const created = await Effect.runPromise(store.create({
      name: "blocked-once",
      kind: "once",
      runAt: 1_700_000_001_000,
      trigger: "wake_session",
      sessionID: "ses_123",
      prompt: "Send the report.",
    }))
    let current = 1_700_000_001_000
    const ids: string[] = []
    const dispatcher = makeDispatcher({
      home,
      now: () => current,
      trigger: (_schedule, run) => Effect.sync(() => {
        ids.push(run.id)
        return ids.length === 1
          ? { status: "blocked" as const, detail: "policy requires approval", reasonCode: "grants-absent" as const }
          : { status: "succeeded" as const }
      }),
    })
    const first = await Effect.runPromise(dispatcher.tick(current))
    const runID = first[0]?.runID
    expect(first[0]?.status).toBe("blocked")
    expect(first[0]?.reasonCode).toBe("grants-absent")
    expect((await Effect.runPromise(store.history(created.schedule.id)))[0]?.reasonCode).toBe("grants-absent")
    expect((await Effect.runPromise(store.history(created.schedule.id)))[0]?.attempts).toBe(1)
    if (!runID) throw new Error("blocked run ID missing")
    await Effect.runPromise(store.retryRun(runID))
    current += 1_000
    expect((await Effect.runPromise(dispatcher.tick(current)))[0]?.status).toBe("succeeded")
    expect(ids).toEqual([runID, runID])
    expect((await Effect.runPromise(store.history(created.schedule.id)))[0]).toMatchObject({ status: "succeeded", attempts: 2 })
  })

  test("only one dispatcher owner can hold the lease", async () => {
    const { store } = await setup()
    expect(await Effect.runPromise(store.acquireDispatcherLease("first", 1_700_000_000_000))).toBe(true)
    expect(await Effect.runPromise(store.acquireDispatcherLease("second", 1_700_000_001_000))).toBe(false)
    expect(await Effect.runPromise(store.acquireDispatcherLease("second", 1_700_000_015_000))).toBe(true)
  })

  test("keeps an identified V2 run open while recovery is still pending", async () => {
    const { home, store } = await setup()
    const created = await Effect.runPromise(store.create({
      name: "recover-v2",
      kind: "once",
      runAt: 1_700_000_001_000,
      trigger: "wake_session",
      prompt: "Recover the report.",
      target: {
        generation: "v2",
        sessionID: "ses_123",
        projectKey: "project",
        projectPath: "/tmp/project",
      },
    }))
    const run = await Effect.runPromise(store.claimDue(created.schedule.id, 1_700_000_001_000))
    if (!run) throw new Error("run was not claimed")
    await Effect.runPromise(store.recordV2Intent({
      receipt: {
        scheduleID: created.schedule.id,
        runID: run.id,
        occurrenceAt: run.startedAt,
        action: "wake_session",
        generation: "v2",
        revision: "revision",
        authorizationScope: created.schedule.id,
        sessionID: "ses_123",
        sessionDirectory: "/tmp/project/session",
        projectKey: "project",
        projectPath: "/tmp/project",
        messageID: "msg_recover",
        delivery: "queue",
      },
      payload: created.schedule.prompt,
    }))
    let recovered = 0
    const dispatcher = makeDispatcher({
      home,
      now: () => 1_700_000_001_000,
      trigger: () => Effect.succeed({ status: "succeeded" as const }),
      recover: () => Effect.sync(() => {
        recovered += 1
        return { status: "pending" as const, detail: "wake still in flight" }
      }),
    })

    const outcome = await Effect.runPromise(dispatcher.tick())
    expect(outcome[0]).toMatchObject({ status: "pending", runID: run.id })
    expect(recovered).toBe(1)
    expect((await Effect.runPromise(store.history(created.schedule.id)))[0]?.status).toBe("running")
  })

  test("startup recovery marks legacy runs uncertain but preserves V2 receipts", async () => {
    const { store } = await setup()
    const legacy = await Effect.runPromise(store.create({
      name: "legacy-open",
      kind: "once",
      runAt: 1_700_000_001_000,
      trigger: "notify_only",
      prompt: "Legacy.",
    }))
    const v2 = await Effect.runPromise(store.create({
      name: "v2-open",
      kind: "once",
      runAt: 1_700_000_001_000,
      trigger: "wake_session",
      prompt: "V2.",
      target: {
        generation: "v2",
        sessionID: "ses_123",
        projectKey: "project",
        projectPath: "/tmp/project",
      },
    }))
    const legacyRun = await Effect.runPromise(store.claimDue(legacy.schedule.id, 1_700_000_001_000))
    const v2Run = await Effect.runPromise(store.claimDue(v2.schedule.id, 1_700_000_001_000))
    if (!legacyRun || !v2Run) throw new Error("runs were not claimed")
    await Effect.runPromise(store.recordV2Intent({
      receipt: {
        scheduleID: v2.schedule.id,
        runID: v2Run.id,
        occurrenceAt: v2Run.startedAt,
        action: "wake_session",
        generation: "v2",
        revision: "revision",
        authorizationScope: v2.schedule.id,
        sessionID: "ses_123",
        sessionDirectory: "/tmp/project/session",
        projectKey: "project",
        projectPath: "/tmp/project",
        messageID: "msg_open",
        delivery: "queue",
      },
      payload: v2.schedule.prompt,
    }))

    expect(await Effect.runPromise(store.markRunningUncertain())).toBe(1)
    expect((await Effect.runPromise(store.history(legacy.schedule.id)))[0]?.status).toBe("uncertain")
    expect((await Effect.runPromise(store.history(v2.schedule.id)))[0]?.status).toBe("running")
  })

  test("reserves one shell job for an approved fixed command and skips an overlapping occurrence", async () => {
    const now = 1_700_000_000_000
    const home = await mkdtemp(join(tmpdir(), "positronic-schedule-shell-slot-"))
    const directory = await mkdtemp(join(tmpdir(), "positronic-shell-workdir-"))
    const store = new ScheduleStore({ home, now: () => now })
    const reserve = (request: Parameters<NonNullable<Parameters<typeof makeDispatcher>[0]["reserveShell"]>>[0]) =>
      ShellJobReceipt.reserve(request.directory, {
        id: request.jobID,
        owner: { type: "schedule", scheduleID: request.scheduleID, runID: request.runID },
        location: request.location,
        toolCallID: request.toolCallID,
        command: request.command,
        now: request.now,
      }).pipe(Effect.asVoid)
    const dispatcher = makeDispatcher({ home, now: () => now, reserveShell: reserve, trigger: () => Effect.die("shell must not call the prompt trigger") })
    const created = await Effect.runPromise(store.create({
      name: "fixture-report",
      kind: "interval",
      intervalMs: 60_000,
      trigger: "fixed_shell",
      action: "shell",
      command: "printf ready",
      shell: "/bin/sh",
      projectKey: "fixture",
      projectPath: "/projects/fixture",
      location: "local",
      directory,
      deadlineMs: 60_000,
    }))
    const approved = await Effect.runPromise(store.approveShell("fixture-report", created.schedule))
    const due = now + 60_000
    const first = await Effect.runPromise(dispatcher.tick(due))
    expect(first).toHaveLength(1)
    expect(first[0]).toMatchObject({ status: "pending", detail: "shell reserved" })
    const runID = first[0]?.runID
    if (!runID) throw new Error("missing run")
    const receipts = shellReceiptDirectory(home)
    const opened = await Effect.runPromise(ShellJobReceipt.get(receipts, runID, due))
    expect(opened).toMatchObject({
      state: "reserved",
      owner: { type: "schedule", scheduleID: approved.schedule.id, runID },
      location: "local",
      toolCallID: runID,
    })

    const again = await Effect.runPromise(dispatcher.tick(due + 1))
    expect(again.find((outcome) => outcome.runID === runID)?.status).toBe("pending")
    expect((await readdir(receipts)).filter((name) => name.endsWith(".json"))).toHaveLength(1)
    const reopened = await Effect.runPromise(ShellJobReceipt.get(receipts, runID, due + 1))
    expect(reopened?.state).toBe("reserved")

    await expect(Effect.runPromise(store.recordShellIntent({
      runID,
      scheduleID: approved.schedule.id,
      jobID: runID,
      command: "printf other",
      location: "local",
      receiptDirectory: receipts,
    }))).rejects.toMatchObject({ reason: "invalid-input" })

    const overlapAt = due + 60_000
    const [left, right] = await Promise.all([
      Effect.runPromise(dispatcher.tick(overlapAt)),
      Effect.runPromise(dispatcher.tick(overlapAt)),
    ])
    const skipped = [...left, ...right].filter((outcome) => outcome.status === "skipped")
    expect(skipped).toHaveLength(1)
    expect(skipped[0]?.detail).toContain("overlap")
    expect((await readdir(receipts)).filter((name) => name.endsWith(".json"))).toHaveLength(1)
    expect((await Effect.runPromise(store.history(approved.schedule.id))).filter((run) => run.status === "skipped")).toHaveLength(1)
  })
})
