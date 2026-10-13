import { describe, expect } from "bun:test"
import { Effect } from "effect"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { GlobalStorage } from "../../src/positronic/memory/global-storage"
import { memorySnapshot, seedLegacyMemory } from "../fixture/memory-legacy"
import { cliIt } from "../lib/cli-process"

for (const backend of ["graphify", "sqlite"] as const)
  describe(`${backend}: global Memory CLI`, () => {
    cliIt.live(
      "uses server HOME across cwd, rejects old mutations and performs manual evidence CAS",
      (fixture) =>
        Effect.gen(function* () {
          const env = { POSITRONIC_HOME: join(fixture.home, "positronic-home"), POSITRONIC_PROJECTS: fixture.home }
          const config = join(fixture.home, ".config", "opencode")
          yield* Effect.promise(() => mkdir(config, { recursive: true }))
          yield* Effect.promise(() =>
            writeFile(
              join(config, "opencode.json"),
              JSON.stringify({ experimental: { positronic: { memory: { backend, dream: { enabled: false } } } } }),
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
          const legacy = yield* Effect.promise(() => seedLegacyMemory(a.projectRoot, backend))
          const before = yield* Effect.promise(() => memorySnapshot(legacy.root))
          const storage = new GlobalStorage({ home: env.POSITRONIC_HOME }, { backend })
          const status = yield* spawn(["memory", "graph", "status"], fixture.home)
          fixture.opencode.expectExit(status, 0, "global status without project")
          const snapshot = JSON.parse(status.stdout)
          expect(snapshot.target).toBe("global")
          expect(snapshot.graphState).toBe("absent")
          const initial = yield* spawn(
            [
              "memory",
              "graph",
              "operate",
              "create",
              "--target",
              "global",
              "--idempotency-key",
              "cli-create",
              "--expected-revision",
              snapshot.graphRevision,
              "--source-fingerprint",
              snapshot.sourceFingerprint,
            ],
            subdir,
          )
          fixture.opencode.expectExit(initial, 0, "global create")
          expect(JSON.parse(initial.stdout).result).toBe("published")
          const file = join(fixture.home, "memory-note.txt")
          yield* Effect.promise(() => writeFile(file, "deploy verified manual evidence"))
          for (const args of [
            ["memory", "upsert", "old", "--if-absent", "--file", file],
            ["memory", "graph", "operate", "delete", "--project-key", a.projectKey, "--idempotency-key", "old-delete"],
            ["dream", "enable", "--expected-revision", "absent-v1"],
            ["dream", "run", "--force", "--idempotency-key", "old-run"],
          ])
            expect((yield* spawn(args, subdir)).exitCode).not.toBe(0)
          const saved = yield* spawn(
            [
              "memory",
              "upsert",
              "note",
              "--target",
              "global",
              "--origin-scope",
              "project",
              "--if-absent",
              "--file",
              file,
            ],
            subdir,
          )
          fixture.opencode.expectExit(saved, 0, "manual support")
          const write = JSON.parse(saved.stdout)
          expect(write.node.scope).toBe("global")
          expect(write.node.contributions[0].evidence.origin.projectKey).toBe(a.projectKey)
          const filtered = yield* spawn(["memory", "query", "--project-key", a.projectKey], b.projectRoot)
          fixture.opencode.expectExit(filtered, 0, "cross-project filter")
          expect(JSON.parse(filtered.stdout).items[0].node.id).toBe(write.node.id)
          const updated = yield* spawn(
            [
              "memory",
              "upsert",
              "note",
              "--target",
              "global",
              "--origin-scope",
              "project",
              "--expected-revision",
              write.evidenceRevision,
              "--file",
              file,
            ],
            subdir,
          )
          fixture.opencode.expectExit(updated, 0, "manual CAS")
          const stale = yield* spawn(
            [
              "memory",
              "upsert",
              "note",
              "--target",
              "global",
              "--origin-scope",
              "project",
              "--expected-revision",
              write.evidenceRevision,
              "--file",
              file,
            ],
            subdir,
          )
          expect(stale.exitCode).not.toBe(0)
          expect(stale.stderr).toContain("revision changed")
          expect((yield* storage.settings()).dreamEnabled).toBeFalse()
          expect(yield* Effect.promise(() => memorySnapshot(legacy.root))).toEqual(before)
        }),
      60000,
    )
  })
