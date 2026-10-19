import { describe, expect, test } from "bun:test"
import { mkdir, readdir, stat, symlink } from "node:fs/promises"
import { join } from "node:path"
import { hostname } from "node:os"
import { Deferred, Effect, Fiber } from "effect"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { LayerNode } from "@positronic/runtime/layer-node"
import { MemoryGraph } from "@positronic/memory-graphify"
import { Projects } from "@positronic/projects"
import { ProjectStorage, resolveOwner, writeJSON, type Manifest } from "../src/positronic/memory/project-storage"
import { GraphOperations, type Dependencies, type Request } from "../src/positronic/memory/graph-operations"
import { DreamStore } from "../src/positronic/memory/dream-store"
import { type Candidate } from "../src/positronic/memory/dream-pipeline"
import { tmpdir } from "./fixture/fixture"
const fs = LayerNode.compile(FSUtil.node)
const settings = {
  enabled: false,
  intervalHours: 6,
  minAgeMinutes: 60,
  maxSessions: 2,
  analysisTimeout: 100,
  maxDuration: 10000,
  maxInput: 12000,
  maxOutput: 1024,
  historyLimit: 100,
}
const candidate = (id: string, revision = "v1"): Candidate => ({
  id,
  title: id,
  revision,
  transcript: `source ${id} ${revision}`,
  updatedAt: revision === "v1" ? 100 : 200,
})
const node = (key: string, id: string, content = id): MemoryGraph.MemoryNode => ({
  scope: "project",
  projectKey: key,
  id,
  kind: "fact",
  content,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
})
function fixture(root: string, backend: "graphify" | "sqlite") {
  const owner = { projectRoot: root, projectKey: Projects.Paths.projectKeyForPath(root) }
  const storage = new ProjectStorage(owner, { backend })
  const operations = new GraphOperations(storage, settings)
  let sources: Candidate[] = [
    candidate("one"),
    candidate("two"),
    candidate("three"),
    candidate("four"),
    candidate("five"),
  ]
  let calls = 0
  let fail = false
  const deps: Dependencies = {
    settings,
    sources: (prior) => Effect.succeed(sources.filter((source) => prior?.checkpoints[source.id] !== source.revision)),
    load: (source) => Effect.succeed(sources.find((item) => item.id === source.id)),
    current: (source) =>
      Effect.succeed(sources.some((item) => item.id === source.id && item.revision === source.revision)),
    analyze: (source) =>
      Effect.sync(() => {
        calls++
        if (fail) throw new Error("injected analysis fault")
        return { summary: `summary ${source.transcript}`, entities: ["API"], frictions: [], tokens: 4, cost: 0.01 }
      }),
    propose: () => Effect.die("no frictions"),
  }
  const request = (action: Request["action"], extra: Partial<Request> = {}) =>
    storage.manifest().pipe(
      Effect.map(
        (base): Request => ({
          action,
          projectKey: owner.projectKey,
          idempotencyKey: crypto.randomUUID(),
          ...(action === "delete" || action === "recreate"
            ? {
                expectedRevision: base.revision,
                confirmation: { action, projectKey: owner.projectKey, revision: base.revision },
              }
            : {}),
          ...extra,
        }),
      ),
    )
  const operate = (action: Request["action"], extra: Partial<Request> = {}) =>
    request(action, extra).pipe(
      Effect.flatMap((request) => operations.submit(request)),
      Effect.flatMap((op) => operations.execute(op.id, deps)),
    )
  return {
    owner,
    storage,
    operations,
    deps,
    request,
    operate,
    calls: () => calls,
    sources: () => sources,
    setSources: (next: Candidate[]) => {
      sources = next
    },
    fault: (value: boolean) => {
      fail = value
    },
  }
}
for (const backend of ["graphify", "sqlite"] as const)
  describe(`${backend}: project generations`, () => {
    test("read-only absence, technical initialization, isolation, permissions and restart", async () => {
      await using a = await tmpdir()
      await using b = await tmpdir()
      const first = fixture(a.path, backend),
        second = fixture(b.path, backend)
      expect(
        (
          await Effect.runPromise(
            first.storage.read((lease) => lease.memory.query({ scope: "project", projectKey: first.owner.projectKey })),
          )
        ).items,
      ).toEqual([])
      expect(await Bun.file(first.storage.path("manifest.json")).exists()).toBeFalse()
      expect(await readdir(a.path)).not.toContain(".positronic")
      await Effect.runPromise(
        first.storage.mutate(
          (lease) => lease.memory.upsert(node(first.owner.projectKey, "same", "private-a"), { ifAbsent: true }),
          true,
        ),
      )
      await Effect.runPromise(
        second.storage.mutate(
          (lease) => lease.memory.upsert(node(second.owner.projectKey, "same", "private-b"), { ifAbsent: true }),
          true,
        ),
      )
      const restarted = fixture(a.path, backend)
      const ref = { context: { scope: "project" as const, projectKey: first.owner.projectKey }, id: "same" }
      expect((await Effect.runPromise(restarted.storage.read((lease) => lease.memory.get(ref)))).node.content).toBe(
        "private-a",
      )
      expect(
        (
          await Effect.runPromise(
            second.storage.read((lease) =>
              lease.memory.get({ ...ref, context: { ...ref.context, projectKey: second.owner.projectKey } }),
            ),
          )
        ).node.content,
      ).toBe("private-b")
      expect((await stat(first.storage.path("manifest.json"))).mode & 0o777).toBe(0o600)
      expect((await stat(first.storage.root)).mode & 0o777).toBe(0o700)
      const generation = (await Effect.runPromise(first.storage.manifest())).generation!
      if (backend === "sqlite") {
        // A fresh connection after every lease proves the closed file can be opened again.
        expect((await stat(join(first.storage.generationPath(generation), "memory.sqlite"))).mode & 0o777).toBe(0o600)
      }
    })
    test("multi-batch create/update and newer Dream evidence replace observations", async () => {
      await using tmp = await tmpdir()
      const f = fixture(tmp.path, backend)
      const created = await Effect.runPromise(f.operate("create"))
      expect(created).toMatchObject({
        state: "success",
        result: "published",
        processed: 5,
        batches: 3,
        analysisCalls: 5,
      })
      expect(f.calls()).toBe(5)
      const ref = { context: { scope: "project" as const, projectKey: f.owner.projectKey }, id: "dream-session-one" }
      const original = await Effect.runPromise(f.storage.read((lease) => lease.memory.get(ref)))
      const noop = await Effect.runPromise(f.operate("update"))
      expect(noop.result).toBe("no-op")
      expect(f.calls()).toBe(5)
      f.setSources([candidate("one", "v2"), ...f.sources().slice(1)])
      expect((await Effect.runPromise(f.operate("update"))).result).toBe("published")
      const updated = await Effect.runPromise(f.storage.read((lease) => lease.memory.get(ref)))
      expect(updated.node.content).toContain("v2")
      expect(updated.revision).not.toBe(original.revision)
      await Effect.runPromise(
        f.storage.mutate((lease) =>
          lease.memory.upsert(
            { ...updated.node, content: "human correction", metadata: { source: "operator" } },
            { expectedRevision: updated.revision },
          ),
        ),
      )
      f.setSources([{ ...candidate("one", "v3"), updatedAt: 300 }, ...f.sources().slice(1)])
      await Effect.runPromise(f.operate("update"))
      expect((await Effect.runPromise(f.storage.read((lease) => lease.memory.get(ref)))).node.content).toBe(
        "human correction",
      )
    })
    test("failed rebuild preserves graph, bounded resume completes and replay has no duplicate effects", async () => {
      await using tmp = await tmpdir()
      const f = fixture(tmp.path, backend)
      await Effect.runPromise(f.operate("create"))
      const base = await Effect.runPromise(f.storage.manifest())
      const input = await Effect.runPromise(f.request("recreate", { budget: { maxBatches: 1 } }))
      const submitted = await Effect.runPromise(f.operations.submit(input))
      const partial = await Effect.runPromise(f.operations.execute(submitted.id, f.deps))
      expect(partial).toMatchObject({ state: "partial", resumable: true, processed: 2, batches: 1 })
      expect(await Effect.runPromise(f.storage.manifest())).toEqual(base)
      expect((await Effect.runPromise(f.operations.submit(input))).id).toBe(submitted.id)
      expect((await Effect.runPromise(f.operations.execute(submitted.id, f.deps))).state).toBe("partial")
      expect(f.calls()).toBe(7)
      const resumed = await Effect.runPromise(f.operate("recreate", { resumeOperationID: partial.id }))
      expect(resumed).toMatchObject({ state: "success", processed: 5, batches: 2, analysisCalls: 3 })
      expect(f.calls()).toBe(10)
      expect((await Effect.runPromise(f.storage.manifest())).generation).not.toBe(base.generation)
      const failBase = await Effect.runPromise(f.storage.manifest())
      f.fault(true)
      await expect(Effect.runPromise(f.operate("recreate"))).rejects.toThrow("injected analysis fault")
      expect(await Effect.runPromise(f.storage.manifest())).toEqual(failBase)
      const failed = (await Effect.runPromise(f.operations.list())).findLast(
        (op) => op.state === "partial" && !op.discarded,
      )!
      f.fault(false)
      expect((await Effect.runPromise(f.operate("recreate", { resumeOperationID: failed.id }))).state).toBe("success")
    })
    test("source changes invalidate staging; concurrent technical mutations conflict with resumed base", async () => {
      await using tmp = await tmpdir()
      const f = fixture(tmp.path, backend)
      await Effect.runPromise(f.operate("create"))
      const base = await Effect.runPromise(f.storage.manifest())
      const partial = await Effect.runPromise(f.operate("recreate", { budget: { maxBatches: 1 } }))
      f.setSources([candidate("one", "v2"), ...f.sources().slice(1)])
      const changed = await Effect.runPromise(f.operate("recreate", { resumeOperationID: partial.id }))
      expect(changed).toMatchObject({ state: "partial", resumable: false })
      expect(await Effect.runPromise(f.storage.manifest())).toEqual(base)
      const next = await Effect.runPromise(f.operate("recreate", { budget: { maxBatches: 1 } }))
      await Effect.runPromise(
        f.storage.mutate((lease) => lease.memory.upsert(node(f.owner.projectKey, "manual"), { ifAbsent: true })),
      )
      await expect(Effect.runPromise(f.operate("recreate", { resumeOperationID: next.id }))).rejects.toMatchObject({
        reason: "conflict",
      })
      expect(
        (
          await Effect.runPromise(
            f.storage.read((lease) =>
              lease.memory.get({ context: { scope: "project", projectKey: f.owner.projectKey }, id: "manual" }),
            ),
          )
        ).node.content,
      ).toBe("manual")
    })
    test("delete removes publication/checkpoints but preserves settings, coordinator, sources and other capabilities", async () => {
      await using tmp = await tmpdir()
      const f = fixture(tmp.path, backend)
      await Effect.runPromise(
        writeJSON(f.storage.path("settings.json"), { version: 1, dreamEnabled: false, revision: "settings" }),
      )
      await Effect.runPromise(writeJSON(f.storage.path("coordinator.json"), { version: 1, nextAutomaticCheckAt: 123 }))
      await Bun.write(join(tmp.path, ".positronic", "workshop", "proposal.json"), "independent")
      await Bun.write(join(tmp.path, "session-source.txt"), "session data")
      await Effect.runPromise(f.operate("create"))
      const base = await Effect.runPromise(f.storage.manifest())
      const input = await Effect.runPromise(f.request("delete"))
      await expect(
        Effect.runPromise(
          f.operations.submit({ ...input, confirmation: { ...input.confirmation!, projectKey: "other" } }),
        ),
      ).rejects.toMatchObject({ reason: "forbidden" })
      await expect(
        Effect.runPromise(f.operations.submit({ ...input, expectedRevision: "stale" })),
      ).rejects.toMatchObject({ reason: "conflict" })
      const deleted = await Effect.runPromise(f.operate("delete"))
      expect(deleted).toMatchObject({ result: "deleted", cleanupPending: true, state: "success" })
      expect((await Effect.runPromise(f.storage.manifest())).generation).toBeUndefined()
      expect((await Effect.runPromise(f.storage.read((lease) => lease.store.read()))).projects).toEqual({})
      expect((await Effect.runPromise(f.storage.settings())).dreamEnabled).toBeFalse()
      expect(await Bun.file(f.storage.path("coordinator.json")).json()).toMatchObject({ nextAutomaticCheckAt: 123 })
      expect(await Bun.file(join(tmp.path, ".positronic", "workshop", "proposal.json")).text()).toBe("independent")
      expect(await Bun.file(join(tmp.path, "session-source.txt")).text()).toBe("session data")
      expect(
        await Bun.file(join(f.storage.generationPath(base.generation!), "dream", "state-v2.json")).exists(),
      ).toBeTrue()
      await Effect.runPromise(f.operate("create"))
      expect(f.calls()).toBe(10)
    })
    test("rebuild invalidates same-content cursors and preserves consistent readers of retired generations", async () => {
      await using tmp = await tmpdir()
      const f = fixture(tmp.path, backend)
      await Effect.runPromise(f.operate("create"))
      const base = await Effect.runPromise(f.storage.manifest())
      const page = await Effect.runPromise(
        f.storage.read((lease) => lease.memory.query({ scope: "project", projectKey: f.owner.projectKey, limit: 1 })),
      )
      expect(page.nextCursor).toBeDefined()
      const oldNode = page.items[0]
      await Effect.runPromise(f.operate("recreate"))
      await expect(
        Effect.runPromise(
          f.storage.mutate((lease) => lease.memory.upsert(oldNode.node, { expectedRevision: oldNode.revision })),
        ),
      ).rejects.toMatchObject({ reason: "conflict" })
      await expect(
        Effect.runPromise(
          f.storage.read((lease) =>
            lease.memory.query({ scope: "project", projectKey: f.owner.projectKey, limit: 1, cursor: page.nextCursor }),
          ),
        ),
      ).rejects.toMatchObject({ reason: "conflict" })
      expect(
        (
          await Effect.runPromise(
            f.storage.generation(
              base.generation!,
              (lease) =>
                lease.memory.query({
                  scope: "project",
                  projectKey: f.owner.projectKey,
                  limit: 1,
                  cursor: page.nextCursor,
                }),
              base,
            ),
          )
        ).items,
      ).toHaveLength(1)
    })
    test("queued and running operations reject technical writes and cancellation releases ownership", async () => {
      await using tmp = await tmpdir()
      const f = fixture(tmp.path, backend)
      const ready = Effect.runSync(Deferred.make<void>())
      const input = await Effect.runPromise(f.request("create"))
      const queued = await Effect.runPromise(f.operations.submit(input))
      await Effect.runPromise(
        f.storage.lock(
          Effect.gen(function* () {
            yield* f.operations.save({ ...queued, phase: "publishing" })
            expect((yield* f.operations.submit(input)).id).toBe(queued.id)
            yield* f.operations.save(queued)
          }),
        ),
      )
      await expect(
        Effect.runPromise(f.storage.mutate((lease) => lease.memory.upsert(node(f.owner.projectKey, "manual")), true)),
      ).rejects.toMatchObject({ reason: "busy" })
      await Effect.runPromise(
        Effect.scoped(
          Effect.gen(function* () {
            const worker = yield* f.operations
              .execute(queued.id, {
                ...f.deps,
                analyze: () => Deferred.succeed(ready, undefined).pipe(Effect.andThen(Effect.never)),
              })
              .pipe(Effect.forkChild)
            yield* Deferred.await(ready)
            expect((yield* f.operations.submit(input)).id).toBe(queued.id)
            const mutation = yield* f.storage
              .mutate((lease) => lease.memory.upsert(node(f.owner.projectKey, "manual")), true)
              .pipe(Effect.result)
            expect(mutation._tag).toBe("Failure")
            if (mutation._tag === "Failure") expect(mutation.failure.reason).toBe("busy")
            expect(
              (yield* f.storage.read((lease) =>
                lease.memory.query({ scope: "project", projectKey: f.owner.projectKey }),
              )).items,
            ).toHaveLength(0)
            yield* Fiber.interrupt(worker)
          }),
        ),
      )
      expect((await Effect.runPromise(f.operations.get(queued.id))).state).toBe("cancelled")
      const resumed = await Effect.runPromise(f.operate("create", { resumeOperationID: queued.id }))
      expect(resumed.state).toBe("success")
    })
    test("empty create publishes a durable graph without analysis and later updates populate it", async () => {
      await using tmp = await tmpdir()
      const f = fixture(tmp.path, backend)
      f.setSources([])
      await expect(Effect.runPromise(f.operate("update"))).rejects.toMatchObject({ reason: "conflict" })
      const input = await Effect.runPromise(f.request("create"))
      const queued = await Effect.runPromise(f.operations.submit(input))
      const created = await Effect.runPromise(f.operations.execute(queued.id, f.deps))
      expect(created).toMatchObject({
        state: "success",
        phase: "complete",
        result: "published",
        sources: [],
        processed: 0,
        batches: 0,
        analysisCalls: 0,
      })
      expect(created.auditFailed).not.toBeTrue()
      const base = await Effect.runPromise(f.storage.manifest())
      expect(base).toEqual({ version: 1, generation: created.targetGeneration, revision: created.publicationRevision })
      expect(base.generation).toBeDefined()
      expect(base.revision).not.toBe("absent-v1")
      const artifact = join(
        f.storage.generationPath(base.generation!),
        backend === "sqlite" ? "memory.sqlite" : "graphify",
      )
      expect(backend === "sqlite" ? (await stat(artifact)).isFile() : (await stat(artifact)).isDirectory()).toBeTrue()
      const restarted = fixture(tmp.path, backend)
      expect(
        (
          await Effect.runPromise(
            restarted.storage.read((lease) => lease.memory.query({ scope: "project", projectKey: f.owner.projectKey })),
          )
        ).items,
      ).toEqual([])
      expect(await Effect.runPromise(restarted.operations.submit(input))).toEqual(created)
      expect(await Effect.runPromise(f.operations.execute(created.id, f.deps))).toEqual(created)
      expect((await Effect.runPromise(f.operate("update"))).result).toBe("no-op")
      expect(await Effect.runPromise(f.storage.manifest())).toEqual(base)
      expect(f.calls()).toBe(0)
      expect(await Bun.file(f.storage.path("audit.jsonl")).text()).toContain('"result":"published"')
      f.setSources([candidate("later")])
      expect((await Effect.runPromise(f.operate("update"))).result).toBe("published")
      expect(f.calls()).toBe(1)
      expect(
        (
          await Effect.runPromise(
            f.storage.read((lease) => lease.memory.query({ scope: "project", projectKey: f.owner.projectKey })),
          )
        ).items.length,
      ).toBeGreaterThan(0)
    })
    test("recreate without eligible sources preserves the existing graph", async () => {
      await using tmp = await tmpdir()
      const f = fixture(tmp.path, backend)
      f.setSources([])
      await Effect.runPromise(
        f.storage.mutate((lease) => lease.memory.upsert(node(f.owner.projectKey, "manual")), true),
      )
      const base = await Effect.runPromise(f.storage.manifest())
      expect((await Effect.runPromise(f.operate("recreate"))).result).toBe("no-sources")
      expect(await Effect.runPromise(f.storage.manifest())).toEqual(base)
      expect(f.calls()).toBe(0)
    })
    test("a fresh update restarts outdated partial staging after a technical mutation", async () => {
      await using tmp = await tmpdir()
      const f = fixture(tmp.path, backend)
      await Effect.runPromise(f.operate("create"))
      f.setSources([...f.sources(), candidate("six"), candidate("seven"), candidate("eight")])
      const partial = await Effect.runPromise(f.operate("update", { budget: { maxBatches: 1 } }))
      expect(partial.state).toBe("partial")
      await Effect.runPromise(f.storage.mutate((lease) => lease.memory.upsert(node(f.owner.projectKey, "manual"))))
      await expect(Effect.runPromise(f.operate("update", { resumeOperationID: partial.id }))).rejects.toMatchObject({
        reason: "conflict",
      })
      const restarted = await Effect.runPromise(f.operate("update"))
      expect(restarted).toMatchObject({ state: "success", processed: 3 })
      expect(restarted.resumeOperationID).toBeUndefined()
      expect((await Effect.runPromise(f.operations.get(partial.id))).discarded).toBeTrue()
      expect(
        (
          await Effect.runPromise(
            f.storage.read((lease) =>
              lease.memory.get({ context: { scope: "project", projectKey: f.owner.projectKey }, id: "manual" }),
            ),
          )
        ).node.content,
      ).toBe("manual")
    })
  })

