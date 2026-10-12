import { describe, expect } from "bun:test"
import { Effect } from "effect"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { cliIt } from "../lib/cli-process"

for (const backend of ["graphify", "sqlite"] as const)
  describe(`${backend}: project Memory CLI`, () => {
    cliIt.live(
      "real commands isolate projects, converge subdirectories and reject global context",
      (fixture) =>
        Effect.gen(function* () {
          const env = {
            POSITRONIC_HOME: join(fixture.home, "positronic-home"),
            POSITRONIC_PROJECTS: fixture.home,
          }
          const config = join(fixture.home, ".config", "opencode")
          yield* Effect.promise(() => mkdir(config, { recursive: true }))
          yield* Effect.promise(() =>
            writeFile(
              join(config, "opencode.json"),
              JSON.stringify({
                experimental: { positronic: { memory: { backend, dream: { enabled: false } } } },
              }),
            ),
          )
          const spawn = (args: string[], cwd?: string) => fixture.opencode.spawn(args, { env, cwd })
          const create = (name: string) =>
            spawn(["projects", "create", name, "--skip-git", "--format", "json"]).pipe(
              Effect.map((result) => {
                fixture.opencode.expectExit(result, 0, "projects create")
                return JSON.parse(result.stdout) as { projectRoot: string; projectKey: string }
              }),
            )
          const a = yield* create("memory-a")
          const b = yield* create("memory-b")
          const subdir = join(a.projectRoot, "src")
          yield* Effect.promise(() => mkdir(subdir))
          const empty = yield* spawn(["memory", "query"], subdir)
          fixture.opencode.expectExit(empty, 0, "read before graph initialization")
          expect(JSON.parse(empty.stdout).items).toEqual([])
          expect(
            yield* Effect.promise(() =>
              Bun.file(join(a.projectRoot, ".positronic", "memory", "manifest.json")).exists(),
            ),
          ).toBeFalse()
          for (const [project, content] of [
            [a, "private-a"],
            [b, "private-b"],
          ] as const) {
            const file = join(fixture.home, `${content}.txt`)
            yield* Effect.promise(() => writeFile(file, content))
            const saved = yield* spawn(["memory", "upsert", "same", "--if-absent", "--file", file], project.projectRoot)
            fixture.opencode.expectExit(saved, 0, "technical graph initialization")
          }
          const read = yield* spawn(["memory", "get", "same"], subdir)
          fixture.opencode.expectExit(read, 0, "get after process restart from subdirectory")
          expect(JSON.parse(read.stdout).node.content).toBe("private-a")
          const other = yield* spawn(["memory", "get", "same"], b.projectRoot)
          fixture.opencode.expectExit(other, 0, "get other project")
          expect(JSON.parse(other.stdout).node.content).toBe("private-b")
          const global = yield* spawn(["memory", "query", "--scope", "global"], subdir)
          expect(global.exitCode).not.toBe(0)
          expect(global.stderr).toContain("Global Memory is unavailable")
          const unregistered = yield* spawn(["memory", "query"])
          expect(unregistered.exitCode).not.toBe(0)
          const status = yield* spawn(["dream", "status"], subdir)
          fixture.opencode.expectExit(status, 0, "project Dream status")
          const dreamStatus = JSON.parse(status.stdout) as { enabled: boolean; settingsRevision: string }
          expect(dreamStatus).toMatchObject({ enabled: true })
          const disabled = yield* spawn(
            ["dream", "disable", "--expected-revision", dreamStatus.settingsRevision],
            subdir,
          )
          fixture.opencode.expectExit(disabled, 0, "disable automatic Dream")
          const disabledStatus = yield* spawn(["dream", "status"], subdir)
          expect(JSON.parse(disabledStatus.stdout)).toMatchObject({ enabled: false, running: false })
          const noop = yield* spawn(["dream", "run", "--idempotency-key", "no-sources"], subdir)
          fixture.opencode.expectExit(noop, 0, "Dream without pending sources")
          const runs = yield* spawn(["dream", "runs"], subdir)
          fixture.opencode.expectExit(runs, 0, "project Dream history")
          expect(JSON.parse(runs.stdout)).toMatchObject([{ projectKey: a.projectKey, state: "success" }])
          expect(
            yield* Effect.promise(() => Bun.file(join(env.POSITRONIC_HOME, "memory", "memory.sqlite")).exists()),
          ).toBeFalse()
          expect(
            yield* Effect.promise(() => Bun.file(join(env.POSITRONIC_HOME, "dream", "status.json")).exists()),
          ).toBeFalse()
        }),
      60000,
    )
  })
