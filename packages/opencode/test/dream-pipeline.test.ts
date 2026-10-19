import { describe, expect, test } from "bun:test"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Deferred, Effect, Fiber } from "effect"
import { MemoryGraph } from "@positronic/memory-graphify"
import { Paths } from "@positronic/projects"
import { WorkshopStore } from "@positronic/skill-workshop/store"
import { DreamStore, type State } from "../src/positronic/memory/dream-store"
import { execute, type Candidate, type Dependencies } from "../src/positronic/memory/dream-pipeline"
const settings = {
  enabled: false,
  intervalHours: 6,
  minAgeMinutes: 60,
  maxSessions: 20,
  analysisTimeout: 100,
  maxDuration: 30000,
  maxInput: 12000,
  maxOutput: 1024,
  historyLimit: 100,
}
async function setup(backend: "graphify" | "sqlite") {
  const home = await mkdtemp(join(tmpdir(), "dream-pipeline-"))
  const store = new DreamStore(home)
  const memory = MemoryGraph.make(Paths.resolvePositronicPaths({ HOME: home, POSITRONIC_HOME: home }), { backend })
  return { store, memory }
}
const candidate = (id: string, revision = "v1"): Candidate => ({
  id,
  revision,
  title: id,
  transcript: "API deployment cache stale",
})
describe("Dream durable pipeline", () => {
  test.each(["graphify", "sqlite"] as const)(
    "%s checkpoint revision, force and distinct-session friction",
    async (backend) => {
      const { store, memory } = await setup(backend)
      let candidates = [candidate("one"), candidate("two")]
      let calls = 0,
        proposals = 0
      const deps: Dependencies = {
        store,
        memory,
        settings,
        candidates: () => Effect.succeed(candidates),
        current: () => Effect.succeed(true),
        analyze: () =>
          Effect.sync(() => {
            calls++
            return {
              summary: "API deployment has a stale cache",
              entities: ["API"],
              frictions: ["cache de deploy desatualizado"],
            }
          }),
        propose: () =>
          Effect.sync(() => {
            proposals++
            return "proposal-one"
          }),
      }
      await Effect.runPromise(execute(await Effect.runPromise(store.submit("project-a", "/tmp/a")), deps))
      expect(calls).toBe(2)
      expect(proposals).toBe(1)
      const normal = await Effect.runPromise(
        execute(await Effect.runPromise(store.submit("project-a", "/tmp/a")), deps),
      )
      expect(normal.sessions).toBe(0)
      expect(calls).toBe(2)
      const force = await Effect.runPromise(
        execute(await Effect.runPromise(store.submit("project-a", "/tmp/a", true)), deps),
      )
      expect(force.sessions).toBe(0)
      expect(proposals).toBe(1)
      expect(calls).toBe(2)
      candidates = [candidate("one", "v2")]
      await Effect.runPromise(execute(await Effect.runPromise(store.submit("project-a", "/tmp/a")), deps))
      expect(calls).toBe(3)
      expect(proposals).toBe(1)
      expect((await Effect.runPromise(store.read())).projects["project-a"].checkpoints.one).toBe("v2")
      expect(
        (await Effect.runPromise(memory.retrieve({ scope: "project", projectKey: "project-a" }))).filter(
          (node) => node.kind === "observation",
        ),
      ).toHaveLength(2)
      await Effect.runPromise(memory.close())
    },
  )
  test("failed Memory write replays persisted analysis; staging failure stays pending", async () => {
    const { store, memory } = await setup("graphify")
    let calls = 0,
      failWrite = true,
      failStage = true,
      proposed = 0
    const faulty: MemoryGraph.Interface = {
      ...memory,
      get: memory.get.bind(memory),
      retrieve: memory.retrieve.bind(memory),
      query: memory.query.bind(memory),
      upsert: (node, options) =>
        failWrite
          ? Effect.fail(new MemoryGraph.MemoryGraphError({ reason: "io", message: "injected" }))
          : memory.upsert(node, options),
      traverse: memory.traverse.bind(memory),
      delete: memory.delete.bind(memory),
      close: memory.close.bind(memory),
    }
    const deps: Dependencies = {
      store,
      memory: faulty,
      settings,
      candidates: () => Effect.succeed([candidate("one"), candidate("two")]),
      current: () => Effect.succeed(true),
      analyze: () =>
        Effect.sync(() => {
          calls++
          return { summary: "release", entities: [], frictions: ["cache stale on deploy"] }
        }),
      propose: () =>
        failStage
          ? Effect.fail(new MemoryGraph.MemoryGraphError({ reason: "io", message: "stage" }))
          : Effect.sync(() => {
              proposed++
              return "proposal"
            }),
    }
    const failed = await Effect.runPromise(execute(await Effect.runPromise(store.submit("project-a", "/tmp/a")), deps))
    expect(failed.state).toBe("partial")
    expect(Object.keys((await Effect.runPromise(store.read())).projects["project-a"].checkpoints)).toHaveLength(0)
    failWrite = false
    const partial = await Effect.runPromise(execute(await Effect.runPromise(store.submit("project-a", "/tmp/a")), deps))
    expect(calls).toBe(2)
    expect(partial.proposalFailures).toBe(1)
    expect(proposed).toBe(0)
    failStage = false
    const recovered = await Effect.runPromise(
      execute(await Effect.runPromise(store.submit("project-a", "/tmp/a")), deps),
    )
    expect(recovered.state).toBe("success")
    expect(proposed).toBe(1)
    expect(calls).toBe(2)
  })
  test("human edit and suppression survive force and a single session's revisions cannot propose", async () => {
    const { store, memory } = await setup("sqlite")
    let revision = "v1",
      proposals = 0
    const deps: Dependencies = {
      store,
      memory,
      settings,
      candidates: () => Effect.succeed([candidate("one", revision)]),
      current: () => Effect.succeed(true),
      analyze: () => Effect.succeed({ summary: "release", entities: [], frictions: ["cache stale on deploy"] }),
      propose: () =>
        Effect.sync(() => {
          proposals++
          return "proposal"
        }),
    }
    await Effect.runPromise(execute(await Effect.runPromise(store.submit("project-a", "/tmp/a")), deps))
    const ref: MemoryGraph.MemoryRef = {
      context: { scope: "project", projectKey: "project-a" },
      id: "dream-session-one",
    }
    const original = await Effect.runPromise(memory.get(ref))
    await Effect.runPromise(
      memory.upsert(
        { ...original.node, content: "human correction", metadata: { source: "operator" } },
        { expectedRevision: original.revision },
      ),
    )
    revision = "v2"
    await Effect.runPromise(execute(await Effect.runPromise(store.submit("project-a", "/tmp/a")), deps))
    expect((await Effect.runPromise(memory.get(ref))).node.content).toBe("human correction")
    expect(proposals).toBe(0)
    const corrected = await Effect.runPromise(memory.get(ref))
    await Effect.runPromise(
      store.change((state) => ({
        state: { ...state, suppressions: [{ ref, revision: corrected.revision, createdAt: new Date().toISOString() }] },
        value: undefined,
      })),
    )
    await Effect.runPromise(memory.delete(ref, corrected.revision))
    revision = "v3"
    await Effect.runPromise(execute(await Effect.runPromise(store.submit("project-a", "/tmp/a", true)), deps))
    await expect(Effect.runPromise(memory.get(ref))).rejects.toMatchObject({ reason: "not-found" })
  })
  test("duplicate submit, corruption and inactive-session guard", async () => {
    const { store, memory } = await setup("graphify")
    const first = await Effect.runPromise(store.submit("project-a", "/tmp/a", false, "key"))
    expect((await Effect.runPromise(store.submit("project-a", "/tmp/a", false, "key"))).id).toBe(first.id)
    await expect(Effect.runPromise(store.submit("project-b", "/tmp/b"))).rejects.toMatchObject({ reason: "busy" })
    const run = await Effect.runPromise(
      execute(first, {
        store,
        memory,
        settings,
        candidates: () => Effect.succeed([candidate("active")]),
        current: () => Effect.succeed(false),
        analyze: () => Effect.die("must not analyze active session"),
        propose: () => Effect.die("must not stage"),
      }),
    )
    expect(run.sessions).toBe(0)
    await Bun.write(join(store.root, "state-v2.json"), "{corrupt")
    await expect(Effect.runPromise(store.read())).rejects.toMatchObject({ reason: "io" })
  })
})

