import { expect } from "bun:test"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { Effect } from "effect"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { schedulesApi } from "../../../tui/src/feature-plugins/positronic/schedules/api"
import { cliIt } from "../lib/cli-process"

cliIt.live(
  "schedule run keeps one identity across serve HTTP CLI and TUI API",
  (fixture) =>
    Effect.gen(function* () {
      const state = join(fixture.home, ".positronic")
      yield* Effect.promise(() => mkdir(state, { recursive: true }))
      yield* Effect.promise(() => writeFile(join(state, "policy.json"), JSON.stringify({ trust: "full" })))

      const server = yield* fixture.opencode.serve({ port: 0, env: { POSITRONIC_HOME: state, POSITRONIC_PROJECTS: fixture.home } })
      const name = `cross-surface-${crypto.randomUUID().slice(0, 8)}`
      const sessionResponse = yield* Effect.promise(() => fetch(`${server.url}/session`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-opencode-directory": fixture.home },
        body: JSON.stringify({ title: "Cross-surface session", model: { providerID: "test", id: "test-model" } }),
      }))
      expect(sessionResponse.status).toBe(200)
      const session = (yield* Effect.promise(() => sessionResponse.json())) as { id: string }
      const created = yield* fixture.opencode.spawn([
        "schedule",
        "add",
        name,
        "--once",
        new Date(Date.now() + 2_000).toISOString(),
        "--trigger",
        "wake_session",
        "--prompt",
        "Cross-surface fixture run",
        "--session",
        session.id,
      ], { env: { POSITRONIC_HOME: state, POSITRONIC_PROJECTS: fixture.home }, cwd: fixture.home })
      fixture.opencode.expectExit(created, 0, "schedule add")

      const list = yield* Effect.promise(() => fetch(`${server.url}/experimental/positronic/schedule`))
      expect(list.status).toBe(200)
      const listed = (yield* Effect.promise(() => list.json())) as { schedules: { schedule: { id: string; name: string } }[] }
      const schedule = listed.schedules.find((item) => item.schedule.name === name)?.schedule
      expect(schedule).toBeDefined()
      if (!schedule) throw new Error("cross-surface schedule was not listed")

      let run: { id: string; status: string } | undefined
      for (let attempt = 0; attempt < 25; attempt++) {
        yield* Effect.sleep("500 millis")
        const response = yield* Effect.promise(() => fetch(`${server.url}/experimental/positronic/schedule/${name}/runs`))
        const history = (yield* Effect.promise(() => response.json())) as { runs: { id: string; status: string }[] }
        run = history.runs[0]
        if (run?.status === "succeeded") break
      }
      expect(run).toMatchObject({ status: "succeeded" })
      if (!run) throw new Error("cross-surface run was not recorded")

      const cliHistory = yield* fixture.opencode.spawn(["schedule", "history", schedule.id, "--format", "json"], {
        env: { POSITRONIC_HOME: state, POSITRONIC_PROJECTS: fixture.home },
        cwd: fixture.home,
      })
      fixture.opencode.expectExit(cliHistory, 0, "schedule history")
      expect(JSON.parse(cliHistory.stdout)).toMatchObject([{ id: run.id, status: "succeeded" }])

      const tuiApi = {
        request: (path: string, init?: RequestInit) => fetch(`${server.url}${path}`, init),
      } as unknown as TuiPluginApi
      const tuiHistory = yield* Effect.promise(() => schedulesApi.history(tuiApi, name))
      expect(tuiHistory.runs[0]).toMatchObject({ id: run.id, status: "succeeded" })
    }),
  45_000,
)
