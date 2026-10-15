import { expect } from "bun:test"
import { join } from "node:path"
import { Effect } from "effect"
import { cliIt } from "../lib/cli-process"
import { testProviderConfig } from "../lib/test-provider"

cliIt.live("maintenance CLI exposes opt-in defaults and effective cadence without changing Heartbeat", (fixture) => Effect.gen(function* () {
  const env = { POSITRONIC_HOME: join(fixture.home, "positronic"), POSITRONIC_PROJECTS: fixture.home,
    POSITRONIC_JOURNAL_OKF: "1", OPENCODE_DB: join(fixture.home, "db.sqlite") }
  const invoke = (...args: string[]) => fixture.opencode.spawn(["heartbeat", ...args], { env })
  const status = yield* invoke("memory-maintenance", "status")
  fixture.opencode.expectExit(status, 0, "maintenance status")
  expect(JSON.parse(status.stdout).tasks.every((t: { enabled: boolean }) => !t.enabled)).toBe(true)
  const initial = yield* invoke("set", "--every", "6h", "--prompt", "preserved priorities")
  fixture.opencode.expectExit(initial, 0, "heartbeat set")
  const journalTask = yield* invoke("journalize-dream", "enable", "--session", "ses_missing", "--every", "30m",
    "--backfill", "none", "--acknowledge", "JOURNALIZE DREAM")
  fixture.opencode.expectExit(journalTask, 0, "journal cadence configuration")
  const cadence = yield* invoke("journalize-dream", "status")
  expect(JSON.parse(cadence.stdout).effectiveMinimumMs).toBe(6 * 3600_000)
  const invalid = yield* invoke("memory-maintenance", "enable", "--session", "ses_missing", "--expected-revision", "0",
    "--every", "1d", "--acknowledge", "MEMORY MAINTENANCE")
  expect(invalid.exitCode).not.toBe(0)
  const noRevision = yield* invoke("memory-maintenance", "enable", "--session", "ses_missing")
  expect(noRevision.exitCode).not.toBe(0)
  const final = yield* invoke("status", "--format", "json")
  expect(JSON.parse(final.stdout).heartbeat.heartbeat).toEqual(JSON.parse(initial.stdout).heartbeat)
}), 60_000)

cliIt.live("real admitted Heartbeat executes delegated cooling once and reconciles its Memory publication barrier", (fixture) => Effect.gen(function* () {
  yield* fixture.llm.text("No additional work.")
  const env = {
    ...process.env, HOME: fixture.home, OPENCODE_TEST_HOME: fixture.home,
    POSITRONIC_HOME: join(fixture.home, "positronic"), POSITRONIC_PROJECTS: fixture.home,
    POSITRONIC_JOURNAL_OKF: "1", OPENCODE_DB: join(fixture.home, "runtime.sqlite"),
    OPENCODE_PURE: "1", OPENCODE_DISABLE_AUTOUPDATE: "1", OPENCODE_DISABLE_MODELS_FETCH: "1",
    OPENCODE_DISABLE_DEFAULT_PLUGINS: "1", OPENCODE_DISABLE_EXTERNAL_SKILLS: "1",
    XDG_CONFIG_HOME: join(fixture.home, "config"), XDG_DATA_HOME: join(fixture.home, "data"),
    XDG_CACHE_HOME: join(fixture.home, "cache"), XDG_STATE_HOME: join(fixture.home, "state"),
    OPENCODE_CONFIG_CONTENT: JSON.stringify({ ...testProviderConfig(fixture.llm.url), model: "test/test-model",
      experimental: { positronic: { memory: { backend: "sqlite" } } } }),
  }
  const child = yield* Effect.acquireRelease(Effect.sync(() => Bun.spawn([process.execPath,
    join(import.meta.dir, "../fixture/journal-maintenance-runtime.ts")], { env, stdout: "pipe", stderr: "pipe" })),
    (child) => Effect.promise(async () => { if (child.exitCode === null) child.kill(); await child.exited }))
  const result = yield* Effect.promise(async () => {
    const [code, stdout, stderr] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()])
    return { code, stdout, stderr }
  })
  if (result.code !== 0) throw new Error(result.stderr + result.stdout)
  const body = JSON.parse(result.stdout.trim().split("\n").at(-1)!)
  expect(body).toMatchObject({ consentRequired: true, lifecycle: "cold", heartbeatEveryMs: 6 * 3600_000,
    effectiveMinimumMs: 86400_000, report: { phase: "reconciled", state: "committed" },
    preservedDefinition: true, notDue: "skipped", nextDuePersisted: true, retracted: true, heartbeatStatus: "succeeded" })
  expect(JSON.stringify(yield* fixture.llm.hits)).not.toContain("SECRET_MAINTENANCE")
}), 60_000)
