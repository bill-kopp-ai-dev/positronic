import { expect, test } from "bun:test"
import { mkdir, readdir, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { Effect, Layer } from "effect"
import { MemoryGraph } from "@positronic/memory-graphify"
import { MemoryRuntime } from "../src/positronic/memory/runtime"
import { GlobalStorage } from "../src/positronic/memory/global-storage"
import { TestConfig } from "./fixture/config"
import { tmpdir } from "./fixture/fixture"
import { memorySnapshot, seedLegacyHome, seedLegacyMemory } from "./fixture/memory-legacy"
import { admin, corpus } from "../../positronic-memory-graphify/test/fixture/global-corpus"

for (const backend of ["graphify", "sqlite"] as const) {
  const layer = MemoryRuntime.layer.pipe(
    Layer.provide(
      TestConfig.layer({
        get: () => Effect.die("project config must never initialize Memory"),
        getGlobalStrict: () =>
          Effect.succeed({ experimental: { positronic: { memory: { backend, dream: { enabled: true } } } } }),
      }),
    ),
  )
  test(`${backend}: clean runtime ignores local graphs and legacy HOME state, creates empty and survives restart`, async () => {
    await using tmp = await tmpdir()
    const home = join(tmp.path, "home")
    const projectRoot = join(tmp.path, "project")
    await mkdir(projectRoot)
    const local = await seedLegacyMemory(projectRoot, backend)
    await seedLegacyHome(home)
    const localBefore = await memorySnapshot(projectRoot)
    const legacyBefore = await Promise.all(
      ["memory.sqlite", "dream", "identity", "journals", "state.sqlite"].map(async (name) => {
        const target = join(home, name)
        return name.includes(".") ? Bun.file(target).text() : memorySnapshot(target)
      }),
    )
    const previous = process.env.POSITRONIC_HOME
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          yield* Effect.acquireRelease(
            Effect.sync(() => {
              process.env.POSITRONIC_HOME = home
            }),
            () =>
              Effect.sync(() => {
                if (previous === undefined) delete process.env.POSITRONIC_HOME
                else process.env.POSITRONIC_HOME = previous
              }),
          )
          const first = yield* Effect.scoped(
            Effect.gen(function* () {
              const authority = yield* MemoryRuntime.Storage
              const memory = yield* MemoryGraph.Service
              expect((yield* MemoryRuntime.Configuration).diagnostic).toBeUndefined()
              const storage = yield* authority.global()
              expect((yield* storage.manifest()).generation).toBeUndefined()
              expect((yield* storage.settings()).dreamEnabled).toBeFalse()
              expect(yield* storage.coordinator()).toBeUndefined()
              expect(yield* Effect.promise(() => Bun.file(storage.path("manifest.json")).exists())).toBeFalse()
              expect(yield* Effect.promise(() => readdir(home))).not.toContain("memory")
              for (const key of [projectRoot, local.owner.projectKey, "unregistered"])
                expect((yield* authority.project(key).pipe(Effect.result))._tag).toBe("Failure")
              const context = { scope: "project" as const, projectKey: local.owner.projectKey }
              const ref = { context, id: "legacy-private" }
              for (const work of [
                authority.context(context),
                memory.query(context),
                memory.retrieve(context),
                memory.get(ref),
                memory.traverse(ref, {}),
                memory.upsert({
                  ...context,
                  id: ref.id,
                  kind: "fact",
                  content: "attempted old write",
                  createdAt: "2026-01-01T00:00:00Z",
                  updatedAt: "2026-01-01T00:00:00Z",
                }),
                memory.delete(ref),
              ]) {
                const refused = yield* work.pipe(Effect.result)
                expect(refused._tag).toBe("Failure")
                if (refused._tag === "Failure") expect(refused.failure.message).toContain("storage is retired")
              }
              const absent = yield* storage.manifest()
              expect(yield* Effect.promise(() => readdir(home))).not.toContain("memory")
              const created = yield* storage.createEmpty(absent.revision)
              expect((yield* storage.read((lease) => lease!.memory.query(admin))).authorizedTotal).toBe(0)
              expect(yield* Effect.promise(() => readdir(storage.path("generations")))).toEqual([created.generation!])
              expect(
                yield* Effect.promise(() =>
                  Bun.file(join(storage.generationPath(created.generation!), "dream", "status.json")).exists(),
                ),
              ).toBeFalse()
              expect((yield* storage.createEmpty(created.revision).pipe(Effect.result))._tag).toBe("Failure")
              expect((yield* storage.createEmpty(absent.revision).pipe(Effect.result))._tag).toBe("Failure")
              yield* storage.mutate((lease) => lease.memory.commit(corpus()[0], admin))
              const manifest = yield* storage.manifest()
              const settings = yield* storage.settings()
              yield* storage.setDreamEnabled(true, settings.revision)
              const reservation = yield* storage.reserveAutomaticCheck(1000)
              expect(reservation.reserved).toBeTrue()
              if (reservation.reserved) yield* storage.finishAutomaticCheck(reservation.reservation, true, 2000)
              process.env.POSITRONIC_HOME = join(tmp.path, "different-home")
              expect((yield* authority.global()).home).toBe(home)
              return { manifest, settings: yield* storage.settings(), coordinator: yield* storage.coordinator() }
            }).pipe(Effect.provide(layer)),
          )
          process.env.POSITRONIC_HOME = home
          yield* Effect.scoped(
            Effect.gen(function* () {
              const authority = yield* MemoryRuntime.Storage
              const storage = yield* authority.global()
              expect(yield* storage.manifest()).toEqual(first.manifest)
              expect(yield* storage.settings()).toEqual(first.settings)
              expect(yield* storage.coordinator()).toEqual(first.coordinator)
              expect((yield* storage.read((lease) => lease!.memory.query(admin))).authorizedTotal).toBe(1)
            }).pipe(Effect.provide(layer)),
          )
        }),
      ),
    )
    expect(await memorySnapshot(projectRoot)).toEqual(localBefore)
    expect(
      await Promise.all(
        ["memory.sqlite", "dream", "identity", "journals", "state.sqlite"].map(async (name) => {
          const target = join(home, name)
          return name.includes(".") ? Bun.file(target).text() : memorySnapshot(target)
        }),
      ),
    ).toEqual(legacyBefore)
  })

  test(`${backend}: incompatible global artifacts block startup and initial create without changing files`, async () => {
    await using tmp = await tmpdir()
    const home = join(tmp.path, "home")
    const storage = new GlobalStorage({ home }, { backend })
    await mkdir(storage.root, { recursive: true, mode: 0o700 })
    await writeFile(storage.path(backend === "sqlite" ? "memory.sqlite" : "graph.json"), "legacy artifact", {
      mode: 0o600,
    })
    const before = await memorySnapshot(home)
    const previous = process.env.POSITRONIC_HOME
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          yield* Effect.acquireRelease(
            Effect.sync(() => {
              process.env.POSITRONIC_HOME = home
            }),
            () =>
              Effect.sync(() => {
                if (previous === undefined) delete process.env.POSITRONIC_HOME
                else process.env.POSITRONIC_HOME = previous
              }),
          )
          yield* Effect.gen(function* () {
            const settings = yield* MemoryRuntime.Configuration
            expect(settings.diagnostic).toContain("incompatible global memory artifacts")
            const authority = yield* MemoryRuntime.Storage
            expect((yield* authority.global().pipe(Effect.result))._tag).toBe("Failure")
            expect((yield* authority.project("any-project").pipe(Effect.result))._tag).toBe("Failure")
            expect((yield* storage.createEmpty("absent-global-v2").pipe(Effect.result))._tag).toBe("Failure")
          }).pipe(Effect.provide(layer))
        }),
      ),
    )
    expect(await memorySnapshot(home)).toEqual(before)
  })

  test(`${backend}: concurrent first creates publish exactly one empty generation`, async () => {
    await using tmp = await tmpdir()
    const home = join(tmp.path, "home")
    const first = new GlobalStorage({ home }, { backend })
    const second = new GlobalStorage({ home }, { backend })
    const absent = await Effect.runPromise(first.manifest())
    const results = await Effect.runPromise(
      Effect.all(
        [
          first.createEmpty(absent.revision).pipe(Effect.result),
          second.createEmpty(absent.revision).pipe(Effect.result),
        ],
        { concurrency: "unbounded" },
      ),
    )
    expect(results.filter((result) => result._tag === "Success")).toHaveLength(1)
    const rejected = results.find((result) => result._tag === "Failure")
    expect(rejected?._tag).toBe("Failure")
    if (rejected?._tag === "Failure") expect(["conflict", "busy"]).toContain(rejected.failure.reason)
    const manifest = await Effect.runPromise(first.manifest())
    expect(await readdir(first.path("generations"))).toEqual([manifest.generation!])
    expect((await Effect.runPromise(second.read((lease) => lease!.memory.query(admin)))).authorizedTotal).toBe(0)
  })

  test(`${backend}: archive recovers a failed runtime without restart and permits manual publication`, async () => {
    await using tmp = await tmpdir()
    const home = join(tmp.path, "home")
    const storage = new GlobalStorage({ home }, { backend })
    await mkdir(storage.root, { recursive: true, mode: 0o700 })
    await writeFile(storage.path("graph.json"), "legacy artifact", { mode: 0o600 })
    const previous = process.env.POSITRONIC_HOME
    process.env.POSITRONIC_HOME = home
    try {
      await Effect.runPromise(
        Effect.gen(function* () {
          const settings = yield* MemoryRuntime.Configuration
          const authority = yield* MemoryRuntime.Storage
          expect(settings.diagnostic).toBeDefined()
          expect((yield* authority.global().pipe(Effect.result))._tag).toBe("Failure")
          const archived = yield* storage.archiveLegacy()
          expect(archived.renamed).toContain("graph.json")
          const recovered = yield* authority.global()
          expect(settings.diagnostic).toBeUndefined()
          const absent = yield* recovered.manifest()
          expect(absent.generation).toBeUndefined()
          const published = yield* recovered.createEmpty(absent.revision)
          expect((yield* (yield* authority.global()).manifest()).generation).toBe(published.generation)
          expect(yield* Effect.promise(() => Bun.file(join(archived.archive, "graph.json")).text())).toBe(
            "legacy artifact",
          )
        }).pipe(Effect.provide(layer)),
      )
    } finally {
      if (previous === undefined) delete process.env.POSITRONIC_HOME
      else process.env.POSITRONIC_HOME = previous
    }
  })

  for (const artifact of ["manifest", "settings", "coordinator", "published-graph", "missing-graph"] as const)
    test(`${backend}: startup blocks incompatible ${artifact} without repairing or resetting storage`, async () => {
      await using tmp = await tmpdir()
      const home = join(tmp.path, "home")
      const storage = new GlobalStorage({ home }, { backend })
      const created = await Effect.runPromise(
        storage.createEmpty((await Effect.runPromise(storage.manifest())).revision),
      )
      const graph =
        backend === "sqlite"
          ? join(storage.generationPath(created.generation!), "memory.sqlite")
          : join(storage.generationPath(created.generation!), "graphify", "global", "graph.json")
      if (artifact === "missing-graph") await rm(graph)
      else
        await writeFile(
          artifact === "published-graph" ? graph : storage.path(`${artifact}.json`),
          JSON.stringify({ version: 1, dreamEnabled: true, oldCheckpoint: "must not import" }),
          { mode: 0o600 },
        )
      const before = await memorySnapshot(home)
      const previous = process.env.POSITRONIC_HOME
      await Effect.runPromise(
        Effect.scoped(
          Effect.gen(function* () {
            yield* Effect.acquireRelease(
              Effect.sync(() => {
                process.env.POSITRONIC_HOME = home
              }),
              () =>
                Effect.sync(() => {
                  if (previous === undefined) delete process.env.POSITRONIC_HOME
                  else process.env.POSITRONIC_HOME = previous
                }),
            )
            yield* Effect.gen(function* () {
              expect((yield* MemoryRuntime.Configuration).diagnostic).toBeDefined()
              const authority = yield* MemoryRuntime.Storage
              expect((yield* authority.global().pipe(Effect.result))._tag).toBe("Failure")
              expect((yield* storage.createEmpty(created.revision).pipe(Effect.result))._tag).toBe("Failure")
            }).pipe(Effect.provide(layer))
          }),
        ),
      )
      expect(await memorySnapshot(home)).toEqual(before)
    })
}
