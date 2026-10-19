import { expect } from "bun:test"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { Effect } from "effect"
import { cliIt } from "../lib/cli-process"
import { testProviderConfig } from "../lib/test-provider"

cliIt.live(
  "task CLI requires explicit consent/backfill and preserves the existing singleton definition",
  (fixture) =>
    Effect.gen(function* () {
      const env = {
        POSITRONIC_HOME: join(fixture.home, "positronic"),
        POSITRONIC_PROJECTS: fixture.home,
        POSITRONIC_JOURNAL_OKF: "1",
        OPENCODE_DB: join(fixture.home, "db.sqlite"),
      }
      const invoke = (...args: string[]) => fixture.opencode.spawn(["heartbeat", ...args], { env })
      const absent = yield* invoke("journalize-dream", "status")
      fixture.opencode.expectExit(absent, 0, "task status")
      expect(JSON.parse(absent.stdout).task).toBeNull()
      const initial = yield* invoke("set", "--every", "90s", "--prompt", "Preserve this operator prompt")
      fixture.opencode.expectExit(initial, 0, "heartbeat set")
      const noConsent = yield* invoke("journalize-dream", "enable", "--session", "ses_a", "--backfill", "none")
      expect(noConsent.exitCode).not.toBe(0)
      const noBackfill = yield* invoke(
        "journalize-dream",
        "enable",
        "--session",
        "ses_a",
        "--acknowledge",
        "JOURNALIZE DREAM",
      )
      expect(noBackfill.exitCode).not.toBe(0)
      const enabled = yield* invoke(
        "journalize-dream",
        "enable",
        "--session",
        "ses_a",
        "--backfill",
        "none",
        "--acknowledge",
        "JOURNALIZE DREAM",
      )
      fixture.opencode.expectExit(enabled, 0, "task enable")
      expect(JSON.parse(enabled.stdout).task.enabled).toBeTrue()
      const paused = yield* invoke("journalize-dream", "pause")
      fixture.opencode.expectExit(paused, 0, "task pause")
      expect(JSON.parse(paused.stdout).task.enabled).toBeFalse()
      const final = yield* invoke("status", "--format", "json")
      fixture.opencode.expectExit(final, 0, "heartbeat preserved")
      expect(JSON.parse(final.stdout).heartbeat.heartbeat).toEqual(JSON.parse(initial.stdout).heartbeat)
    }),
  60_000,
)

cliIt.live(
  "real Heartbeat session dispatches scoped journal notes, reuses the session and owns finalization",
  (fixture) =>
    Effect.gen(function* () {
      const home = join(fixture.home, "positronic")
      yield* Effect.promise(() => mkdir(home, { mode: 0o700 }))
      const permissions = [
        "memory_retrieve",
        "memory_provenance",
        "journal_read",
        "journal_provenance",
        "journal_append",
      ]
      yield* Effect.promise(() =>
        writeFile(
          join(home, "policy.json"),
          JSON.stringify({
            trust: "minimal",
            default: "deny",
            rules: permissions.map((permission) => ({ permission, pattern: "*", action: "allow" })),
          }),
        ),
      )
      yield* fixture.llm.text("No additional work.")
      yield* fixture.llm.text("No additional work after the task.")
      const env = {
        ...process.env,
        HOME: fixture.home,
        OPENCODE_TEST_HOME: fixture.home,
        POSITRONIC_HOME: home,
        POSITRONIC_PROJECTS: fixture.home,
        POSITRONIC_JOURNAL_OKF: "1",
        OPENCODE_DB: join(fixture.home, "runtime.sqlite"),
        OPENCODE_PURE: "1",
        OPENCODE_DISABLE_AUTOUPDATE: "1",
        OPENCODE_DISABLE_MODELS_FETCH: "1",
        OPENCODE_DISABLE_DEFAULT_PLUGINS: "1",
        OPENCODE_DISABLE_EXTERNAL_SKILLS: "1",
        XDG_CONFIG_HOME: join(fixture.home, "config"),
        XDG_DATA_HOME: join(fixture.home, "data"),
        XDG_CACHE_HOME: join(fixture.home, "cache"),
        XDG_STATE_HOME: join(fixture.home, "state"),
        OPENCODE_CONFIG_CONTENT: JSON.stringify({
          ...testProviderConfig(fixture.llm.url),
          model: "test/test-model",
          experimental: { positronic: { memory: { backend: "sqlite" } } },
        }),
      }
      const child = yield* Effect.acquireRelease(
        Effect.sync(() =>
          Bun.spawn([process.execPath, join(import.meta.dir, "../fixture/dream-journal-runtime.ts")], {
            env,
            stdout: "pipe",
            stderr: "pipe",
          }),
        ),
        (child) =>
          Effect.promise(async () => {
            if (child.exitCode === null) child.kill()
            await child.exited
          }),
      )
      const result = yield* Effect.promise(async () => {
        const [exit, stdout, stderr] = await Promise.all([
          child.exited,
          new Response(child.stdout).text(),
          new Response(child.stderr).text(),
        ])
        return { exit, stdout, stderr }
      })
      if (result.exit !== 0) throw new Error(result.stderr + result.stdout)
      const body = JSON.parse(result.stdout.trim().split("\n").at(-1)!)
      expect(body).toMatchObject({
        projectCount: 1,
        globalCount: 1,
        afterRevocation: 1,
        reusedSession: true,
        firstStatus: "succeeded",
        preservedDefinition: true,
        dreamEnabled: false,
      })
      expect(body.history.toSorted()).toEqual(["failed", "succeeded"])
      expect(body.task).toEqual([
        { state: "committed", count: 2 },
        { state: "suspended", count: 1 },
      ])
      expect(JSON.stringify(yield* fixture.llm.hits)).not.toContain("Dream update attempt:")
    }),
  60_000,
)
