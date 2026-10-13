import { describe, expect } from "bun:test"
import { Effect } from "effect"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { GlobalStorage } from "../../src/positronic/memory/global-storage"
import { memorySnapshot, seedLegacyMemory } from "../fixture/memory-legacy"
import { cliIt } from "../lib/cli-process"

for (const backend of ["graphify", "sqlite"] as const)
  describe(`${backend}: Memory CLI during global initialization`, () => {
    cliIt.live(
      "real processes refuse old contracts from projects and subdirectories without changing local or global state",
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
          const first = yield* Effect.promise(() => seedLegacyMemory(a.projectRoot, backend))
          const second = yield* Effect.promise(() => seedLegacyMemory(b.projectRoot, backend))
          const beforeA = yield* Effect.promise(() => memorySnapshot(first.root))
          const beforeB = yield* Effect.promise(() => memorySnapshot(second.root))
          const storage = new GlobalStorage({ home: env.POSITRONIC_HOME }, { backend })
          const absent = yield* storage.manifest()
          expect(absent.generation).toBeUndefined()
          const query = yield* spawn(["memory", "query"], subdir)
          expect(query.exitCode).not.toBe(0)
          expect(query.stderr).toContain("storage is retired")
          expect((yield* storage.manifest()).generation).toBeUndefined()
          expect(yield* Effect.promise(() => Bun.file(storage.path("manifest.json")).exists())).toBeFalse()
          yield* storage.createEmpty(absent.revision)
          const beforeGlobal = yield* Effect.promise(() => memorySnapshot(storage.root))
          const file = join(fixture.home, "attempted-write.txt")
          yield* Effect.promise(() => writeFile(file, "must not save"))
          for (const [args, cwd] of [
            [["memory", "get", "legacy-private"], b.projectRoot],
            [["memory", "upsert", "legacy-private", "--if-absent", "--file", file], a.projectRoot],
            [["memory", "graph", "status"], subdir],
            [["memory", "graph", "operate", "create", "--idempotency-key", "old-create"], subdir],
            [["dream", "status"], subdir],
            [["dream", "enable", "--expected-revision", "absent-v1"], subdir],
            [["dream", "run", "--idempotency-key", "old-dream"], subdir],
          ] as const) {
            const result = yield* spawn([...args], cwd)
            expect(result.exitCode).not.toBe(0)
            expect(result.stderr).toContain("storage is retired")
          }
          expect(yield* Effect.promise(() => memorySnapshot(first.root))).toEqual(beforeA)
          expect(yield* Effect.promise(() => memorySnapshot(second.root))).toEqual(beforeB)
          expect(yield* Effect.promise(() => memorySnapshot(storage.root))).toEqual(beforeGlobal)
          expect((yield* storage.settings()).dreamEnabled).toBeFalse()
          expect(yield* storage.coordinator()).toBeUndefined()
        }),
      60000,
    )
  })
