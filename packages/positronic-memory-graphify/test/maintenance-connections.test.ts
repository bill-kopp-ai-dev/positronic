import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import { GlobalAdapter } from "../src/global-adapter"
import { MemoryEvidence } from "../src/evidence"
import { admin, readerA, entry, sharedID } from "./fixture/global-corpus"

for (const backend of ["graphify", "sqlite"] as const) {
  test(`${backend}: maintenance cannot infer zero degree from a filtered neighborhood`, async () => {
    const root = await mkdtemp(join(tmpdir(), "memory-maintenance-degree-"))
    const memory = new GlobalAdapter(root, backend, "g1")
    await Effect.runPromise(Effect.gen(function* () {
      yield* memory.initialize()
      yield* memory.commit(entry("A"), admin)
      expect(yield* memory.connections(sharedID, readerA)).toBe(0)
      const privateNode = entry("B", "private", "private data", "private-node")
      const target = { type: "edge" as const, sourceID: sharedID, targetID: privateNode.nodes[0]!.id, relation: "related" }
      const saved = yield* memory.commit({ ...privateNode, supports: [...privateNode.supports, {
        version: 1, id: MemoryEvidence.supportID(privateNode.evidence.id, target),
        evidenceID: privateNode.evidence.id, target, access: { visibility: "project" },
      }] }, admin)
      expect(yield* memory.connections(sharedID, readerA)).toBeUndefined()
      expect(yield* memory.connections(sharedID, admin)).toBe(1)
      expect(yield* memory.connections("missing-node", admin)).toBeUndefined()
      yield* memory.retract(privateNode.evidence.id, saved.evidenceRevision, admin)
      expect(yield* memory.connections(sharedID, readerA)).toBe(0)
    }).pipe(Effect.ensuring(Effect.promise(() => rm(root, { recursive: true, force: true })))))
  })
}
