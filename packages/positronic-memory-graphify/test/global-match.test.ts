import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Database } from "bun:sqlite"
import { Effect } from "effect"
import { GlobalAdapter } from "../src/global-adapter"
import { GlobalSqlite } from "../src/global-sqlite"
import { MemoryEvidence } from "../src/evidence"
import { admin, principal } from "./fixture/global-corpus"

const now = "2026-10-13T00:00:00.000Z"
const readerA = principal(["A"])
const shared = MemoryEvidence.entityID("repo:architecture", "entity", "component:deploy")
const pipeline = MemoryEvidence.entityID("repo:architecture", "entity", "component:pipeline")
const global = MemoryEvidence.entityID("human:notes", "entity", "note:global")
const secret = MemoryEvidence.entityID("repo:architecture", "entity", "component:secret")
const mixed = MemoryEvidence.entityID("repo:architecture", "entity", "component:mixed")

interface Support {
  readonly projectKey?: string
  readonly sessionID?: string
  readonly label?: string
  readonly content: string
  readonly metadata?: Record<string, string>
}
interface Entry {
  readonly nodeID: string
  readonly domain: string
  readonly semanticKey: string
  readonly supports: readonly Support[]
}
/** One commit per support: every evidence keeps its own grants and revisions. */
function* commits(entry: Entry) {
  const node = {
    id: entry.nodeID,
    domain: entry.domain,
    semanticKey: entry.semanticKey,
    kind: "entity" as const,
    revision: "server-owned",
    createdAt: now,
    updatedAt: now,
  }
  for (const [index, support] of entry.supports.entries()) {
    const origin: MemoryEvidence.Origin = {
      version: 1,
      kind: support.projectKey ? "session" : "manual",
      id: `${entry.nodeID}-${index}`,
      projectKey: support.projectKey,
      sessionID: support.sessionID,
      resolution: "verified",
    }
    const evidenceID = MemoryEvidence.evidenceID(origin, `source-${index}`, "fixture-v1")
    const access: MemoryEvidence.Access = { visibility: support.projectKey ? "project" : "global" }
    yield {
      ifAbsent: true,
      evidence: {
        version: 1,
        id: evidenceID,
        revision: "server-owned",
        origin,
        sourceRevision: `source-${index}`,
        fingerprint: `fingerprint-${index}`,
        extractorVersion: "fixture-v1",
        observedAt: now,
        validity: "valid",
        access,
      } satisfies MemoryEvidence.Evidence,
      nodes: index === 0 ? [node] : [],
      supports: [
        {
          version: 1,
          id: MemoryEvidence.supportID(evidenceID, { type: "node", nodeID: entry.nodeID }),
          evidenceID,
          target: { type: "node", nodeID: entry.nodeID },
          access,
          label: support.label,
          content: support.content,
          metadata: support.metadata,
        } satisfies MemoryEvidence.Support,
      ],
    }
  }
}
async function seed(memory: GlobalAdapter) {
  const entries: Entry[] = [
    {
      nodeID: shared,
      domain: "repo:architecture",
      semanticKey: "component:deploy",
      supports: [
        { projectKey: "A", sessionID: "session-shared", content: "deploy release notes café", label: "deploy" },
      ],
    },
    {
      nodeID: pipeline,
      domain: "repo:architecture",
      semanticKey: "component:pipeline",
      supports: [{ projectKey: "A", sessionID: "session-shared", content: "deploy pipeline checklist" }],
    },
    {
      nodeID: global,
      domain: "human:notes",
      semanticKey: "note:global",
      supports: [{ content: "release checklist global", metadata: { description: "release notes" } }],
    },
    {
      nodeID: secret,
      domain: "repo:architecture",
      semanticKey: "component:secret",
      supports: [{ projectKey: "B", sessionID: "session-shared", content: "deploy secret for project B" }],
    },
    {
      nodeID: mixed,
      domain: "repo:architecture",
      semanticKey: "component:mixed",
      supports: [
        { content: "release global note" },
        { projectKey: "B", sessionID: "session-shared", content: "deploy hidden detail" },
      ],
    },
  ]
  for (const entry of entries)
    for (const commit of commits(entry)) await Effect.runPromise(memory.commit(commit, admin))
}

const filters = [
  { sessionIDs: ["session-shared"], text: "deploy", limit: 50 },
  { projectKeys: ["A"], text: "deploy", limit: 50 },
  { withoutProject: true, text: "release", limit: 50 },
  { text: "deploy", limit: 50 },
  { text: "cafe", limit: 50 },
  { text: "release deploy", limit: 50 },
]
/** The seeded corpus holds five nodes, six evidences and six supports. */
const items = 17
const expected = [
  [shared, pipeline],
  [shared, pipeline],
  [global, mixed],
  [shared, pipeline],
  [shared],
  [shared],
]