test("registered ownership converges subdirectories and rejects global, nested capsules and arbitrary paths", async () => {
  await using tmp = await tmpdir()
  const paths = Projects.Paths.resolvePositronicPaths({
    HOME: tmp.path,
    POSITRONIC_HOME: join(tmp.path, "home"),
    POSITRONIC_PROJECTS: tmp.path,
  })
  const registry = Projects.make(paths)
  const project = await Effect.runPromise(
    registry.create({ name: "a", git: { enabled: false } }).pipe(Effect.provide(fs)),
  )
  await mkdir(join(project.projectRoot, "src", "nested"), { recursive: true })
  const read = (key: string) => Effect.runPromise(resolveOwner(registry, key).pipe(Effect.provide(fs)))
  expect((await read(join(project.projectRoot, "src"))).projectKey).toBe(project.projectKey)
  expect((await read(project.projectKey)).projectRoot).toBe(project.projectRoot)
  await expect(read("global")).rejects.toMatchObject({ reason: "invalid-input" })
  await expect(read(tmp.path)).rejects.toMatchObject({ reason: "invalid-input" })
  await Bun.write(join(project.projectRoot, "src", "nested", ".positronic", "project.json"), "{}")
  await expect(read(join(project.projectRoot, "src", "nested"))).rejects.toMatchObject({ reason: "invalid-input" })
})
test("corruption, symlink confinement, legacy HOME and cross-project operation IDs", async () => {
  await using tmp = await tmpdir()
  await using outside = await tmpdir()
  const f = fixture(tmp.path, "graphify")
  expect(await Effect.runPromise(f.storage.settings())).toMatchObject({ dreamEnabled: true, revision: "absent-v1" })
  await Bun.write(f.storage.path("settings.json"), "{corrupt")
  await expect(Effect.runPromise(f.storage.settings())).rejects.toMatchObject({ reason: "io" })
  expect(await Bun.file(f.storage.path("settings.json")).text()).toBe("{corrupt")
  const op = await Effect.runPromise(f.operate("create"))
  const other = fixture(outside.path, "graphify")
  await expect(Effect.runPromise(other.operations.get(op.id))).rejects.toMatchObject({ reason: "not-found" })
  await expect(Effect.runPromise(f.operations.get("../../secret"))).rejects.toMatchObject({ reason: "invalid-input" })
  const generation = (await Effect.runPromise(f.storage.manifest())).generation!
  await symlink(outside.path, join(f.storage.generationPath(generation), "graphify", "unexpected"))
  await expect(
    Effect.runPromise(
      f.storage.read((lease) => lease.memory.query({ scope: "project", projectKey: f.owner.projectKey })),
    ),
  ).rejects.toMatchObject({ reason: "invalid-input" })
  await Bun.write(join(outside.path, "dream", "status.json"), "{legacy-corrupt")
  expect((await Effect.runPromise(new DreamStore(outside.path, false).read())).legacySessions).toBe(0)
})
test("project Dream toggle is revision guarded and its automatic window reserves once across workers", async () => {
  await using tmp = await tmpdir()
  const f = fixture(tmp.path, "graphify")
  const defaults = await Effect.runPromise(f.storage.settings())
  expect(defaults).toMatchObject({ dreamEnabled: true, revision: "absent-v1" })
  const disabled = await Effect.runPromise(f.storage.setDreamEnabled(false, defaults.revision))
  expect(disabled.dreamEnabled).toBeFalse()
  await expect(Effect.runPromise(f.storage.setDreamEnabled(true, defaults.revision))).rejects.toMatchObject({
    reason: "conflict",
  })
  await Effect.runPromise(f.storage.initializeCoordinator(1000, 60000))
  expect(await Effect.runPromise(f.storage.reserveAutomaticCheck(61000, 6000))).toMatchObject({
    reserved: false,
    reason: "disabled",
  })
  const enabled = await Effect.runPromise(f.storage.setDreamEnabled(true, disabled.revision))
  const contenders = await Promise.allSettled([
    Effect.runPromise(f.storage.reserveAutomaticCheck(61000, 6000)),
    Effect.runPromise(f.storage.reserveAutomaticCheck(61000, 6000)),
  ])
  const outcomes = contenders.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []))
  const ready = outcomes.find((value) => value.reserved)
  expect(outcomes.filter((value) => value.reserved)).toHaveLength(1)
  if (!ready?.reserved) throw new Error("expected the due coordinator window to reserve")
  const repeated = await Effect.runPromise(f.storage.reserveAutomaticCheck(61001, 6000))
  expect(repeated.reserved).toBeFalse()
  expect(repeated.reason).toBe("not-due")
  await Effect.runPromise(f.storage.finishAutomaticCheck(ready.reservation, false, 62000))
  const coordinator = await Effect.runPromise(f.storage.coordinator())
  expect(coordinator).toMatchObject({ nextAutomaticCheckAt: 67000, lastCheckedAt: 62000 })
  expect(coordinator?.reservation).toBeUndefined()
  expect(enabled.dreamEnabled).toBeTrue()
  await Effect.runPromise(
    writeJSON(f.storage.path("coordinator.json"), {
      version: 1,
      nextAutomaticCheckAt: 62000,
      reservation: "abandoned",
      reservationPid: 2147483647,
      reservationHost: hostname(),
    }),
  )
  const recovered = await Effect.runPromise(f.storage.reserveAutomaticCheck(70000, 6000))
  expect(recovered.reserved).toBeTrue()
  if (!recovered.reserved) throw new Error("dead coordinator owner should be recoverable")
  await Effect.runPromise(f.storage.finishAutomaticCheck(recovered.reservation, false, 71000))
  const locked = Effect.runSync(Deferred.make<void>())
  const graphWorker = Effect.runFork(
    f.storage.lock(
      Effect.gen(function* () {
        yield* Deferred.succeed(locked, undefined)
        return yield* Effect.never
      }),
    ),
  )
  await Effect.runPromise(Deferred.await(locked))
  const disabledDuringGraphWork = await Effect.runPromise(f.storage.setDreamEnabled(false, enabled.revision))
  expect(disabledDuringGraphWork.dreamEnabled).toBeFalse()
  await Effect.runPromise(Fiber.interrupt(graphWorker))
})
test("recovery recognizes already-published manifest and never repeats analysis", async () => {
  await using tmp = await tmpdir()
  const f = fixture(tmp.path, "graphify")
  const completed = await Effect.runPromise(f.operate("create"))
  await Effect.runPromise(
    f.operations.save({ ...completed, phase: "publishing", state: "running", pid: 2147483647, host: hostname() }),
  )
  const input = { action: "create" as const, projectKey: f.owner.projectKey, idempotencyKey: completed.idempotencyKey }
  const recovered = await Effect.runPromise(f.operations.submit(input))
  expect(recovered).toMatchObject({ state: "success", result: "published" })
  expect(f.calls()).toBe(5)
  const abandoned = await Effect.runPromise(f.operate("recreate", { budget: { maxBatches: 1 } }))
  await Effect.runPromise(f.operations.save({ ...abandoned, state: "running", pid: 2147483647, host: hostname() }))
  expect((await Effect.runPromise(f.operate("recreate", { resumeOperationID: abandoned.id }))).state).toBe("success")
})