test("Dream v1 backups preserve counts and unverified IDs without replaying old signals", async () => {
  const { store, memory } = await setup("graphify")
  await Bun.write(
    join(store.root, "status.json"),
    JSON.stringify({ schemaVersion: 1, sessionsConsolidated: 7, workshopSignals: 3, globalSuggestions: ["API"] }),
  )
  await Bun.write(
    join(store.root, "projects", "project-a.json"),
    JSON.stringify({ schemaVersion: 1, processedSessionIDs: ["old"], workshopSignals: 3 }),
  )
  let calls = 0
  const deps: Dependencies = {
    store,
    memory,
    settings,
    candidates: () => Effect.succeed([candidate("old")]),
    current: () => Effect.succeed(true),
    analyze: () =>
      Effect.sync(() => {
        calls++
        return { summary: "reviewed", entities: [], frictions: [] }
      }),
    propose: () => Effect.die("legacy counts are not evidence"),
  }
  await Effect.runPromise(execute(await Effect.runPromise(store.submit("project-a", "/tmp/a")), deps))
  const state = await Effect.runPromise(store.read())
  expect(state.legacySessions).toBe(7)
  expect(state.legacySignals).toBe(3)
  expect(state.legacySuggestions).toEqual(["API"])
  expect(state.projects["project-a"].legacy).toEqual(["old"])
  expect(calls).toBe(0)
  expect(await Bun.file(join(store.root, "status.json.v1.bak")).exists()).toBeTrue()
  await Effect.runPromise(execute(await Effect.runPromise(store.submit("project-a", "/tmp/a", true)), deps))
  expect(calls).toBe(1)
  expect((await Effect.runPromise(store.read())).projects["project-a"].legacy).toEqual([])
})
test("bounded candidates, stale owner recovery, cancellation and run history", async () => {
  const { store, memory } = await setup("sqlite")
  const abandoned = await Effect.runPromise(store.submit("project-a", "/tmp/a"))
  await Effect.runPromise(
    store.change((state) => ({ state: { ...state, runs: [{ ...abandoned, pid: 99999999 }] }, value: undefined })),
  )
  const fresh = await Effect.runPromise(store.submit("project-b", "/tmp/b"))
  expect((await Effect.runPromise(store.read())).runs[0].state).toBe("cancelled")
  const deps: Dependencies = {
    store,
    memory,
    settings: { ...settings, maxSessions: 2, historyLimit: 2 },
    candidates: () => Effect.succeed(Array.from({ length: 105 }, (_, index) => candidate(`s${index}`))),
    current: () => Effect.succeed(true),
    analyze: () =>
      Effect.succeed({
        summary: "fallback reference",
        entities: [],
        frictions: [],
        fallback: "provider",
        truncated: true,
      }),
    propose: () => Effect.die("no friction"),
  }
  const run = await Effect.runPromise(execute(fresh, deps))
  expect(run.sessions).toBe(2)
  expect(run.skipped).toBe(103)
  expect(run.degraded).toBeTrue()
  expect(run.analysisCalls).toBe(2)
  await Effect.runPromise(
    execute(await Effect.runPromise(store.submit("project-b", "/tmp/b")), {
      ...deps,
      candidates: () => Effect.succeed([]),
    }),
  )
  await Effect.runPromise(
    execute(await Effect.runPromise(store.submit("project-b", "/tmp/b")), {
      ...deps,
      candidates: () => Effect.succeed([]),
    }),
  )
  expect((await Effect.runPromise(store.read())).runs.filter((item) => item.projectKey === "project-b")).toHaveLength(2)
  await Effect.runPromise(memory.close())
})

