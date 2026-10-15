import { expect, test } from "bun:test"
import { mkdtemp, rm, readFile, stat, chmod, symlink } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import { GlobalAdapter } from "../src/global-adapter"
import { MemoryEvidence } from "../src/evidence"
import { admin, readerA, sharedID, entry, corpus } from "./fixture/global-corpus"

for (const backend of ["graphify", "sqlite"] as const) {
  test(`${backend}: Journal evidence stays hidden until its durable publication marker`, async () => {
    const root = await mkdtemp(join(tmpdir(), "memory-global-journal-barrier-"))
    const published = new Set<string>()
    const visible = (sourceId: string, revision: string) => published.has(`${sourceId}:${revision}`)
    const memory = new GlobalAdapter(root, backend, "g1", visible)
    await Effect.runPromise(
      Effect.gen(function* () {
        yield* memory.initialize()
        const base = entry("A")
        const origin: MemoryEvidence.Origin = {
          ...base.evidence.origin,
          kind: "file",
          id: "bundle-a-note-a",
        }
        const sourceRevision = "journal-revision-a"
        const evidenceId = MemoryEvidence.evidenceID(origin, sourceRevision, "journal-source-v1")
        const evidence = { ...base.evidence, id: evidenceId, origin, sourceRevision, extractorVersion: "journal-source-v1" }
        const supports = base.supports.map((support) => ({
          ...support,
          id: MemoryEvidence.supportID(evidenceId, support.target),
          evidenceID: evidenceId,
          metadata: { source: "journal" },
        }))
        yield* memory.commit({ ...base, evidence, supports }, admin)

        expect((yield* memory.query(admin, { source: "file" })).authorizedTotal).toBe(0)
        published.add(`${origin.id}:${sourceRevision}`)
        expect((yield* memory.query(admin, { source: "file" })).authorizedTotal).toBeGreaterThan(0)
        published.delete(`${origin.id}:${sourceRevision}`)
        expect((yield* memory.query(admin, { source: "file" })).authorizedTotal).toBe(0)
      }).pipe(Effect.ensuring(Effect.promise(() => rm(root, { recursive: true, force: true })))),
    )
  })

  test(`${backend}: journal file evidence commits and retracts only its own support`, async () => {
    const root = await mkdtemp(join(tmpdir(), "memory-global-journal-"))
    const memory = new GlobalAdapter(root, backend, "g1")
    const now = "2026-10-14T00:00:00.000Z"
    const origin: MemoryEvidence.Origin = {
      version: 1,
      kind: "file",
      id: "bundle-a-note-a",
      projectKey: "A",
      sessionID: "session-shared",
      resolution: "verified",
    }
    const evidenceId = MemoryEvidence.evidenceID(origin, "journal-revision-a", "journal-source-v1")
    const nodeId = MemoryEvidence.entityID("journal/shared", "entity", "shared-reference")
    const target = { type: "node" as const, nodeID: nodeId }
    const access = { visibility: "project" as const }
    const journalSupport = {
      version: 1 as const,
      id: MemoryEvidence.supportID(evidenceId, target),
      evidenceID: evidenceId,
      target,
      access,
      content: "Journal support",
      metadata: { "journal.entry": "true" },
    }
    await Effect.runPromise(
      Effect.gen(function* () {
        yield* memory.initialize()
        const independentOrigin: MemoryEvidence.Origin = {
          version: 1,
          kind: "session",
          id: "independent-support",
          projectKey: "A",
          sessionID: "session-shared",
          resolution: "verified",
        }
        const independentEvidenceID = MemoryEvidence.evidenceID(
          independentOrigin,
          "independent-revision",
          "fixture-v1",
        )
        const independentTarget = { type: "node" as const, nodeID: nodeId }
        yield* memory.commit(
          {
            ifAbsent: true,
            evidence: {
              version: 1,
              id: independentEvidenceID,
              revision: "server-owned",
              origin: independentOrigin,
              sourceRevision: "independent-revision",
              fingerprint: "independent-fingerprint",
              extractorVersion: "fixture-v1",
              observedAt: now,
              validity: "valid",
              access,
            },
            nodes: [
              {
                id: nodeId,
                domain: "journal/shared",
                semanticKey: "shared-reference",
                kind: "entity",
                revision: "server-owned",
                createdAt: now,
                updatedAt: now,
              },
            ],
            supports: [
              {
                version: 1,
                id: MemoryEvidence.supportID(independentEvidenceID, independentTarget),
                evidenceID: independentEvidenceID,
                target: independentTarget,
                access,
                content: "Independent support",
              },
            ],
          },
          admin,
        )
        const written = yield* memory.commit(
          {
            ifAbsent: true,
            evidence: {
              version: 1,
              id: evidenceId,
              revision: "server-owned",
              origin,
              sourceRevision: "journal-revision-a",
              fingerprint: "journal-fingerprint-a",
              extractorVersion: "journal-source-v1",
              observedAt: now,
              validity: "valid",
              access,
            },
            nodes: [
              {
                id: nodeId,
                domain: "journal/shared",
                semanticKey: "shared-reference",
                kind: "entity",
                revision: "server-owned",
                createdAt: now,
                updatedAt: now,
              },
            ],
            supports: [journalSupport],
          },
          admin,
        )
        expect((yield* memory.get(nodeId, readerA)).contributions.length).toBe(2)
        yield* memory.retract(evidenceId, written.evidenceRevision, readerA)
        const remaining = yield* memory.get(nodeId, readerA)
        expect(remaining.contributions.length).toBe(1)
        expect(remaining.content).toBe("Independent support")
      }).pipe(Effect.ensuring(Effect.promise(() => rm(root, { recursive: true, force: true }))),),
    )
  })
  test(`${backend}: shared A/B/global corpus projects content, search, counts, provenance and revisions before pagination`, async () => {
    const root = await mkdtemp(join(tmpdir(), "memory-global-"))
    const memory = new GlobalAdapter(root, backend, "generation-one")
    await Effect.runPromise(
      Effect.gen(function* () {
        yield* memory.initialize()
        for (const input of corpus()) {
          const seeded = {
            ...input,
            supports: input.supports.map((support) => ({
              ...support,
              metadata: { ...support.metadata, sessionID: "PRIVATE PROVENANCE" },
            })),
          }
          yield* memory.commit(seeded, admin)
        }
        const page = yield* memory.query(readerA)
        expect(page.authorizedTotal).toBe(2)
        expect(page.filteredTotal).toBe(2)
        expect(JSON.stringify(page)).not.toContain("secret-B")
        expect(JSON.stringify(page)).not.toContain('"projectKey":"B"')
        expect((yield* memory.query(readerA, { text: "secret-B" })).filteredTotal).toBe(0)
        expect((yield* memory.query(readerA, { projectKeys: ["B"] })).filteredTotal).toBe(0)
        expect((yield* memory.query(admin)).nodes.find((node) => node.id === sharedID)?.contributions.length).toBe(2)
        const hiddenProvenance = { ...readerA, provenance: { ...readerA.provenance, projectKeys: [], global: false } }
        const hidden = yield* memory.query(hiddenProvenance)
        expect(JSON.stringify(hidden)).not.toContain("session-shared")
        expect(JSON.stringify(hidden)).not.toContain("PRIVATE PROVENANCE")
        expect(
          hidden.nodes.every((node) => node.createdAt === "unavailable" && node.updatedAt === "unavailable"),
        ).toBeTrue()
        expect((yield* memory.query(hiddenProvenance, { text: "PRIVATE PROVENANCE" })).filteredTotal).toBe(0)
        const before = yield* memory.get(sharedID, readerA)
        yield* memory.commit(entry("B", "another-source", "more secret B"), admin)
        expect((yield* memory.get(sharedID, readerA)).revision).toBe(before.revision)
        const reopened = new GlobalAdapter(root, backend, "generation-one")
        expect((yield* reopened.query(readerA)).nodes).toEqual((yield* memory.query(readerA)).nodes)
        expect((yield* Effect.promise(() => stat(memory.artifact))).mode & 0o777).toBe(0o600)
      }).pipe(Effect.ensuring(Effect.promise(() => rm(root, { recursive: true, force: true })))),
    )
  })
  test(`${backend}: evidence CAS, retraction, manual support and generation bound revisions`, async () => {
    const root = await mkdtemp(join(tmpdir(), "memory-global-"))
    const memory = new GlobalAdapter(root, backend, "g1")
    await Effect.runPromise(
      Effect.gen(function* () {
        yield* memory.initialize()
        const a = entry("A")
        const written = yield* memory.commit(a, admin)
        const b = entry("B", "same-source-id", "secret-B")
        yield* memory.commit(b, admin)
        yield* memory.commit(entry(undefined, "manual", "human support"), admin)
        expect(a.evidence.id).not.toBe(b.evidence.id)
        expect(MemoryEvidence.observationID(a.evidence.origin, "sessions", "same-name")).not.toBe(
          MemoryEvidence.observationID(b.evidence.origin, "sessions", "same-name"),
        )
        expect((yield* memory.commit(a, admin).pipe(Effect.result))._tag).toBe("Failure")
        expect((yield* memory.commit(b, readerA).pipe(Effect.result))._tag).toBe("Failure")
        expect(
          (yield* new GlobalAdapter(root, backend, "g2")
            .retract(a.evidence.id, written.evidenceRevision, readerA)
            .pipe(Effect.result))._tag,
        ).toBe("Failure")
        const result = yield* memory.retract(a.evidence.id, written.evidenceRevision, readerA)
        expect(result.evidenceRevision).not.toBe(written.evidenceRevision)
        const page = yield* memory.query(readerA)
        expect(page.nodes.find((node) => node.id === sharedID)?.content).toBe("human support")
        expect((yield* memory.query(admin)).nodes.find((node) => node.id === sharedID)?.content).toContain("secret-B")
        expect((yield* memory.retract(a.evidence.id, written.evidenceRevision, readerA).pipe(Effect.result))._tag).toBe(
          "Failure",
        )
      }).pipe(Effect.ensuring(Effect.promise(() => rm(root, { recursive: true, force: true })))),
    )
  })
  test(`${backend}: authorized pages bind principal, permissions, filter, snapshot and generation`, async () => {
    const root = await mkdtemp(join(tmpdir(), "memory-global-"))
    const memory = new GlobalAdapter(root, backend, "g1")
    await Effect.runPromise(
      Effect.gen(function* () {
        yield* memory.initialize()
        for (let i = 0; i < 5; i++) yield* memory.commit(entry("A", `source-${i}`, `public-${i}`, `node-${i}`), admin)
        yield* memory.commit(entry("B", "hidden", "private", "hidden-node"), admin)
        const first = yield* memory.query(readerA, { limit: 2 })
        expect(first.nodes.length).toBe(2)
        expect(first.filteredTotal).toBe(5)
        expect(first.nextCursor).toBeDefined()
        const second = yield* memory.query(readerA, { limit: 2, cursor: first.nextCursor })
        expect(second.nodes.length).toBe(2)
        expect(second.nodes[0].id).not.toBe(first.nodes[0].id)
        for (const [actor, filter, instance] of [
          [admin, { limit: 2 }, memory],
          [{ ...readerA, authorizationRevision: "revoked" }, { limit: 2 }, memory],
          [readerA, { limit: 2, source: "manual" as const }, memory],
          [readerA, { limit: 2 }, new GlobalAdapter(root, backend, "g2")],
        ] as const)
          expect((yield* instance.query(actor, { ...filter, cursor: first.nextCursor }).pipe(Effect.result))._tag).toBe(
            "Failure",
          )
        yield* memory.commit(entry("A", "new", "public-new", "node-new"), admin)
        expect((yield* memory.query(readerA, { limit: 2, cursor: first.nextCursor }).pipe(Effect.result))._tag).toBe(
          "Failure",
        )
        expect((yield* memory.query(readerA, { limit: 0 }).pipe(Effect.result))._tag).toBe("Failure")
        expect((yield* memory.query(readerA, { cursor: "broken" }).pipe(Effect.result))._tag).toBe("Failure")
      }).pipe(Effect.ensuring(Effect.promise(() => rm(root, { recursive: true, force: true })))),
    )
  })
  test(`${backend}: denied edge support and intermediary nodes never participate in traversal`, async () => {
    const root = await mkdtemp(join(tmpdir(), "memory-global-"))
    const memory = new GlobalAdapter(root, backend, "g1")
    await Effect.runPromise(
      Effect.gen(function* () {
        yield* memory.initialize()
        for (const input of [
          entry("A", "a", "start", "start"),
          entry("A", "end", "end", "end"),
          entry("B", "mid", "secret", "mid"),
        ])
          yield* memory.commit(input, admin)
        const startID = entry("A", "a", "start", "start").nodes[0].id
        const middleID = entry("B", "mid", "secret", "mid").nodes[0].id
        const endID = entry("A", "end", "end", "end").nodes[0].id
        const input = entry("B", "edge", "private support", "start")
        const target = { type: "edge" as const, sourceID: startID, targetID: middleID, relation: "depends" }
        const other = { ...target, sourceID: middleID, targetID: endID }
        yield* memory.commit(
          {
            ...input,
            supports: [
              ...input.supports,
              ...[target, other].map((target) => ({
                version: 1 as const,
                id: MemoryEvidence.supportID(input.evidence.id, target),
                evidenceID: input.evidence.id,
                target,
                access: input.evidence.access,
              })),
            ],
          },
          admin,
        )
        expect(yield* memory.traverse(startID, readerA, { depth: 3 })).toEqual([])
        expect((yield* memory.traverse(startID, admin, { depth: 3 })).length).toBe(2)
        expect((yield* memory.get(middleID, readerA).pipe(Effect.result))._tag).toBe("Failure")
        const denied = { ...admin, traverse: { ...admin.traverse, projectKeys: [] } }
        expect((yield* memory.traverse(startID, denied).pipe(Effect.result))._tag).toBe("Failure")
      }).pipe(Effect.ensuring(Effect.promise(() => rm(root, { recursive: true, force: true })))),
    )
  })
  test(`${backend}: corruption, broad permissions, symlinks and absent reads do not initialize or overwrite storage`, async () => {
    const root = await mkdtemp(join(tmpdir(), "memory-global-"))
    const memory = new GlobalAdapter(join(root, "new"), backend, "g1")
    await Effect.runPromise(
      Effect.gen(function* () {
        expect((yield* memory.query(admin).pipe(Effect.result))._tag).toBe("Failure")
        expect(yield* Effect.promise(() => Bun.file(memory.artifact).exists())).toBeFalse()
        yield* memory.initialize()
        yield* Effect.promise(() => chmod(memory.artifact, 0o644))
        expect((yield* memory.query(admin).pipe(Effect.result))._tag).toBe("Failure")
        yield* Effect.promise(() => chmod(memory.artifact, 0o600))
        yield* Effect.promise(() => Bun.write(memory.artifact, "corrupt"))
        const bytes = yield* Effect.promise(() => readFile(memory.artifact))
        expect((yield* memory.initialize().pipe(Effect.result))._tag).toBe("Failure")
        expect(yield* Effect.promise(() => readFile(memory.artifact))).toEqual(bytes)
        yield* Effect.promise(() => symlink(join(root, "new"), join(root, "linked")))
        expect(
          (yield* new GlobalAdapter(join(root, "linked"), backend, "g1").query(admin).pipe(Effect.result))._tag,
        ).toBe("Failure")
      }).pipe(Effect.ensuring(Effect.promise(() => rm(root, { recursive: true, force: true })))),
    )
  })
}