for (const backend of ["graphify", "sqlite"] as const)
  for (const boundary of ["before", "after"] as const)
    test(`${backend}: empty create recovers a publication fault ${boundary} manifest replacement`, async () => {
      await using tmp = await tmpdir()
      const f = fixture(tmp.path, backend)
      f.setSources([])
      class FaultyStorage extends ProjectStorage {
        fault = true
        override publish(manifest: Manifest) {
          const failure = Effect.fail(
            new MemoryGraph.MemoryGraphError({ reason: "io", message: "empty publication fault injected" }),
          )
          if (this.fault && boundary === "before") return failure
          return super.publish(manifest).pipe(Effect.andThen(this.fault ? failure : Effect.void))
        }
      }
      const storage = new FaultyStorage(f.owner, { backend })
      const operations = new GraphOperations(storage, settings)
      const input = await Effect.runPromise(f.request("create"))
      const queued = await Effect.runPromise(operations.submit(input))
      await expect(Effect.runPromise(operations.execute(queued.id, f.deps))).rejects.toMatchObject({ reason: "io" })
      const interrupted = await Effect.runPromise(operations.get(queued.id))
      expect(interrupted).toMatchObject({ state: "partial", phase: "publishing", analysisCalls: 0 })
      const manifest = await Effect.runPromise(storage.manifest())
      expect(manifest.generation).toBe(boundary === "after" ? interrupted.targetGeneration : undefined)
      storage.fault = false
      const restarted = new GraphOperations(storage, settings)
      const recovered =
        boundary === "after"
          ? await Effect.runPromise(restarted.submit(input))
          : await Effect.runPromise(
              f.request("create", { resumeOperationID: queued.id }).pipe(
                Effect.flatMap((request) => restarted.submit(request)),
                Effect.flatMap((operation) => restarted.execute(operation.id, f.deps)),
              ),
            )
      expect(recovered).toMatchObject({ state: "success", phase: "complete", result: "published", analysisCalls: 0 })
      expect((await Effect.runPromise(storage.manifest())).revision).toBe(recovered.publicationRevision)
      expect(
        (
          await Effect.runPromise(
            storage.read((lease) => lease.memory.query({ scope: "project", projectKey: f.owner.projectKey })),
          )
        ).items,
      ).toEqual([])
      expect(f.calls()).toBe(0)
    })