test("interrupt during analysis persists cancellation, releases HOME lock and permits retry", async () => {
  const { store, memory } = await setup("graphify")
  const ready = Effect.runSync(Deferred.make<void>())
  const deps: Dependencies = {
    store,
    memory,
    settings,
    candidates: () => Effect.succeed([candidate("one")]),
    current: () => Effect.succeed(true),
    analyze: () => Deferred.succeed(ready, undefined).pipe(Effect.andThen(Effect.never)),
    propose: () => Effect.die("no proposal"),
  }
  const submitted = await Effect.runPromise(store.submit("project-a", "/tmp/a"))
  const fiber = Effect.runFork(execute(submitted, deps))
  await Effect.runPromise(Deferred.await(ready).pipe(Effect.timeout(5000)))
  await Effect.runPromise(Fiber.interrupt(fiber))
  expect((await Effect.runPromise(store.read())).runs.find((run) => run.id === submitted.id)?.state).toBe("cancelled")
  expect(await Bun.file(join(store.root, ".run.lock", "owner.json")).exists()).toBeFalse()
  const retry = await Effect.runPromise(
    execute(await Effect.runPromise(store.submit("project-a", "/tmp/a")), {
      ...deps,
      analyze: () => Effect.succeed({ summary: "retry succeeded", entities: [], frictions: [] }),
    }),
  )
  expect(retry.state).toBe("success")
  expect(retry.sessions).toBe(1)
})
test("run deadline is persisted and does not strand its reservation", async () => {
  const { store, memory } = await setup("graphify")
  const deps: Dependencies = {
    store,
    memory,
    settings: { ...settings, maxDuration: 30 },
    candidates: () => Effect.succeed([candidate("one")]),
    current: () => Effect.succeed(true),
    analyze: () => Effect.never,
    propose: () => Effect.die("no proposal"),
  }
  const submitted = await Effect.runPromise(store.submit("project-a", "/tmp/a"))
  await expect(Effect.runPromise(execute(submitted, deps))).rejects.toMatchObject({ reason: "io" })
  expect((await Effect.runPromise(store.read())).runs.find((run) => run.id === submitted.id)?.state).toBe("failed")
  expect(await Bun.file(join(store.root, ".run.lock", "owner.json")).exists()).toBeFalse()
  expect((await Effect.runPromise(store.submit("project-a", "/tmp/a"))).state).toBe("queued")
})

