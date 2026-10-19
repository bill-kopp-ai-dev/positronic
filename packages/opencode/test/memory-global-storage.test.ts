import { expect, test } from "bun:test"
import { mkdir, readFile, stat, symlink, chmod } from "node:fs/promises"
import { join } from "node:path"
import { Effect } from "effect"
import { Deferred } from "effect"
import { GlobalStorage } from "../src/positronic/memory/global-storage"
import { tmpdir } from "./fixture/fixture"
import { corpus, admin } from "../../positronic-memory-graphify/test/fixture/global-corpus"

for (const backend of ["graphify", "sqlite"] as const) {
  test(`${backend}: absent server HOME is read-only; create, CAS, restart and separate HOMEs`, async () => {
    await using tmp = await tmpdir()
    const home = join(tmp.path, "not-created", "home")
    const storage = new GlobalStorage({ home }, { backend })
    await Effect.runPromise(
      Effect.gen(function* () {
        const absent = yield* storage.manifest()
        expect(absent.generation).toBeUndefined()
        expect(yield* storage.read((lease) => Effect.succeed(lease))).toBeUndefined()
        expect((yield* storage.settings()).dreamEnabled).toBeFalse()
        expect((yield* storage.settings()).intervalHours).toBe(6)
        expect((yield* storage.settings()).budget.maxAnalysisCalls).toBe(200)
        expect((yield* storage.settings()).sources.includeGlobal).toBeTrue()
        expect(
          yield* Effect.promise(() =>
            stat(home)
              .then(() => true)
              .catch(() => false),
          ),
        ).toBeFalse()
        const generation = crypto.randomUUID()
        yield* storage.initializeGeneration(generation)
        yield* storage.generation(generation, (lease) =>
          Effect.gen(function* () {
            for (const input of corpus()) yield* lease.memory.commit(input, admin)
          }),
        )
        const manifest = yield* storage.publish(generation, absent.revision)
        expect(manifest.generation).toBe(generation)
        expect((yield* storage.publish(generation, absent.revision).pipe(Effect.result))._tag).toBe("Failure")
        const reopened = new GlobalStorage({ home }, { backend })
        expect(yield* reopened.manifest()).toEqual(manifest)
        expect((yield* reopened.read((lease) => lease!.memory.query(admin))).authorizedTotal).toBe(2)
        const other = new GlobalStorage({ home: join(tmp.path, "other-home") }, { backend })
        expect((yield* other.manifest()).generation).toBeUndefined()
        expect(
          (yield* new GlobalStorage({ home }, { backend: backend === "sqlite" ? "graphify" : "sqlite" })
            .manifest()
            .pipe(Effect.result))._tag,
        ).toBe("Failure")
        expect((yield* Effect.promise(() => stat(storage.root))).mode & 0o777).toBe(0o700)
        expect((yield* Effect.promise(() => stat(storage.path("manifest.json")))).mode & 0o777).toBe(0o600)
      }),
    )
  })
  test(`${backend}: replacing publication retains live leases and invalidates node/cursor tokens`, async () => {
    await using tmp = await tmpdir()
    const storage = new GlobalStorage({ home: join(tmp.path, "home") }, { backend })
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const firstID = crypto.randomUUID()
          yield* storage.initializeGeneration(firstID)
          yield* storage.generation(firstID, (lease) =>
            Effect.gen(function* () {
              for (const input of corpus()) yield* lease.memory.commit(input, admin)
            }),
          )
          const first = yield* storage.publish(firstID, (yield* storage.manifest()).revision)
          const ready = yield* Deferred.make<void>()
          const resume = yield* Deferred.make<void>()
          const reader = yield* storage
            .read((lease) =>
              Effect.gen(function* () {
                const view = yield* lease!.memory.query(admin, { limit: 1 })
                yield* Deferred.succeed(ready, undefined)
                yield* Deferred.await(resume)
                const repeated = yield* lease!.memory.query(admin, { limit: 1 })
                expect(repeated).toEqual(view)
                return view
              }),
            )
            .pipe(Effect.forkChild)
          yield* Deferred.await(ready)
          const secondID = crypto.randomUUID()
          yield* storage.copyGeneration(firstID, secondID)
          yield* storage.publish(secondID, first.revision)
          yield* Deferred.succeed(resume, undefined)
          const { Fiber } = yield* Effect.promise(() => import("effect"))
          const old = yield* Fiber.join(reader)
          const current = yield* storage.read((lease) => lease!.memory.query(admin, { limit: 1 }))
          expect(current.nodes[0].revision).not.toBe(old.nodes[0].revision)
          expect(
            (yield* storage
              .read((lease) => lease!.memory.query(admin, { limit: 1, cursor: old.nextCursor }))
              .pipe(Effect.result))._tag,
          ).toBe("Failure")
          expect(yield* Effect.promise(() => stat(storage.generationPath(firstID)).then(() => true))).toBeTrue()
        }),
      ),
    )
  })
  test(`${backend}: global mutation locks, revision invalidation and durable Dream gate`, async () => {
    await using tmp = await tmpdir()
    const storage = new GlobalStorage({ home: join(tmp.path, "home") }, { backend })
    await Effect.runPromise(
      Effect.gen(function* () {
        expect((yield* storage.mutate(() => Effect.void).pipe(Effect.result))._tag).toBe("Failure")
        const id = crypto.randomUUID()
        yield* storage.initializeGeneration(id)
        yield* storage.publish(id, (yield* storage.manifest()).revision)
        const before = yield* storage.manifest()
        yield* storage.mutate((lease) => lease.memory.commit(corpus()[0], admin))
        expect((yield* storage.manifest()).revision).not.toBe(before.revision)
        const locked = yield* storage.lock(storage.mutate(() => Effect.void).pipe(Effect.result))
        expect(locked._tag).toBe("Failure")
        if (locked._tag === "Failure") expect(locked.failure.reason).toBe("busy")
        const initial = yield* storage.settings()
        expect((yield* storage.reserveAutomaticCheck(1000)).reserved).toBeFalse()
        yield* storage.setDreamEnabled(true, initial.revision)
        expect((yield* storage.setDreamEnabled(false, initial.revision).pipe(Effect.result))._tag).toBe("Failure")
        const reopened = new GlobalStorage({ home: storage.home }, { backend })
        expect((yield* reopened.settings()).dreamEnabled).toBeTrue()
        const first = yield* storage.reserveAutomaticCheck(1000)
        expect(first.reserved).toBeTrue()
        expect((yield* reopened.reserveAutomaticCheck(1000)).reserved).toBeFalse()
        if (first.reserved) yield* reopened.finishAutomaticCheck(first.reservation, true, 2000)
        expect((yield* storage.coordinator())?.lastSuccessfulUpdateAt).toBe(2000)
      }),
    )
  })
}