for (const backend of ["graphify", "sqlite"] as const)
  test(`${backend}: publication faults recover before/after manifest replacement`, async () => {
    await using tmp = await tmpdir()
    const f = fixture(tmp.path, backend)
    await Effect.runPromise(f.operate("create"))
    const base = await Effect.runPromise(f.storage.manifest())
    class FaultyStorage extends ProjectStorage {
      before = false
      after = false
      override publish(manifest: Manifest) {
        const fail = Effect.fail(
          new MemoryGraph.MemoryGraphError({ reason: "io", message: "publication fault injected" }),
        )
        if (this.before) return fail
        return super.publish(manifest).pipe(Effect.andThen(this.after ? fail : Effect.void))
      }
    }
    const storage = new FaultyStorage(f.owner, { backend })
    const operations = new GraphOperations(storage, settings)
    storage.before = true
    const input = await Effect.runPromise(f.request("recreate"))
    const op = await Effect.runPromise(operations.submit(input))
    await expect(Effect.runPromise(operations.execute(op.id, f.deps))).rejects.toMatchObject({ reason: "io" })
    expect(await Effect.runPromise(storage.manifest())).toEqual(base)
    const calls = f.calls()
    storage.before = false
    const resumedInput = await Effect.runPromise(f.request("recreate", { resumeOperationID: op.id }))
    const resume = await Effect.runPromise(operations.submit(resumedInput))
    expect((await Effect.runPromise(operations.execute(resume.id, f.deps))).result).toBe("published")
    expect(f.calls()).toBe(calls)
    storage.after = true
    const afterInput = await Effect.runPromise(f.request("recreate"))
    const after = await Effect.runPromise(operations.submit(afterInput))
    await expect(Effect.runPromise(operations.execute(after.id, f.deps))).rejects.toMatchObject({ reason: "io" })
    expect((await Effect.runPromise(storage.manifest())).revision).toBe(after.publicationRevision)
    const afterCalls = f.calls()
    expect((await Effect.runPromise(operations.submit(afterInput))).result).toBe("published")
    expect(f.calls()).toBe(afterCalls)
    expect(
      (
        await Effect.runPromise(
          storage.read((lease) => lease.memory.query({ scope: "project", projectKey: f.owner.projectKey })),
        )
      ).items,
    ).toHaveLength(6)
  })

