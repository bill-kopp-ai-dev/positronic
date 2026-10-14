import { expect } from "bun:test"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { Effect, Schema } from "effect"
import { Note } from "@positronic/journal"
import { cliIt } from "../lib/cli-process"

cliIt.live(
  "journal note CLI reaches the real authenticated server in an isolated HOME",
  (fixture) =>
    Effect.gen(function* () {
      const state = join(fixture.home, "positronic")
      yield* Effect.promise(() => mkdir(state, { mode: 0o700 }))
      yield* Effect.promise(() => writeFile(join(state, "policy.json"), JSON.stringify({ trust: "full" })))
      const env = {
        POSITRONIC_HOME: state,
        POSITRONIC_PROJECTS: fixture.home,
        POSITRONIC_JOURNAL_OKF: "1",
        POSITRONIC_MEMORY_TEST_BACKEND: "sqlite",
        OPENCODE_SERVER_PASSWORD: "journal-test-secret",
      }
      const server = yield* fixture.opencode.serve({ port: 0, env, cwd: fixture.home })
      const response = yield* Effect.promise(() => fetch(`${server.url}/experimental/positronic/journal/global/notes`))
      expect(response.status).toBe(401)
      const cli = yield* fixture.opencode.spawn(["journal", "note", "list", "global", "--server", server.url], {
        env,
        cwd: fixture.home,
      })
      fixture.opencode.expectExit(cli, 0, "journal note list")
      expect(Schema.decodeUnknownSync(Note.Page)(JSON.parse(cli.stdout)).items).toEqual([])
    }),
  30_000,
)
