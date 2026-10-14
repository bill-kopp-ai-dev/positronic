import { NodeServices } from "@effect/platform-node"
import { expect } from "bun:test"
import { Deferred, Effect, Fiber } from "effect"
import { MemoryGraph, MemoryEvidence } from "@positronic/memory-graphify"
import { testEffect } from "./lib/effect"
import { tmpdirScoped } from "./fixture/fixture"
import { GlobalStorage } from "../src/positronic/memory/global-storage"
import { GlobalGraphOperations, type Dependencies } from "../src/positronic/memory/global-graph-operations"
import { GlobalDream } from "../src/positronic/memory/global-dream"
import { entry, principal } from "../../positronic-memory-graphify/test/fixture/global-corpus"
import type { Candidate } from "../src/positronic/memory/dream-pipeline"
const it = testEffect(NodeServices.layer)
const source = (id: string, projectKey: string): Candidate => ({
  id,
  title: id,
  transcript: "deploy known source",
  revision: "revision-v1",
  updatedAt: 1,
  origin: { resolution: "verified", projectKey },
})
for (const backend of ["graphify", "sqlite"] as const) {
  it.live(
    `${backend}: global recreate preserves manual supports and suppressions, and no-sources retains the base`,
    () =>
      Effect.gen(function* () {
        const tmp = yield* tmpdirScoped()
        const storage = new GlobalStorage({ home: tmp }, { backend })
        yield* storage.createEmpty((yield* storage.manifest()).revision)
        const grants = { ...principal(["A", "B"]), administrative: true }
        const a = source("session-a", "A")
        const b = source("session-b", "B")
        const analysis = {
          summary: "deploy rebuilt session",
          entities: [],
          frictions: [],
          durationMs: 1,
          truncated: false,
        }
        yield* storage.mutate((lease) =>
          Effect.gen(function* () {
            yield* lease.memory.commit(entry(undefined, "manual-note", "preserve HUMAN SUPPORT"), grants)
            yield* GlobalDream.commit({ storage, lease, candidate: a, analysis, runID: "seed-a" })
            yield* GlobalDream.commit({ storage, lease, candidate: b, analysis, runID: "seed-b" })
            const evidence = (yield* lease.memory.evidenceInventory(grants)).find(
              (item) => item.origin.sessionID === a.id,
            )!
            yield* lease.memory.retract(evidence.id, evidence.revision, grants, true)
          }),
        )
        const operations = new GlobalGraphOperations(storage)
        const settings = yield* storage.settings()
        const base = yield* storage.manifest()
        const request = {
          version: 3 as const,
          target: "global" as const,
          action: "recreate" as const,
          idempotencyKey: "rebuild",
          expectedRevision: base.revision,
          sourceFingerprint: MemoryGraph.fingerprint(settings.sources),
          budget: settings.budget,
          confirmation: {
            action: "recreate" as const,
            revision: base.revision,
            acknowledgement: "RECREATE GLOBAL MEMORY",
          },
        }
        const deps: Dependencies = {
          sources: (_, rebuild) => {
            expect(rebuild).toBeTrue()
            return Effect.succeed([a, b])
          },
          load: (pinned) => Effect.succeed(pinned.id === a.id ? a : b),
          current: () => Effect.succeed(true),
          authorize: () => Effect.void,
          process: (lease, candidate, runID) =>
            Effect.gen(function* () {
              if (!(yield* GlobalDream.suppressed(lease, candidate)))
                yield* GlobalDream.commit({ storage, lease, candidate, analysis, runID })
            }),
        }
        const submitted = yield* operations.submit(request)
        expect((yield* operations.submit(request)).id).toBe(submitted.id)
        const result = yield* operations.execute(submitted.id, deps)
        expect(result.result).toBe("published")
        expect(yield* operations.completions()).toEqual([]) // Capture remains opt-in.
        const page = yield* storage.read((lease) => lease!.memory.query(grants))
        expect(page.nodes.some((node) => node.content === "preserve HUMAN SUPPORT")).toBeTrue()
        expect(
          page.nodes.some((node) => node.contributions.some((item) => item.evidence?.origin.sessionID === a.id)),
        ).toBeFalse()
        expect(
          page.nodes.some((node) => node.contributions.some((item) => item.evidence?.origin.sessionID === b.id)),
        ).toBeTrue()
        const published = yield* storage.manifest()
        const empty = yield* operations.submit({
          ...request,
          idempotencyKey: "no-sources",
          expectedRevision: published.revision,
          confirmation: { ...request.confirmation, revision: published.revision },
        })
        expect((yield* operations.execute(empty.id, { ...deps, sources: () => Effect.succeed([]) })).result).toBe(
          "no-sources",
        )
        expect(yield* storage.manifest()).toEqual(published)

      }),
  )
  it.live(
    `${backend}: version, source selection, budgets and exact destructive acknowledgements are enforced before mutation`,
    () =>
      Effect.gen(function* () {
        const tmp = yield* tmpdirScoped()
        const storage = new GlobalStorage({ home: tmp }, { backend })
        const operations = new GlobalGraphOperations(storage)
        const settings = yield* storage.settings()
        const base = yield* storage.manifest()
        const request = {
          version: 3 as const,
          target: "global" as const,
          action: "create" as const,
          idempotencyKey: "validated",
          expectedRevision: base.revision,
          sourceFingerprint: MemoryGraph.fingerprint(settings.sources),
          budget: settings.budget,
        }
        const changed = yield* operations.submit({ ...request, sourceFingerprint: "changed" }).pipe(Effect.result)
        expect(changed._tag).toBe("Failure")
        const budget = yield* operations
          .submit({ ...request, budget: { ...settings.budget, maxAnalysisCalls: 201 } })
          .pipe(Effect.result)
        expect(budget._tag).toBe("Failure")
        const pending = yield* operations.submit(request)
        expect((yield* operations.submit({ ...request, idempotencyKey: "other" }).pipe(Effect.result))._tag).toBe(
          "Failure",
        )
        const empty: Dependencies = {
          sources: () => Effect.succeed([]),
          load: () => Effect.succeed(undefined),
          current: () => Effect.succeed(false),
          process: () => Effect.void,
          authorize: () => Effect.void,
        }
        const started = yield* Deferred.make<void>()
        const release = yield* Deferred.make<void>()
        const held = {
          ...empty,
          sources: () =>
            Deferred.succeed(started, undefined).pipe(Effect.andThen(Deferred.await(release)), Effect.as([])),
        }
        const worker = yield* operations.execute(pending.id, held).pipe(Effect.forkChild)
        yield* Deferred.await(started)
        const repeatedExecution = yield* operations.execute(pending.id, empty).pipe(Effect.result)
        expect(repeatedExecution._tag).toBe("Failure")
        if (repeatedExecution._tag === "Failure") expect(repeatedExecution.failure.reason).toBe("busy")
        expect((yield* operations.read(pending.id)).state).toBe("running")
        yield* Deferred.succeed(release, undefined)
        expect((yield* Fiber.join(worker)).result).toBe("published")
        const published = yield* storage.manifest()
        const deleted = yield* operations
          .submit({
            ...request,
            action: "delete",
            idempotencyKey: "delete",
            expectedRevision: published.revision,
            confirmation: { action: "delete", revision: published.revision, acknowledgement: "DELETE PROJECT MEMORY" },
          })
          .pipe(Effect.result)
        expect(deleted._tag).toBe("Failure")
        expect(yield* storage.manifest()).toEqual(published)
      }),
  )
}