test("published artifact loss blocks reads without creating SQLite or an empty graph", async () => {
  await using tmp = await tmpdir()
  const f = fixture(tmp.path, "sqlite")
  const generation = crypto.randomUUID()
  await Effect.runPromise(f.storage.publish({ version: 1, generation, revision: "broken" }))
  await expect(
    Effect.runPromise(
      f.storage.read((lease) => lease.memory.query({ scope: "project", projectKey: f.owner.projectKey })),
    ),
  ).rejects.toMatchObject({ reason: "io" })
  expect(await Bun.file(join(f.storage.generationPath(generation), "memory.sqlite")).exists()).toBeFalse()
})
test("interrupt after publication does not regress success state", async () => {
  await using tmp = await tmpdir()
  const f = fixture(tmp.path, "graphify")
  const completed = await Effect.runPromise(f.operate("create"))
  expect(completed.state).toBe("success")
  // Replay on success returns immediately; the durable state must not regress.
  const op = await Effect.runPromise(f.operations.get(completed.id))
  expect(op.state).toBe("success")
  // Forcing a synthetic error must not change the persisted operation record.
  await expect(
    Effect.runPromise(
      f.operations.execute(op.id, {
        ...f.deps,
        analyze: () => Effect.die("would have crashed after publication if cleanup regressed"),
      }),
    ),
  ).resolves.toMatchObject({ state: "success", result: "published" })
  const after = await Effect.runPromise(f.operations.get(op.id))
  expect(after.state).toBe("success")
  expect(after.result).toBe("published")
})

