import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readdir, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Duration, Effect, Layer } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { LayerNode } from "../../core/src/effect/layer-node"
import { AppProcess } from "../../core/src/process"
import { BackgroundJob } from "../../core/src/background-job"
import { ShellJobReceipt } from "../../core/src/shell-job-receipt"
import { ShellSupervisor } from "../../core/src/shell-supervisor"
import { shellReceiptDirectory, makeDispatcher } from "../src/dispatcher"
import { ScheduleStore } from "../src/store"

const supervisorLayer = Layer.mergeAll(LayerNode.compile(AppProcess.node), LayerNode.compile(BackgroundJob.node))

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
      }).pipe(Effect.map((receipt) => ({ state: receipt.state })))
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

  test("spawns one local effect for an approved command and none after refusal", async () => {
    const now = 1_700_000_000_000
    const home = await mkdtemp(join(tmpdir(), "positronic-schedule-shell-launch-"))
    const directory = await mkdtemp(join(tmpdir(), "positronic-shell-launch-dir-"))
    const marker = join(directory, "marker")
    const store = new ScheduleStore({ home, now: () => now })
    const supervisor = await Effect.runPromise(ShellSupervisor.make().pipe(Effect.provide(supervisorLayer)))
    let prompts = 0
    const reserve = (request: Parameters<NonNullable<Parameters<typeof makeDispatcher>[0]["reserveShell"]>>[0]) =>
      ShellJobReceipt.reserve(request.directory, {
        id: request.jobID,
        owner: { type: "schedule", scheduleID: request.scheduleID, runID: request.runID },
        location: request.location,
        toolCallID: request.toolCallID,
        command: request.command,
        now: request.now,
      }).pipe(Effect.map((receipt) => ({ state: receipt.state })))
    const launchShell: NonNullable<Parameters<typeof makeDispatcher>[0]["launchShell"]> = (request) =>
      Effect.gen(function* () {
        const launched = yield* supervisor.launch({
          directory: request.directory,
          id: request.jobID,
          owner: { type: "schedule", scheduleID: request.scheduleID, runID: request.runID },
          location: request.location,
          toolCallID: request.toolCallID,
          commandText: request.command,
          command: ChildProcess.make(request.command, [], {
            cwd: request.workdir,
            shell: request.shell,
            stdin: "ignore",
            detached: process.platform !== "win32",
            forceKillAfter: Duration.seconds(3),
          }),
          wait: Duration.millis(request.waitMs),
          deadline: Duration.millis(request.deadlineMs),
        })
        if (launched.outcome === "running") return { outcome: "running" as const }
        const state = launched.receipt.state
        const status = state === "completed" ? "succeeded" as const : state === "uncertain" ? "uncertain" as const : state === "cancelled" ? "skipped" as const : "failed" as const
        return { outcome: "inline" as const, status, detail: `shell ${state} exit ${launched.exitCode}` }
      })
    const dispatcher = makeDispatcher({
      home,
      now: () => now,
      reserveShell: reserve,
      authorizeShell: () => Effect.succeed({ allowed: true }),
      launchShell,
      trigger: () => {
        prompts += 1
        return Effect.die("shell must not admit a prompt")
      },
    })
    try {
      const created = await Effect.runPromise(store.create({
        name: "fixture-count",
        kind: "once",
        runAt: now + 1_000,
        trigger: "fixed_shell",
        action: "shell",
        command: `printf x >> ${marker}`,
        shell: "/bin/sh",
        projectKey: "fixture",
        projectPath: "/projects/fixture",
        location: directory,
        directory,
        deadlineMs: 60_000,
      }))
      await Effect.runPromise(store.approveShell("fixture-count", created.schedule))
      const first = await Effect.runPromise(dispatcher.tick(now + 1_000))
      expect(first[0]).toMatchObject({ status: "succeeded" })
      expect(await readFile(marker, "utf8")).toBe("x")
      expect(prompts).toBe(0)
      const receipts = shellReceiptDirectory(home)
      const names = await readdir(receipts)
      expect(names.filter((name) => name.endsWith(".delivered"))).toHaveLength(0)
      expect(names.filter((name) => name.endsWith(".json"))).toHaveLength(1)

      const held = await Effect.runPromise(store.create({
        name: "fixture-hold",
        kind: "once",
        runAt: now + 2_000,
        trigger: "fixed_shell",
        action: "shell",
        command: `printf y >> ${marker}; sleep 30`,
        shell: "/bin/sh",
        projectKey: "fixture",
        projectPath: "/projects/fixture",
        location: directory,
        directory,
        deadlineMs: 60_000,
      }))
      await Effect.runPromise(store.approveShell("fixture-hold", held.schedule))
      const holding = makeDispatcher({
        home,
        now: () => now,
        shellWaitMs: 200,
        reserveShell: reserve,
        authorizeShell: () => Effect.succeed({ allowed: true }),
        launchShell,
        trigger: () => Effect.die("shell must not admit a prompt"),
      })
      const background = await Effect.runPromise(holding.tick(now + 2_000))
      expect(background[0]).toMatchObject({ status: "pending" })
      expect(background[0]?.detail).toContain("shell running")
      expect(await readFile(marker, "utf8")).toBe("xy")
      const again = await Effect.runPromise(holding.tick(now + 2_100))
      expect(again.find((outcome) => outcome.runID === background[0]?.runID)?.status).toBe("pending")
      expect(await readFile(marker, "utf8")).toBe("xy")
      await Effect.runPromise(supervisor.stop)
      if (background[0]?.runID) await Effect.runPromise(store.completeRun(background[0].runID, "succeeded", "fixture wait released"))

      const stale = await Effect.runPromise(store.create({
        name: "fixture-stale",
        kind: "once",
        runAt: now + 3_000,
        trigger: "fixed_shell",
        action: "shell",
        command: `printf z >> ${marker}`,
        shell: "/bin/sh",
        projectKey: "fixture",
        projectPath: "/projects/fixture",
        location: directory,
        directory,
        deadlineMs: 60_000,
      }))
      const approved = await Effect.runPromise(store.approveShell("fixture-stale", stale.schedule))
      await rm(directory, { recursive: true, force: true })
      await mkdir(directory)
      const refused = await Effect.runPromise(dispatcher.tick(now + 3_000))
      expect(refused.find((outcome) => outcome.scheduleName === "fixture-stale")).toMatchObject({
        status: "skipped",
        detail: "directory identity changed",
      })
      expect(await readFile(marker, "utf8").catch(() => "")).toBe("")
      const revoked = await Effect.runPromise(store.create({
        name: "fixture-revoked",
        kind: "once",
        runAt: now + 4_000,
        trigger: "fixed_shell",
        action: "shell",
        command: `printf q >> ${marker}`,
        shell: "/bin/sh",
        projectKey: "fixture",
        projectPath: "/projects/fixture",
        location: directory,
        directory,
        deadlineMs: 60_000,
      }))
      const live = await Effect.runPromise(store.approveShell("fixture-revoked", revoked.schedule))
      const revoking = makeDispatcher({
        home,
        now: () => now,
        reserveShell: (request) => reserve(request).pipe(Effect.tap(() => store.setGrants("fixture-revoked", [], live.schedule))),
        authorizeShell: () => Effect.succeed({ allowed: true }),
        launchShell: () => Effect.die("revoked shell must not spawn"),
        trigger: () => Effect.die("shell must not admit a prompt"),
      })
      const blocked = await Effect.runPromise(revoking.tick(now + 4_000))
      expect(blocked[0]).toMatchObject({ status: "blocked", reasonCode: "grants-absent" })
      const denied = makeDispatcher({
        home,
        now: () => now,
        reserveShell: reserve,
        authorizeShell: () => Effect.succeed({
          allowed: false,
          status: "skipped" as const,
          reason: "policy denied: project/local",
          reasonCode: "policy-deny" as const,
        }),
        launchShell: () => Effect.die("denied shell must not spawn"),
        trigger: () => Effect.die("shell must not admit a prompt"),
      })
      const policy = await Effect.runPromise(store.create({
        name: "fixture-policy",
        kind: "once",
        runAt: now + 5_000,
        trigger: "fixed_shell",
        action: "shell",
        command: `printf p >> ${marker}`,
        shell: "/bin/sh",
        projectKey: "fixture",
        projectPath: "/projects/fixture",
        location: directory,
        directory,
        deadlineMs: 60_000,
      }))
      await Effect.runPromise(store.approveShell("fixture-policy", policy.schedule))
      const skipped = await Effect.runPromise(denied.tick(now + 5_000))
      expect(skipped[0]).toMatchObject({ status: "skipped", reasonCode: "policy-deny" })
      expect(prompts).toBe(0)
      expect(approved.schedule.directoryIdentity).toBeTruthy()
    } finally {
      await Effect.runPromise(supervisor.stop)
    }
  })
})