for (const backend of ["graphify", "sqlite"] as const) {
  test(`${backend}: concurrent evidence CAS commits exactly once and leaves independent supports intact`, async () => {
    const root = await mkdtemp(join(tmpdir(), "memory-global-"))
    const memory = new GlobalAdapter(root, backend, "g1")
    await Effect.runPromise(
      Effect.gen(function* () {
        yield* memory.initialize()
        const input = entry("A")
        const previous = yield* memory.commit(input, admin)
        yield* memory.commit(entry("B"), admin)
        const update = {
          ...input,
          ifAbsent: false,
          expectedRevision: previous.evidenceRevision,
          supports: input.supports.map((support) => ({ ...support, content: "new content" })),
        }
        const results = yield* Effect.all(
          [
            memory.commit(update, admin).pipe(Effect.result),
            new GlobalAdapter(root, backend, "g1").commit(update, admin).pipe(Effect.result),
          ],
          { concurrency: 2 },
        )
        expect(results.filter((result) => result._tag === "Success").length).toBe(1)
        expect(results.filter((result) => result._tag === "Failure").length).toBe(1)
        expect((yield* memory.get(sharedID, admin)).contributions.length).toBe(2)
        expect((yield* memory.get(sharedID, readerA)).content).toBe("new content")
      }).pipe(Effect.ensuring(Effect.promise(() => rm(root, { recursive: true, force: true })))),
    )
  })
  test(`${backend}: private session support and unresolved origin require explicit grants and principal`, async () => {
    const root = await mkdtemp(join(tmpdir(), "memory-global-"))
    const memory = new GlobalAdapter(root, backend, "g1")
    await Effect.runPromise(
      Effect.gen(function* () {
        yield* memory.initialize()
        const input = entry("A", "private", "private-session")
        const privateAccess = { visibility: "session" as const }
        yield* memory.commit(
          {
            ...input,
            evidence: { ...input.evidence, access: privateAccess },
            supports: input.supports.map((support) => ({ ...support, access: privateAccess })),
          },
          admin,
        )
        const denied = { ...readerA, read: { ...readerA.read, sessionIDs: [] } }
        expect((yield* memory.query(denied)).authorizedTotal).toBe(0)
        const origin = {
          ...input.evidence.origin,
          id: "old-unknown",
          projectKey: undefined,
          resolution: "unresolved" as const,
        }
        const id = MemoryEvidence.evidenceID(origin, input.evidence.sourceRevision, input.evidence.extractorVersion)
        const access = { visibility: "unresolved" as const, principalID: "operator" }
        yield* memory.commit(
          {
            ...input,
            evidence: { ...input.evidence, id, origin, access },
            supports: input.supports.map((support) => ({
              ...support,
              evidenceID: id,
              id: MemoryEvidence.supportID(id, support.target),
              content: "unresolved-private",
              access,
            })),
          },
          admin,
        )
        const other = { ...admin, id: "another-operator" }
        expect(JSON.stringify(yield* memory.query(other))).not.toContain("unresolved-private")
        expect(JSON.stringify(yield* memory.query(admin))).toContain("unresolved-private")
        expect(
          (yield* memory
            .commit({ ...input, evidence: { ...input.evidence, origin, id, access: { visibility: "global" } } }, admin)
            .pipe(Effect.result))._tag,
        ).toBe("Failure")
      }).pipe(Effect.ensuring(Effect.promise(() => rm(root, { recursive: true, force: true })))),
    )
  })
}