for (const backend of ["graphify", "sqlite"] as const)
  test(`${backend}: aggregate analysis budget and visible degraded coverage`, async () => {
    await using tmp = await tmpdir()
    const f = fixture(tmp.path, backend)
    const partial = await Effect.runPromise(f.operate("create", { budget: { maxAnalysisCalls: 1 } }))
    expect(partial).toMatchObject({ state: "partial", processed: 1, analysisCalls: 1, resumable: true })
    // Aggregate budget = maxBatches * maxSessions * per-call ceiling.
    expect(partial.maxInputChars).toBe(partial.budget.maxBatches * settings.maxSessions * settings.maxInput)
    expect(partial.maxOutputTokens).toBe(partial.budget.maxBatches * settings.maxSessions * settings.maxOutput)
    const resumed = await Effect.runPromise(
      f.operate("create", { resumeOperationID: partial.id, budget: { maxAnalysisCalls: 1 } }),
    )
    expect(resumed).toMatchObject({ state: "partial", processed: 2, analysisCalls: 1 })
    expect(f.calls()).toBe(2)
    const input = await Effect.runPromise(f.request("create", { resumeOperationID: resumed.id }))
    await expect(
      Effect.runPromise(f.operations.submit({ ...input, budget: { maxAnalysisCalls: 201 } })),
    ).rejects.toMatchObject({ reason: "invalid-input" })
    const queued = await Effect.runPromise(f.operations.submit(input))
    const completed = await Effect.runPromise(
      f.operations.execute(queued.id, {
        ...f.deps,
        analyze: () =>
          Effect.succeed({
            summary: "fallback summary",
            entities: [],
            frictions: [],
            fallback: "provider unavailable",
          }),
      }),
    )
    expect(completed).toMatchObject({ degraded: true, state: "success", processed: 5, unmeteredAnalyses: 3 })
    expect((await Effect.runPromise(f.storage.manifest())).generation).toBe(completed.targetGeneration)
  })
