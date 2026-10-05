import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { Database } from "bun:sqlite"
import { Effect } from "effect"
import { Authorization } from "../src/authorization"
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
    expect(await readFile(join(home, "schedules", "deploy-poll.md"), "utf8")).toContain('kind: "interval"')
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
    expect(history[0]).toMatchObject({ ...complete, attempts: 1, events: [{ status: "running" }, { status: "succeeded" }] })
  })

  test("schedule grants are revision-bound, explicitly revocable, and reject wildcard permissions", async () => {
    const { home, schedules } = await store()
    const created = await Effect.runPromise(schedules.create({
      name: "approved-mail",
      kind: "interval",
      intervalMs: 60_000,
      trigger: "wake_session",
      sessionID: "ses_123",
      prompt: "Send the approved report.",
      grants: [{ permission: "agentmail_send_email", pattern: "*" }],
    }))
    expect(Authorization.hasCurrentAuthorization(created.schedule)).toBe(true)

    await expect(Effect.runPromise(schedules.updatePrompt("approved-mail", "Send an updated report.", created.schedule)))
      .rejects.toMatchObject({ reason: "authorization-confirmation-required" })
    expect((await Effect.runPromise(schedules.get("approved-mail"))).schedule).toEqual(created.schedule)
    const changed = await Effect.runPromise(schedules.updatePrompt("approved-mail", "Send an updated report.", created.schedule, true))
    expect(changed.authorizationInvalidated).toBeTrue()
    expect(changed.schedule.grants).toEqual(created.schedule.grants)
    expect(changed.schedule.approvalFingerprint).toBe(created.schedule.approvalFingerprint)
    expect(Authorization.hasCurrentAuthorization(changed.schedule)).toBe(false)
    expect(Authorization.authorizationState(changed.schedule)).toBe("approval-stale")
    expect(await readFile(join(home, "schedules", "approved-mail.md"), "utf8")).toContain("approval_fingerprint:")

    const reapproved = await Effect.runPromise(schedules.setGrants(
      "approved-mail",
      [{ permission: "agentmail_send_email", pattern: "*" }],
      changed.schedule,
    ))
    expect(Authorization.hasCurrentAuthorization(reapproved.schedule)).toBe(true)
    const revoked = await Effect.runPromise(schedules.setGrants("approved-mail", [], reapproved.schedule))
    expect(revoked.schedule.grants).toBeUndefined()

    await expect(Effect.runPromise(schedules.setGrants(
      "approved-mail",
      [{ permission: "*", pattern: "*" }],
      revoked.schedule,
    ))).rejects.toMatchObject({ reason: "invalid-input" })
  })

  test("audit reports the Markdown authorization and index drift without reconciling it", async () => {
    const { home, schedules } = await store()
    await Effect.runPromise(schedules.create({
      name: "audited-mail",
      kind: "interval",
      intervalMs: 60_000,
      trigger: "wake_session",
      sessionID: "ses_123",
      prompt: "Send the report.",
      grants: [{ permission: "agentmail_send_email", pattern: "*" }],
    }))
    const path = join(home, "schedules", "audited-mail.md")
    const original = await readFile(path, "utf8")
    const current = await Effect.runPromise(schedules.audit("audited-mail"))
    expect(current).toMatchObject({ authorization: "current", fingerprintMatch: true, indexMatches: true })
    expect(current.scheduleRulesThatWouldBePassed.map((rule) => rule.permission)).toEqual([
      "agentmail_send_email", "schedule.trigger.wake_session",
    ])

    await writeFile(path, original.replace("Send the report.", "Send a different report."))
    const stale = await Effect.runPromise(schedules.audit("audited-mail"))
    expect(stale).toMatchObject({ authorization: "approval-stale", fingerprintMatch: false, indexMatches: false })
    expect(stale.scheduleRulesThatWouldBePassed).toEqual([])

    await writeFile(path, original.split("\n").filter((line) => !line.startsWith("grants: ") && !line.startsWith("approval_fingerprint: ")).join("\n"))
    const absent = await Effect.runPromise(schedules.audit("audited-mail"))
    expect(absent).toMatchObject({ authorization: "grants-absent", fingerprintPresent: false, indexMatches: false })
    expect(absent.grants).toEqual([])
    const listed = await Effect.runPromise(schedules.list())
    expect(listed[0]?.schedule.grants).toBeUndefined()
    expect((await Effect.runPromise(schedules.audit("audited-mail"))).indexMatches).toBeTrue()
  })

  test("run reason codes survive history and events while retry clears the current code", async () => {
    const { schedules } = await store()
    const created = await Effect.runPromise(schedules.create({
      name: "blocked-reason",
      kind: "once",
      runAt: now + 1,
      trigger: "wake_session",
      sessionID: "ses_123",
      prompt: "Send the report.",
    }))
    const run = await Effect.runPromise(schedules.claimDue(created.schedule.id, now + 1))
    if (!run) throw new Error("expected a due run")
    await Effect.runPromise(schedules.completeRun(run.id, "blocked", "policy requires operator approval: project/minimal", "grants-absent"))
    expect((await Effect.runPromise(schedules.history(created.schedule.id)))[0]).toMatchObject({
      status: "blocked", reasonCode: "grants-absent",
      events: [{ status: "running" }, { status: "blocked", reasonCode: "grants-absent" }],
    })
    await Effect.runPromise(schedules.retryRun(run.id))
    const retrying = (await Effect.runPromise(schedules.history(created.schedule.id)))[0]
    expect(retrying?.status).toBe("running")
    expect(retrying?.reasonCode).toBeUndefined()
    expect(retrying?.events?.some((event) => event.reasonCode === "grants-absent")).toBeTrue()
  })

  test("adds reason code columns to an existing schedule database", async () => {
    const { home, schedules } = await store()
    await mkdir(join(home, "schedules"), { recursive: true })
    const database = new Database(join(home, "schedules", "schedules.sqlite"), { create: true })
    database.exec("CREATE TABLE schedule_runs (id TEXT PRIMARY KEY, schedule_id TEXT NOT NULL, started_at INTEGER NOT NULL, finished_at INTEGER, status TEXT NOT NULL, detail TEXT, attempts INTEGER NOT NULL DEFAULT 1)")
    database.exec("CREATE TABLE schedule_run_events (id TEXT PRIMARY KEY, run_id TEXT NOT NULL, at INTEGER NOT NULL, status TEXT NOT NULL, attempt INTEGER NOT NULL, detail TEXT)")
    database.close()

    expect(await Effect.runPromise(schedules.history("missing"))).toEqual([])
    const migrated = new Database(join(home, "schedules", "schedules.sqlite"))
    try {
      expect(migrated.query<{ name: string }, []>("PRAGMA table_info(schedule_runs)").all().map((column) => column.name)).toContain("reason_code")
      expect(migrated.query<{ name: string }, []>("PRAGMA table_info(schedule_run_events)").all().map((column) => column.name)).toContain("reason_code")
    } finally {
      migrated.close()
    }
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
    ).rejects.toMatchObject({ reason: "invalid-input" })
  })

  test("rejects malformed frontmatter scalars instead of treating them as truthy", async () => {
    const { home, schedules } = await store()
    await mkdir(join(home, "schedules"), { recursive: true })
    await writeFile(
      join(home, "schedules", "disabled.md"),
      `---\nschema_version: 1\nid: "schedule-1"\nname: "disabled"\nenabled: "false"\nkind: "once"\ntrigger: "notify_only"\nrun_at: ${now + 1}\ncreated_at: ${now}\nupdated_at: ${now}\n---\nDo not run.\n`,
    )

    await expect(Effect.runPromise(schedules.list())).rejects.toMatchObject({ reason: "corrupt-definition" })
  })

  test("returns empty history before the schedule database exists", async () => {
    const { schedules } = await store()
    expect(await Effect.runPromise(schedules.history("missing"))).toEqual([])
  })

  test("does not permit a completed run to be finalized twice", async () => {
    const { schedules } = await store()
    const created = await Effect.runPromise(
      schedules.create({
        name: "finalize-once",
        kind: "once",
        runAt: now + 1,
        trigger: "notify_only",
        prompt: "Notify.",
      }),
    )
    const run = await Effect.runPromise(schedules.claimDue(created.schedule.id, now + 1))
    await Effect.runPromise(schedules.completeRun(run!.id, "succeeded"))
    await expect(Effect.runPromise(schedules.completeRun(run!.id, "failed"))).rejects.toMatchObject({
      reason: "invalid-input",
    })
  })

  test("does not overwrite a definition when independent stores create the same name", async () => {
    const home = await mkdtemp(join(tmpdir(), "positronic-schedule-store-"))
    const first = new ScheduleStore({ home, now: () => now })
    const second = new ScheduleStore({ home, now: () => now })
    const input = {
      name: "one-definition",
      kind: "once" as const,
      runAt: now + 1,
      trigger: "notify_only" as const,
      prompt: "Notify.",
    }
    const result = await Promise.allSettled([
      Effect.runPromise(first.create(input)),
      Effect.runPromise(second.create(input)),
    ])
    expect(result.filter((item) => item.status === "fulfilled")).toHaveLength(1)
    expect(await Effect.runPromise(first.list())).toHaveLength(1)
  })

  test("updates a prompt while preserving identity, history, and the next run", async () => {
    const { schedules } = await store()
    const created = await Effect.runPromise(
      schedules.create({
        name: "preserve-run",
        kind: "interval",
        intervalMs: 60_000,
        trigger: "notify_only",
        prompt: "Before.",
      }),
    )
    const run = await Effect.runPromise(schedules.claimDue(created.schedule.id, now + 60_000))
    await Effect.runPromise(schedules.completeRun(run!.id, "succeeded"))
    const before = await Effect.runPromise(schedules.get("preserve-run"))
    const edited = await Effect.runPromise(schedules.updatePrompt("preserve-run", "After.", before.schedule))
    expect(edited.schedule.id).toBe(before.schedule.id)
    expect(edited.schedule.createdAt).toBe(before.schedule.createdAt)
    expect(edited.schedule.updatedAt).toBeGreaterThan(before.schedule.updatedAt)
    expect(edited.nextRunAt).toBe(before.nextRunAt)
    expect((await Effect.runPromise(schedules.history(created.schedule.id))).map((item) => item.id)).toEqual([run!.id])
    expect((await Effect.runPromise(schedules.get("preserve-run"))).nextRunAt).toBe(before.nextRunAt)
  })

  test("rejects stale snapshots and serializes edits with pause", async () => {
    const { schedules } = await store()
    const created = await Effect.runPromise(
      schedules.create({
        name: "conflict",
        kind: "interval",
        intervalMs: 60_000,
        trigger: "notify_only",
        prompt: "Before.",
      }),
    )
    const [edited, paused] = await Promise.allSettled([
      Effect.runPromise(schedules.updatePrompt("conflict", "After.", created.schedule)),
      Effect.runPromise(schedules.pause("conflict")),
    ])
    expect(paused.status).toBe("fulfilled")
    const current = await Effect.runPromise(schedules.get("conflict"))
    expect(current.schedule.prompt).toBe(edited.status === "fulfilled" ? "After." : "Before.")
    expect(current.schedule.enabled).toBeFalse()
    await expect(
      Effect.runPromise(schedules.updatePrompt("conflict", "Stale.", created.schedule)),
    ).rejects.toMatchObject({ reason: "stale-definition" })
  })

  test("rejects extra timing fields and applies history limits in SQL", async () => {
    const { schedules } = await store()
    await expect(
      Effect.runPromise(
        schedules.create({
          name: "mixed",
          kind: "interval",
          intervalMs: 60_000,
          cron: "* * * * *",
          trigger: "notify_only",
          prompt: "No.",
        }),
      ),
    ).rejects.toMatchObject({ reason: "invalid-input" })
    const created = await Effect.runPromise(
      schedules.create({
        name: "limited",
        kind: "interval",
        intervalMs: 60_000,
        trigger: "notify_only",
        prompt: "Yes.",
      }),
    )
    for (const at of [now + 60_000, now + 120_000]) {
      const run = await Effect.runPromise(schedules.claimDue(created.schedule.id, at))
      await Effect.runPromise(schedules.completeRun(run!.id, "succeeded"))
    }
    expect(await Effect.runPromise(schedules.history(created.schedule.id, 1))).toHaveLength(1)
    expect(await Effect.runPromise(schedules.history(created.schedule.id))).toHaveLength(2)
    await expect(Effect.runPromise(schedules.history(created.schedule.id, 0))).rejects.toMatchObject({
      reason: "invalid-input",
    })
  })
})