test("global authority rejects noncanonical HOME, symlinks, insecure paths and incompatible artifacts without reset", async () => {
  await using tmp = await tmpdir()
  const home = join(tmp.path, "home")
  await mkdir(home, { mode: 0o700 })
  await symlink(home, join(tmp.path, "link"))
  await Effect.runPromise(
    Effect.gen(function* () {
      const linked = new GlobalStorage({ home: join(tmp.path, "link") })
      expect((yield* linked.manifest().pipe(Effect.result))._tag).toBe("Failure")
      const malformed = new GlobalStorage({ home: home + "/../home" })
      expect((yield* malformed.manifest().pipe(Effect.result))._tag).toBe("Failure")
      const storage = new GlobalStorage({ home })
      yield* Effect.promise(() => mkdir(storage.root, { mode: 0o700 }))
      yield* Effect.promise(() => Bun.write(storage.path("graph.json"), '{"old":"preserve"}'))
      yield* Effect.promise(() => chmod(storage.path("graph.json"), 0o600))
      const bytes = yield* Effect.promise(() => readFile(storage.path("graph.json")))
      expect((yield* storage.manifest().pipe(Effect.result))._tag).toBe("Failure")
      expect(yield* Effect.promise(() => readFile(storage.path("graph.json")))).toEqual(bytes)
      yield* Effect.promise(() => chmod(storage.root, 0o755))
      expect((yield* storage.guard().pipe(Effect.result))._tag).toBe("Failure")
    }),
  )
})
test("archiveLegacy moves unrecognized entries out of the way and unblocks fresh publication", async () => {
  await using tmp = await tmpdir()
  const home = join(tmp.path, "home")
  const storage = new GlobalStorage({ home })
  await Effect.runPromise(
    Effect.gen(function* () {
      yield* Effect.promise(() => mkdir(storage.root, { recursive: true, mode: 0o700 }))
      yield* Effect.promise(() => Bun.write(storage.path("graph.json"), '{"legacy":"preserve"}'))
      yield* Effect.promise(() => Bun.write(storage.path("audit.jsonl"), '{"ts":"legacy"}\n'))
      expect((yield* storage.manifest().pipe(Effect.result))._tag).toBe("Failure")
      const result = yield* storage.archiveLegacy()
      expect(result.renamed.toSorted()).toEqual(["audit.jsonl", "graph.json"])
      expect(result.archive).toContain(`${home}/memory.`)
      expect(result.archive.endsWith(".bak")).toBeTrue()
      expect((yield* Effect.promise(() => stat(join(result.archive, "graph.json")))).isFile()).toBeTrue()
      const absent = yield* storage.manifest()
      expect(absent.generation).toBeUndefined()
      const created = yield* storage.createEmpty(absent.revision)
      expect(created.generation).toBeDefined()
    }),
  )
  const follow = new GlobalStorage({ home })
  const followManifest = await Effect.runPromise(follow.manifest())
  expect(followManifest.generation).toBeDefined()
})
test("archiveLegacy distinguishes absent storage from filesystem failures", async () => {
  await using tmp = await tmpdir()
  const storage = new GlobalStorage({ home: join(tmp.path, "home") })
  const absent = await Effect.runPromise(storage.archiveLegacy().pipe(Effect.result))
  expect(absent._tag).toBe("Failure")
  if (absent._tag === "Failure") expect(absent.failure.reason).toBe("not-found")
  await mkdir(storage.home, { mode: 0o700 })
  await Bun.write(storage.root, "not a directory")
  const invalid = await Effect.runPromise(storage.archiveLegacy().pipe(Effect.result))
  expect(invalid._tag).toBe("Failure")
  if (invalid._tag === "Failure") expect(invalid.failure.reason).toBe("io")
  expect(await Bun.file(storage.root).text()).toBe("not a directory")
})
test("corrupt versioned global settings and lost published artifact block reads and preserve state", async () => {
  await using tmp = await tmpdir()
  const storage = new GlobalStorage({ home: join(tmp.path, "home") })
  await Effect.runPromise(
    Effect.gen(function* () {
      const id = crypto.randomUUID()
      yield* storage.initializeGeneration(id)
      yield* storage.publish(id, (yield* storage.manifest()).revision)
      const { rm } = yield* Effect.promise(() => import("node:fs/promises"))
      yield* Effect.promise(() => rm(join(storage.generationPath(id), "graphify", "global", "graph.json")))
      expect((yield* storage.read(() => Effect.succeed("should not execute")).pipe(Effect.result))._tag).toBe("Failure")
      expect(
        yield* Effect.promise(() =>
          Bun.file(join(storage.generationPath(id), "graphify", "global", "graph.json")).exists(),
        ),
      ).toBeFalse()
      yield* Effect.promise(() =>
        Bun.write(storage.path("settings.json"), JSON.stringify({ version: 1, dreamEnabled: true })),
      )
      yield* Effect.promise(() => chmod(storage.path("settings.json"), 0o600))
      expect((yield* storage.manifest().pipe(Effect.result))._tag).toBe("Failure")
      expect((yield* storage.setDreamEnabled(false, "absent-global-v2").pipe(Effect.result))._tag).toBe("Failure")
    }),
  )
})