test("crash after Memory commit and Workshop staging replays durable plans without duplicate effects", async () => {
  const { store: base, memory } = await setup("graphify")
  class FaultStore extends DreamStore {
    failApplied = true
    failSignal = false
    override change<A>(update: (state: State) => { state: State; value: A }) {
      return super.change((state) => {
        const next = update(state)
        if (
          this.failApplied &&
          Object.values(next.state.projects).some((project) =>
            Object.values(project.ledgers).some((ledger) => ledger.writes.some((write) => write.applied)),
          )
        ) {
          this.failApplied = false
          throw new MemoryGraph.MemoryGraphError({
            reason: "io",
            message: "lost ledger checkpoint after Memory commit",
          })
        }
        if (
          this.failSignal &&
          Object.values(next.state.projects).some((project) => Object.keys(project.signals).length > 0)
        ) {
          this.failSignal = false
          throw new MemoryGraph.MemoryGraphError({ reason: "io", message: "lost signal checkpoint after staging" })
        }
        return next
      })
    }
  }
  const store = new FaultStore(join(base.root, ".."))
  const workshop = new WorkshopStore({ home: join(base.root, "..") })
  let calls = 0
  const deps: Dependencies = {
    store,
    memory,
    settings,
    candidates: () => Effect.succeed([candidate("one"), candidate("two")]),
    current: () => Effect.succeed(true),
    analyze: () =>
      Effect.sync(() => {
        calls++
        return { summary: "specific cache failure", entities: [], frictions: ["cache de deploy desatualizado"] }
      }),
    propose: (friction, evidence, key) =>
      workshop
        .propose({
          agentID: "dream-system",
          name: "cache-recovery",
          scope: "project",
          projectPath: "/tmp/a",
          content: `---\nname: cache-recovery\ndescription: Review cache recovery.\n---\n${friction} ${evidence.join(",")}`,
          idempotencyKey: key,
        })
        .pipe(
          Effect.map((proposal) => proposal.id),
          Effect.mapError(() => new MemoryGraph.MemoryGraphError({ reason: "io", message: "staging failure" })),
        ),
  }
  await expect(
    Effect.runPromise(execute(await Effect.runPromise(store.submit("project-a", "/tmp/a")), deps)),
  ).rejects.toMatchObject({ reason: "io" })
  const ref: MemoryGraph.MemoryRef = { context: { scope: "project", projectKey: "project-a" }, id: "dream-session-one" }
  const first = await Effect.runPromise(memory.get(ref))
  store.failSignal = true
  await expect(
    Effect.runPromise(execute(await Effect.runPromise(store.submit("project-a", "/tmp/a")), deps)),
  ).rejects.toMatchObject({ reason: "io" })
  const staged = await Effect.runPromise(workshop.list({ status: "staged" }))
  expect(staged).toHaveLength(1)
  const retry = await Effect.runPromise(execute(await Effect.runPromise(store.submit("project-a", "/tmp/a")), deps))
  expect(retry.state).toBe("success")
  expect(calls).toBe(2)
  expect((await Effect.runPromise(memory.get(ref))).revision).toBe(first.revision)
  expect((await Effect.runPromise(workshop.list({ status: "staged" }))).map((item) => item.id)).toEqual(
    staged.map((item) => item.id),
  )
})
