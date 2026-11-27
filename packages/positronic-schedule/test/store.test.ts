import { describe, expect, test } from "bun:test"
import { cp, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises"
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

  test("stores explicit V2 destinations without changing legacy definitions", async () => {
    const { home, schedules } = await store()
    const legacy = await Effect.runPromise(schedules.create({
      name: "legacy-target", kind: "once", runAt: now + 1, trigger: "wake_session", sessionID: "ses_legacy", prompt: "Legacy prompt",
    }))
    const v2 = await Effect.runPromise(schedules.create({
      name: "v2-target", kind: "once", runAt: now + 1, trigger: "wake_session", prompt: "V2 prompt",
      target: { generation: "v2", sessionID: "ses_v2", projectKey: "sample", projectPath: "/projects/sample" },
    }))
    expect(legacy.schedule.target).toBeUndefined()
    expect(await readFile(join(home, "schedules", "legacy-target.md"), "utf8")).not.toContain("target:")
    expect(v2.schedule.target).toMatchObject({ generation: "v2", sessionID: "ses_v2", projectKey: "sample" })
    expect((await Effect.runPromise(schedules.get("v2-target"))).schedule.target).toEqual(v2.schedule.target)
    await expect(Effect.runPromise(schedules.create({
      name: "ambiguous-target", kind: "once", runAt: now + 1, trigger: "wake_session", sessionID: "ses_old", prompt: "Ambiguous",
      target: { generation: "v2", sessionID: "ses_new", projectKey: "sample", projectPath: "/projects/sample" },
    }))).rejects.toMatchObject({ reason: "invalid-input" })
  })

  test("pausing a V2 schedule permanently stales its approval until it is reapproved", async () => {
    const { schedules } = await store()
    const created = await Effect.runPromise(schedules.create({
      name: "paused-v2", kind: "interval", intervalMs: 60_000, trigger: "wake_session", prompt: "Review",
      target: { generation: "v2", sessionID: "ses_v2", projectKey: "sample", projectPath: "/projects/sample" },
      grants: [{ permission: "agentmail_send_email", pattern: "*" }],
    }))
    const paused = await Effect.runPromise(schedules.pause("paused-v2"))
    const resumed = await Effect.runPromise(schedules.resume("paused-v2"))
    expect(paused.authorization).toBe("approval-stale")
    expect(resumed.authorization).toBe("approval-stale")
    expect(resumed.schedule.authorizationInvalidatedAt).toBeDefined()
    const reapproved = await Effect.runPromise(schedules.setGrants("paused-v2", created.schedule.grants!, resumed.schedule))
    expect(reapproved.authorization).toBe("current")
    expect(reapproved.schedule.authorizationInvalidatedAt).toBeUndefined()
  })

  test("binds V2 authorization to the canonical target and detects direct edits", async () => {
    const { home, schedules } = await store()
    const created = await Effect.runPromise(schedules.create({
      name: "target-bound", kind: "once", runAt: now + 1, trigger: "wake_session", prompt: "Review",
      target: { generation: "v2", sessionID: "ses_v2", projectKey: "sample", projectPath: "/projects/sample" },
      grants: [{ permission: "agentmail_send_email", pattern: "*" }],
    }))
    const path = join(home, "schedules", "target-bound.md")
    const original = await readFile(path, "utf8")
    expect(Authorization.authorizationState(created.schedule)).toBe("current")
    await writeFile(path, original.replace('"projectKey":"sample"', '"projectKey":"other"'))
    expect((await Effect.runPromise(schedules.audit("target-bound"))).authorization).toBe("approval-stale")
    await writeFile(path, original)
    expect((await Effect.runPromise(schedules.audit("target-bound"))).authorization).toBe("current")
  })

  test("persists an idempotent V2 intent and monotonic receipt transitions", async () => {
    const { schedules } = await store()
    const created = await Effect.runPromise(schedules.create({
      name: "receipt-target", kind: "once", runAt: now + 1, trigger: "wake_session", prompt: "Do private work",
      target: { generation: "v2", sessionID: "ses_v2", projectKey: "sample", projectPath: "/projects/sample" },
    }))
    const run = await Effect.runPromise(schedules.claimDue(created.schedule.id, now + 1))
    if (!run) throw new Error("expected a due run")
    const input = {
      receipt: {
        scheduleID: created.schedule.id, runID: run.id, occurrenceAt: run.startedAt, action: "wake_session" as const,
        generation: "v2" as const, revision: Authorization.authorizationFingerprint(created.schedule),
        authorizationScope: created.schedule.id, sessionID: "ses_v2", parentSessionID: "ses_parent", childSessionID: "ses_child", sessionDirectory: "/projects/sample", projectKey: "sample", projectPath: "/projects/sample",
        messageID: "msg_stable", delivery: "queue" as const,
      },
      payload: "Do private work",
    }
    const intent = await Effect.runPromise(schedules.recordV2Intent(input))
    expect(await Effect.runPromise(schedules.recordV2Intent(input))).toEqual(intent)
    await expect(Effect.runPromise(schedules.recordV2Intent({ ...input, payload: "changed payload" })))
      .rejects.toMatchObject({ reason: "invalid-input" })
    expect((await Effect.runPromise(schedules.v2Intent(run.id)))?.payload).toBe("Do private work")
    const admitted = await Effect.runPromise(schedules.transitionV2Receipt(run.id, "intent-recorded", "admitted", 7))
    expect(admitted).toMatchObject({ stage: "admitted", admissionSequence: 7 })
    expect(await Effect.runPromise(schedules.transitionV2Receipt(run.id, "intent-recorded", "admitted", 7))).toEqual(admitted)
    await expect(Effect.runPromise(schedules.transitionV2Receipt(run.id, "intent-recorded", "admitted", 8)))
      .rejects.toMatchObject({ reason: "stale-definition" })
    expect((await Effect.runPromise(schedules.history(created.schedule.id)))[0]?.receipt).toMatchObject({
      stage: "admitted", messageID: "msg_stable", parentSessionID: "ses_parent", childSessionID: "ses_child", payloadHash: intent.payloadHash,
    })
    expect(JSON.stringify((await Effect.runPromise(schedules.history(created.schedule.id)))[0]?.receipt)).not.toContain("Do private work")
    await Effect.runPromise(schedules.completeRun(run.id, "blocked", "requires review"))
    await expect(Effect.runPromise(schedules.retryRun(run.id))).rejects.toMatchObject({ reason: "invalid-input" })
    await Effect.runPromise(schedules.delete("receipt-target"))
    expect((await Effect.runPromise(schedules.history(created.schedule.id)))[0]?.receipt).toMatchObject({
      runID: run.id, stage: "admitted",
    })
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

  test("keeps the historical v1 authorization fingerprint payload unchanged", async () => {
    const { home, schedules } = await store()
    const created = await Effect.runPromise(schedules.create({
      name: "fingerprint-v1", kind: "once", runAt: now + 60_000, trigger: "wake_session", sessionID: "ses_123",
      prompt: "Run the check.", projectKey: "sample", projectPath: "/projects/sample",
      grants: [{ permission: "agentmail_send_email", pattern: "*" }],
    }))
    const legacyPayload = JSON.stringify({
      id: created.schedule.id,
      name: created.schedule.name,
      kind: created.schedule.kind,
      trigger: created.schedule.trigger,
      prompt: created.schedule.prompt,
      cron: created.schedule.cron,
      intervalMs: created.schedule.intervalMs,
      runAt: created.schedule.runAt,
      projectKey: created.schedule.projectKey,
      projectPath: created.schedule.projectPath,
      sessionID: created.schedule.sessionID,
      skill: created.schedule.skill,
      grants: created.schedule.grants ?? [],
    })
    expect(Authorization.authorizationFingerprint(created.schedule)).toBe(
      new Bun.CryptoHasher("sha256").update(legacyPayload).digest("hex"),
    )
    const markdown = await readFile(join(home, "schedules", "fingerprint-v1.md"), "utf8")
    expect(markdown).not.toContain("\naction:")
    expect(markdown).not.toContain("\ncommand:")
  })

  test("reads a prompt definition written before the shell action existed", async () => {
    const { home, schedules } = await store()
    const id = "11111111-1111-4111-8111-111111111111"
    const markdown = `---
schema_version: 1
id: ${JSON.stringify(id)}
name: "historical-prompt"
enabled: true
kind: "once"
trigger: "wake_session"
run_at: ${now + 60_000}
project_key: "sample"
project_path: "/projects/sample"
session_id: "ses_123"
created_at: ${now}
updated_at: ${now}
---
Run the check.
`
    await mkdir(join(home, "schedules"), { recursive: true })
    await writeFile(join(home, "schedules", "historical-prompt.md"), markdown)
    const loaded = await Effect.runPromise(schedules.get("historical-prompt"))
    const legacyPayload = JSON.stringify({
      id,
      name: "historical-prompt",
      kind: "once",
      trigger: "wake_session",
      prompt: "Run the check.",
      cron: undefined,
      intervalMs: undefined,
      runAt: now + 60_000,
      projectKey: "sample",
      projectPath: "/projects/sample",
      sessionID: "ses_123",
      skill: undefined,
      grants: [],
    })
    expect(loaded.schedule.action).toBeUndefined()
    expect(Authorization.authorizationFingerprint(loaded.schedule)).toBe(
      new Bun.CryptoHasher("sha256").update(legacyPayload).digest("hex"),
    )
  })

  test("stores a fixed shell action and rejects an empty command or a prompt mixed with shell fields", async () => {
    const { schedules } = await store()
    const directory = await mkdtemp(join(tmpdir(), "positronic-shell-approval-"))
    const created = await Effect.runPromise(schedules.create({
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
    expect(created.schedule).toMatchObject({
      action: "shell",
      command: "printf ready",
      shell: "/bin/sh",
      location: "local",
      directory,
      deadlineMs: 60_000,
      prompt: "",
    })
    const reloaded = await Effect.runPromise(schedules.get("fixture-report"))
    expect(Authorization.authorizationFingerprint(reloaded.schedule)).toBe(
      Authorization.authorizationFingerprint(created.schedule),
    )
    const digest = JSON.stringify({
      id: created.schedule.id,
      name: "fixture-report",
      kind: "interval",
      trigger: "fixed_shell",
      cron: undefined,
      intervalMs: 60_000,
      runAt: undefined,
      projectKey: "fixture",
      projectPath: "/projects/fixture",
      sessionID: undefined,
      action: "shell",
      command: "printf ready",
      shell: "/bin/sh",
      location: "local",
      directory,
      deadlineMs: 60_000,
      authorizationVersion: 3,
      skill: undefined,
      grants: [],
    })
    expect(Authorization.authorizationFingerprint(created.schedule)).toBe(
      new Bun.CryptoHasher("sha256").update(digest).digest("hex"),
    )

    await expect(Effect.runPromise(schedules.create({
      name: "empty-command",
      kind: "once",
      runAt: now + 1,
      trigger: "fixed_shell",
      action: "shell",
      command: "   ",
      shell: "/bin/sh",
      projectKey: "fixture",
      projectPath: "/projects/fixture",
      location: "local",
      directory: "/projects/fixture",
      deadlineMs: 60_000,
    }))).rejects.toMatchObject({ reason: "invalid-input" })

    await expect(Effect.runPromise(schedules.create({
      name: "prompt-and-shell",
      kind: "once",
      runAt: now + 1,
      trigger: "wake_session",
      sessionID: "ses_123",
      prompt: "Run the check.",
      command: "printf ready",
    }))).rejects.toMatchObject({ reason: "invalid-input" })

    const approved = await Effect.runPromise(schedules.approveShell("fixture-report", created.schedule))
    expect(approved.schedule.grants).toBeUndefined()
    expect(approved.schedule.directoryIdentity).toMatch(/^[0-9]+:[0-9]+$/)
    expect(Authorization.authorizationState(approved.schedule)).toBe("current")
    expect(approved.schedule.approvalFingerprint).toBe(Authorization.authorizationFingerprint(approved.schedule))
    const audit = await Effect.runPromise(schedules.audit("fixture-report"))
    expect(audit.shell).toMatchObject({ command: "printf ready", directory, deadlineMs: 60_000 })
    expect(audit.authorization).toBe("current")

    await expect(Effect.runPromise(schedules.updateShell("fixture-report", {
      command: "printf changed",
      shell: "/bin/sh",
      projectKey: "fixture",
      projectPath: "/projects/fixture",
      location: "local",
      directory,
      deadlineMs: 60_000,
    }, approved.schedule))).rejects.toMatchObject({ reason: "authorization-confirmation-required" })
    const revised = await Effect.runPromise(schedules.updateShell("fixture-report", {
      command: "printf changed",
      shell: "/bin/sh",
      projectKey: "fixture",
      projectPath: "/projects/fixture",
      location: "local",
      directory,
      deadlineMs: 60_000,
    }, approved.schedule, true))
    expect(revised.authorizationInvalidated).toBe(true)
    expect(revised.schedule.approvalFingerprint).toBe(approved.schedule.approvalFingerprint)
    expect(revised.schedule.directoryIdentity).toBeUndefined()
    expect(Authorization.authorizationState(revised.schedule)).toBe("approval-stale")
    const revoked = await Effect.runPromise(schedules.setGrants("fixture-report", [], revised.schedule))
    expect(Authorization.authorizationState(revoked.schedule)).toBe("grants-absent")

    await expect(Effect.runPromise(schedules.create({
      name: "shell-with-prompt",
      kind: "once",
      runAt: now + 1,
      trigger: "fixed_shell",
      action: "shell",
      prompt: "Run the check.",
      command: "printf ready",
      shell: "/bin/sh",
      projectKey: "fixture",
      projectPath: "/projects/fixture",
      location: "local",
      directory: "/projects/fixture",
      deadlineMs: 60_000,
    }))).rejects.toMatchObject({ reason: "invalid-input" })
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

  test("rejects unknown schedule frontmatter fields", async () => {
    const { home, schedules } = await store()
    await mkdir(join(home, "schedules"), { recursive: true })
    await writeFile(
      join(home, "schedules", "unknown-field.md"),
      `---\nschema_version: 1\nid: "schedule-unknown"\nname: "unknown-field"\nenabled: true\nkind: "once"\ntrigger: "notify_only"\nrun_at: ${now + 1}\nfuture_mode: "unsafe"\ncreated_at: ${now}\nupdated_at: ${now}\n---\nNotify.\n`,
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

  test("updates a V2 target from the expected definition and invalidates its approval", async () => {
    const { schedules } = await store()
    const created = await Effect.runPromise(schedules.create({
      name: "target-edit",
      kind: "once",
      runAt: now + 60_000,
      trigger: "wake_session",
      prompt: "Review the project.",
      target: { generation: "v2", sessionID: "ses_before", projectKey: "sample", projectPath: "/projects/sample" },
      grants: [{ permission: "agentmail_send_email", pattern: "*" }],
    }))
    const changed = await Effect.runPromise(schedules.updateTarget("target-edit", {
      generation: "v2", sessionID: "ses_after", projectKey: "sample", projectPath: "/projects/sample",
    }, created.schedule))
    expect(changed.schedule.target?.sessionID).toBe("ses_after")
    expect(changed.authorization).toBe("approval-stale")
    expect(changed.authorizationInvalidated).toBeTrue()
    await expect(Effect.runPromise(schedules.updateTarget("target-edit", created.schedule.target, created.schedule)))
      .rejects.toMatchObject({ reason: "stale-definition" })
  })

  test("pauses a V2 schedule and restores its receipt from a coherent backup", async () => {
    const { home, schedules } = await store()
    const created = await Effect.runPromise(schedules.create({
      name: "deactivation-v2",
      kind: "once",
      runAt: now + 60_000,
      trigger: "wake_session",
      prompt: "Review before deactivation.",
      target: { generation: "v2", sessionID: "ses_backup", projectKey: "sample", projectPath: "/projects/sample" },
      grants: [{ permission: "agentmail_send_email", pattern: "*" }],
    }))
    const run = await Effect.runPromise(schedules.claimDue(created.schedule.id, now + 60_000))
    const receipt = await Effect.runPromise(schedules.recordV2Intent({
      receipt: {
        scheduleID: created.schedule.id,
        runID: run!.id,
        occurrenceAt: run!.startedAt,
        action: "wake_session",
        generation: "v2",
        revision: created.schedule.approvalFingerprint!,
        authorizationScope: created.schedule.id,
        sessionID: "ses_backup",
        sessionDirectory: "/projects/sample",
        projectKey: "sample",
        projectPath: "/projects/sample",
        messageID: "msg_backup",
        delivery: "queue",
      },
      payload: created.schedule.prompt,
    }))
    await Effect.runPromise(schedules.pause(created.schedule.name))
    const cancelled = await Effect.runPromise(schedules.cancelV2Run(run!.id, "operator deactivation rehearsal"))
    expect(cancelled.status).toBe("skipped")
    const backup = await mkdtemp(join(tmpdir(), "positronic-schedule-backup-"))
    await cp(join(home, "schedules"), join(backup, "schedules"), { recursive: true })
    const restored = new ScheduleStore({ home: backup, now: () => now })
    expect((await Effect.runPromise(restored.get(created.schedule.name))).schedule.enabled).toBeFalse()
    const history = await Effect.runPromise(restored.history(created.schedule.id))
    expect(history[0]?.receipt?.messageID).toBe(receipt.messageID)
    expect(history[0]?.status).toBe("skipped")
    expect(history[0]?.receipt?.stage).toBe("cancelled")
    expect(history[0]?.events?.at(-1)?.detail).toBe("operator deactivation rehearsal")
    await expect(Effect.runPromise(restored.cancelV2Run(run!.id))).rejects.toMatchObject({ reason: "invalid-input" })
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
    // The count says what the bound of the history left out.
    expect(await Effect.runPromise(schedules.countRuns(created.schedule.id))).toBe(2)
    expect(await Effect.runPromise(schedules.countRuns("missing"))).toBe(0)
    await expect(Effect.runPromise(schedules.history(created.schedule.id, 0))).rejects.toMatchObject({
      reason: "invalid-input",
    })
  })
})