for (const backend of ["graphify", "sqlite"] as const) {
  test(`${backend}: a batched read answers the same nodes as one query per filter`, async () => {
    const root = await mkdtemp(join(tmpdir(), "memory-global-match-"))
    const memory = new GlobalAdapter(root, backend, "g1")
    await Effect.runPromise(
      Effect.gen(function* () {
        yield* memory.initialize()
        yield* Effect.promise(() => seed(memory))
        const pages = yield* memory.match(readerA, filters)
        expect(pages.length).toBe(filters.length)
        for (const [index, filter] of filters.entries()) {
          const page = yield* memory.query(readerA, filter)
          expect(pages[index].map((node) => node.id)).toEqual(page.nodes.map((node) => node.id))
          expect(pages[index].map((node) => node.content)).toEqual(page.nodes.map((node) => node.content))
          expect(pages[index].map((node) => node.revision)).toEqual(page.nodes.map((node) => node.revision))
          expect(pages[index].map((node) => node.contributions)).toEqual(page.nodes.map((node) => node.contributions))
          expect([...pages[index].map((node) => node.id)].toSorted()).toEqual([...expected[index]].toSorted())
        }
        // Evidence of a project the principal does not hold never reaches the view.
        const everything = pages[3].map((node) => node.content).join(" ")
        expect(everything).not.toContain("secret")
        expect(everything).not.toContain("hidden detail")
        // A node keeps only the contributions its scope and grants allow.
        expect(pages[2].find((node) => node.id === mixed)?.content).toBe("release global note")
        // The answers keep the order of the requested filters, even when the
        // scopes of the batch are interleaved.
        const interleaved = [filters[0], filters[4], filters[1], filters[5], filters[2], filters[3]]
        const mixedOrder = yield* memory.match(readerA, interleaved)
        for (const [index, filter] of interleaved.entries()) {
          const page = yield* memory.query(readerA, filter)
          expect(mixedOrder[index].map((node) => node.id)).toEqual(page.nodes.map((node) => node.id))
        }
      }).pipe(Effect.ensuring(Effect.promise(() => rm(root, { recursive: true, force: true })))),
    )
  })

  test(`${backend}: a batched read materializes the graph once`, async () => {
    const root = await mkdtemp(join(tmpdir(), "memory-global-match-stats-"))
    const memory = new GlobalAdapter(root, backend, "g1")
    await Effect.runPromise(
      Effect.gen(function* () {
        yield* memory.initialize()
        yield* Effect.promise(() => seed(memory))
        const before = { ...memory.stats }
        yield* memory.match(readerA, filters)
        const batched = { ...memory.stats }
        expect(batched.documents - before.documents).toBe(backend === "sqlite" ? 0 : 1)
        expect(batched.decoded - before.decoded).toBeGreaterThan(0)
        const single = { ...memory.stats }
        for (const filter of filters) yield* memory.query(readerA, filter)
        const repeated = { ...memory.stats }
        // The document backend answers the whole operation from one validated
        // snapshot; the SQLite backend selects candidates and hydrates only them.
        expect(repeated.documents - single.documents).toBe(backend === "sqlite" ? filters.length : 0)
        expect(repeated.decoded - single.decoded).toBe(backend === "sqlite" ? filters.length * items : 0)
        if (backend === "sqlite") expect(batched.decoded - before.decoded).toBeLessThan(repeated.decoded - single.decoded)
        else expect(batched.decoded - before.decoded).toBe(items)
      }).pipe(Effect.ensuring(Effect.promise(() => rm(root, { recursive: true, force: true })))),
    )
  })

  test(`${backend}: the batched read keeps its answer without the SQL narrowing`, async () => {
    if (backend !== "sqlite") return
    const root = await mkdtemp(join(tmpdir(), "memory-global-match-narrowing-"))
    const memory = new GlobalAdapter(root, backend, "g1")
    await Effect.runPromise(
      Effect.gen(function* () {
        yield* memory.initialize()
        yield* Effect.promise(() => seed(memory))
        const database = new Database(join(root, "memory.sqlite"), { create: false, readwrite: true })
        const stats = { decoded: 0 }
        const pages = GlobalSqlite.match(database, readerA, filters, "g1", () => true, false, stats)
        database.close()
        for (const [index, filter] of filters.entries()) {
          const page = yield* memory.query(readerA, filter)
          expect(pages[index].map((node) => node.id)).toEqual(page.nodes.map((node) => node.id))
          expect(pages[index].map((node) => node.content)).toEqual(page.nodes.map((node) => node.content))
        }
      }).pipe(Effect.ensuring(Effect.promise(() => rm(root, { recursive: true, force: true })))),
    )
  })
}
