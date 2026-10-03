import { expect } from "bun:test"
import { Effect } from "effect"
import { cliIt } from "../lib/cli-process"
import { join } from "node:path"

cliIt.live("heartbeat CLI manages the current directory's session", (fixture) =>
  Effect.gen(function* () {
    // The test preload sets OPENCODE_DB=:memory:; these subprocesses must share a file.
    const env = { OPENCODE_DB: join(fixture.home, "opencode.db") }
    const server = yield* fixture.opencode.serve({ env })
    const created = yield* Effect.promise(() => fetch(`${server.url}/session`, {
      method: "POST", headers: { "x-opencode-directory": fixture.home },
    }))
    expect(created.status).toBe(200)
    const session = (yield* Effect.promise(() => created.json())) as { id: string; directory: string }
    expect(session.directory).toBe(fixture.home)
    const invoke = (action: string, ...rest: string[]) => fixture.opencode.spawn([
      "heartbeat", action, "--session", session.id, ...rest,
    ], { env })

    const absent = yield* invoke("status", "--format", "json")
    fixture.opencode.expectExit(absent, 0, "heartbeat status absent")
    expect(JSON.parse(absent.stdout.trim())).toEqual({ heartbeat: null })

    const invalid = yield* invoke("set", "--every", "59s", "--prompt", "Check CI")
    expect(invalid.exitCode).not.toBe(0)
    const set = yield* invoke("set", "--every", "90s", "--prompt", "Check CI")
    fixture.opencode.expectExit(set, 0, "heartbeat set")
    expect(JSON.parse(set.stdout.trim()).heartbeat.everyMs).toBe(90_000)

    const paused = yield* invoke("pause")
    fixture.opencode.expectExit(paused, 0, "heartbeat pause")
    expect(JSON.parse(paused.stdout.trim()).heartbeat.enabled).toBeFalse()
    const resumed = yield* invoke("resume")
    fixture.opencode.expectExit(resumed, 0, "heartbeat resume")
    expect(JSON.parse(resumed.stdout.trim()).heartbeat.enabled).toBeTrue()
    const history = yield* invoke("history", "--format", "json")
    fixture.opencode.expectExit(history, 0, "heartbeat history")
    expect(JSON.parse(history.stdout.trim())).toEqual({ runs: [] })
    const cleared = yield* invoke("clear")
    fixture.opencode.expectExit(cleared, 0, "heartbeat clear")
    expect(JSON.parse(cleared.stdout.trim())).toEqual({ cleared: true })
  }), 60_000)
