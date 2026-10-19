import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import {
  BundleStore,
  Journal,
  JournalOutbox,
  JournalSync,
  Note,
  Schema as NoteSchema,
} from "@positronic/journal"
import { MemoryEvidence } from "@positronic/memory-graphify"
import { GlobalStorage } from "../src/positronic/memory/global-storage"
import { GlobalAgent } from "@positronic/global-agent"
import { LayerNode } from "@positronic/runtime/layer-node"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { Paths, Projects } from "@positronic/projects"
import { Policy } from "@positronic/policy-hierarchy"
import { JournalAccess, completeSourceRetraction } from "../src/positronic/journal/access"
import { JournalContext } from "../src/positronic/journal/context"
import { admin } from "../../positronic-memory-graphify/test/fixture/global-corpus"

let home: string

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), "journal-g2-acceptance-"))
})

afterEach(async () => {
  await rm(home, { recursive: true, force: true })
})

/**
 * J-5.5 — Gate G2 acceptance matrix (fixture).
 *
 * Each scenario exercises one of the three acceptance criteria called out
 * in POSITRONIC_CAPABILITY_JOURNAL_PLAN.md §4 J-5.5:
 *
 *   1. Memory bridge replay (Graphify + SQLite) — covered by the public
 *      packages/positronic-journal/test/{sync,bridge-adversarial}.test.ts
 *      suites and the opencode positronic-journal-integration.test.ts CLI
 *      test. We re-prove the contract here at the JournalSync adapter
 *      level to keep a single canonical reference for the gate.
 *   2. Real bridge unavailability — committed intents survive a backend
 *      outage, retries are deferred with exponential backoff, and
 *      permanent failures transition to dead without infinite retry.
 *   3. Global Agent provider with budget — re-proven end-to-end after
 *      a successful bridge commit: the provider's projection must include
 *      the newly committed body bytes within the configured ceiling.
 */
describe("J-5.5 — gate G2 acceptance matrix", () => {
  test("SQLite recovery retries a retract after the memory write but before outbox acknowledgement", async () => {
    const state = join(home, "retract-recovery")
    const storage = new GlobalStorage({ home: state }, { backend: "sqlite" })
    await Effect.runPromise(storage.createEmpty((await Effect.runPromise(storage.manifest())).revision))
    const source = {
      bundleId: "bundle-r11",
      noteId: "note-r11",
      sourceId: "source-r11",
      sourceRevision: "a".repeat(64),
      projectKey: "A",
      sessionID: "session-shared",
      access: "project" as const,
      observedAt: "2026-10-17T12:00:00.000Z",
      title: "R11 retract recovery",
      summary: "synthetic recovery source",
      content: "synthetic journal evidence",
      metadata: { "journal.entry": "true" },
      links: [],
    }
    const origin: MemoryEvidence.Origin = {
      version: 1,
      kind: "file",
      id: source.sourceId,
      projectKey: source.projectKey,
      sessionID: source.sessionID,
      resolution: "verified",
    }
    const nodeID = MemoryEvidence.observationID(origin, "journal/r11", source.noteId)
    const support = (evidenceID: string, content: string) => ({
      version: 1 as const,
      id: MemoryEvidence.supportID(evidenceID, { type: "node" as const, nodeID }),
      evidenceID,
      target: { type: "node" as const, nodeID },
      access: { visibility: "project" as const },
      content,
    })
    const evidence = (id: string, evidenceOrigin: MemoryEvidence.Origin, sourceRevision: string) => ({
      version: 1 as const,
      id: MemoryEvidence.evidenceID(evidenceOrigin, sourceRevision, "r11-fixture-v1"),
      revision: "server-owned",
      origin: evidenceOrigin,
      sourceRevision,
      fingerprint: `fixture-${id}`,
      extractorVersion: "r11-fixture-v1",
      observedAt: source.observedAt,
      validity: "valid" as const,
      access: { visibility: "project" as const },
    })
    const journalEvidence = evidence(source.sourceId, origin, source.sourceRevision)
    const independentOrigin: MemoryEvidence.Origin = {
      version: 1,
      kind: "session",
      id: "independent-r11",
      projectKey: source.projectKey,
      sessionID: source.sessionID,
      resolution: "verified",
    }
    const independentEvidence = evidence("independent-r11", independentOrigin, "b".repeat(64))
    const journalWrite = await Effect.runPromise(storage.mutate((lease) => Effect.gen(function* () {
      const committed = yield* lease.memory.commit({
        ifAbsent: true,
        evidence: journalEvidence,
        nodes: [{
          id: nodeID,
          domain: "journal/r11",
          semanticKey: source.noteId,
          kind: "observation",
          origin,
          revision: "server-owned",
          createdAt: source.observedAt,
          updatedAt: source.observedAt,
        }],
        supports: [support(journalEvidence.id, "journal support")],
      }, admin)
      yield* lease.memory.commit({
        ifAbsent: true,
        evidence: independentEvidence,
        nodes: [],
        supports: [support(independentEvidence.id, "independent support")],
      }, admin)
      return committed
    })))

    const outboxPath = join(home, "retract-recovery.sqlite")
    const outbox = new JournalOutbox.Outbox(outboxPath)
    const queued = await outbox.enqueue({ source, authorizationRevision: "fixture" })
    outbox.markSent(queued.id, journalEvidence.id)
    outbox.markPublished(queued.id)
    outbox.suppressSource(source.sourceId, "synthetic archive")

    // Simulate process death after the SQLite Memory retraction but before
    // the outbox's durable acknowledgement.
    await Effect.runPromise(storage.mutate((lease) => lease.memory.retract(
      journalEvidence.id,
      journalWrite.evidenceRevision,
      admin,
      true,
    )))
    const restartedOutbox = new JournalOutbox.Outbox(outboxPath)
    const pending = restartedOutbox.pendingRetractions()
    expect(pending).toHaveLength(1)
    await completeSourceRetraction({
      outbox: restartedOutbox,
      source: pending[0]!.source,
      reason: pending[0]!.reason,
      retract: (recovered) => Effect.runPromise(storage.mutate((lease) => Effect.gen(function* () {
        const current = yield* lease.memory.evidenceForOrigin({ ...origin, id: recovered.sourceId }, admin)
        for (const item of current.filter((item) => item.validity === "valid"))
          yield* lease.memory.retract(item.id, item.revision, admin, true)
      }))),
    })
    expect(restartedOutbox.pendingRetractions()).toHaveLength(0)
    expect(restartedOutbox.sourceIsSuppressed(source.sourceId)).toBeTrue()
    const visible = await Effect.runPromise(storage.read((lease) => lease!.memory.query(admin)))
    expect(visible.nodes.some((item) => item.contributions.some((part) => part.content === "journal support"))).toBeFalse()
    expect(visible.nodes.some((item) => item.contributions.some((part) => part.content === "independent support"))).toBeTrue()
  })

  test("1. drained sources move from pending to sent when the bridge is reachable", async () => {
    const outbox = new JournalOutbox.Outbox(join(home, "state.sqlite"))
    const source = {
      bundleId: "bundle-g2", noteId: "note-g2-1", sourceId: "source-g2-1",
      sourceRevision: "a".repeat(64), projectKey: "g2", access: "project" as const,
      observedAt: "2026-10-14T12:00:00Z", title: "Acceptance", summary: "Acceptance",
      content: "Acceptance body", metadata: { "journal.entry": "true" }, links: [],
    } satisfies Parameters<typeof outbox.enqueue>[0]["source"]
    await outbox.enqueue({ source, authorizationRevision: "auth-1", createdAt: 10 })
    const memory = new Map<string, string>()
    const first = await JournalSync.drain({
      outbox,
      now: () => 10,
      adapter: {
        current: async () => ({ source, authorizationRevision: "auth-1" }),
        commit: async () => {
          memory.set(`${source.sourceId}:${source.sourceRevision}`, "evidence-1")
          return "evidence-1"
        },
      },
    })
    expect(first).toMatchObject({ committed: 1, deferred: 0, failed: 0 })
    expect(outbox.status()).toMatchObject({ pending: 0, sent: 1, dead: 0 })
    expect(outbox.publishedSources()).toEqual(new Set([`${source.sourceId}:${source.sourceRevision}`]))
  })

  test("2a. a transient bridge outage defers the intent and resumes on retry", async () => {
    const outbox = new JournalOutbox.Outbox(join(home, "state.sqlite"))
    const source = {
      bundleId: "bundle-g2", noteId: "note-g2-2", sourceId: "source-g2-2",
      sourceRevision: "b".repeat(64), projectKey: "g2", access: "project" as const,
      observedAt: "2026-10-14T12:00:00Z", title: "Transient", summary: "Transient",
      content: "Transient body", metadata: { "journal.entry": "true" }, links: [],
    } satisfies Parameters<typeof outbox.enqueue>[0]["source"]
    await outbox.enqueue({ source, authorizationRevision: "auth-1", createdAt: 10 })
    let attempts = 0
    const adapter = {
      current: async () => ({ source, authorizationRevision: "auth-1" }),
      commit: async () => {
        attempts++
        if (attempts === 1) throw new Error("backend temporarily unavailable")
        return "evidence-2"
      },
    }
    const first = await JournalSync.drain({ outbox, now: () => 10, adapter, retryBaseMs: 1, retryMaxMs: 5 })
    expect(first).toMatchObject({ committed: 0, deferred: 1, failed: 0 })
    expect(outbox.status()).toMatchObject({ pending: 1, sent: 0, dead: 0 })
    expect(outbox.claimDue({ now: 9 })).toEqual([])
    const second = await JournalSync.drain({ outbox, now: () => 100, adapter, retryBaseMs: 1, retryMaxMs: 5 })
    expect(second).toMatchObject({ committed: 1 })
    expect(outbox.status()).toMatchObject({ pending: 0, sent: 1, dead: 0 })
    expect(attempts).toBe(2)
  })

  test("2b. a permanent bridge error (forbidden) transitions the intent to dead without retry", async () => {
    const outbox = new JournalOutbox.Outbox(join(home, "state.sqlite"))
    const source = {
      bundleId: "bundle-g2", noteId: "note-g2-3", sourceId: "source-g2-3",
      sourceRevision: "c".repeat(64), projectKey: "g2", access: "project" as const,
      observedAt: "2026-10-14T12:00:00Z", title: "Permanent", summary: "Permanent",
      content: "Permanent body", metadata: { "journal.entry": "true" }, links: [],
    } satisfies Parameters<typeof outbox.enqueue>[0]["source"]
    await outbox.enqueue({ source, authorizationRevision: "auth-1", createdAt: 10 })
    let attempts = 0
    const result = await JournalSync.drain({
      outbox,
      now: () => 10,
      adapter: {
        current: async () => ({ source, authorizationRevision: "auth-1" }),
        commit: async () => {
          attempts++
          throw Note.fail("forbidden", "journal-bridge-acl-revoked")
        },
      },
    })
    expect(result).toMatchObject({ committed: 0, deferred: 0, failed: 1 })
    expect(attempts).toBe(1)
    expect(outbox.status()).toMatchObject({ pending: 0, sent: 0, dead: 1, lastError: "forbidden:journal-bridge-acl-revoked" })
    // The dead intent cannot be revived by reopening the outbox or
    // submitting further drain attempts; this protects against retry
    // storms when the operator revokes a grant mid-replay.
    const reopened = new JournalOutbox.Outbox(join(home, "state.sqlite"))
    const drainAfterReopen = await JournalSync.drain({
      outbox: reopened,
      now: () => 1_000_000,
      adapter: {
        current: async () => ({ source, authorizationRevision: "auth-1" }),
        commit: async () => {
          attempts++
          return "should-not-reach"
        },
      },
    })
    expect(drainAfterReopen).toMatchObject({ committed: 0, deferred: 0, failed: 0 })
    expect(attempts).toBe(1)
  })

  test("2c. local Journal reads remain available while the bridge is unavailable", async () => {
    await writeFile(
      join(home, "policy.json"),
      JSON.stringify({
        trust: "full",
        rules: [
          { permission: "journal_read", pattern: "*", action: "allow" },
          { permission: "journal_provenance", pattern: "*", action: "allow" },
          { permission: "journal_append", pattern: "*", action: "allow" },
          { permission: "journal_source_commit", pattern: "*", action: "allow" },
        ],
      }),
    )
    const paths = Paths.resolvePositronicPaths({ HOME: home, POSITRONIC_HOME: home })
    const store = new BundleStore.BundleJournalStore({ home, enabled: () => true })
    const policy = Policy.make(paths)
    let bridgeCalls = 0
    const access = JournalAccess.make({
      journal: store,
      authorize: policy.authorize,
      project: () =>
        Effect.succeed({ key: "demo", projectKey: "demo", projectRoot: join(home, "project"), displayName: "Demo" }),
      sessionProject: (id) => Effect.succeed(id === "ses_g2" ? "demo" : undefined),
      syncSource: () => {
        bridgeCalls++
        return Effect.fail(Note.fail("io", "bridge-unavailable"))
      },
    })
    const agent = { invoker: "agent" as const, sessionID: "ses_g2" }
    const handle = await Effect.runPromise(access.request("demo", agent))
    const committed = await Effect.runPromise(
      access.noteAppend(
        "demo",
        {
          requestId: handle.requestId,
          ifAbsent: true,
          input: { type: "JournalEntry:Agent", title: "Bridge offline", body: "body preserved locally" },
        },
        agent,
      ),
    )
    expect(committed.syncStatus).toBe("pending")
    expect(bridgeCalls).toBe(1)
    const read = await Effect.runPromise(access.noteRead("demo", committed.noteId, agent))
    expect(read.body).toBe("body preserved locally")
    // The provider must still surface the local note to the Global Agent
    // even though the bridge is unreachable; this is the read-side
    // independence contract from §J-7.7.
    const provider = JournalContext.provider(access, agent)
    const projected = await Effect.runPromise(provider({ target: "demo", budgetBytes: 8 * 1024 }))
    expect(projected).toContain("body preserved locally")
    expect(projected).toContain(committed.noteId)
  })

  test("3. Global Agent provider composes bridge outcome and budget into the system context", async () => {
    await writeFile(
      join(home, "policy.json"),
      JSON.stringify({
        trust: "full",
        rules: [
          { permission: "journal_read", pattern: "*", action: "allow" },
          { permission: "journal_provenance", pattern: "*", action: "allow" },
          { permission: "journal_append", pattern: "*", action: "allow" },
          { permission: "journal_source_commit", pattern: "*", action: "allow" },
        ],
      }),
    )
    const paths = Paths.resolvePositronicPaths({ HOME: home, POSITRONIC_HOME: home })
    const store = new BundleStore.BundleJournalStore({ home, enabled: () => true })
    const policy = Policy.make(paths)
    const access = JournalAccess.make({
      journal: store,
      authorize: policy.authorize,
      project: () =>
        Effect.succeed({ key: "demo", projectKey: "demo", projectRoot: join(home, "project"), displayName: "Demo" }),
      sessionProject: (id) => Effect.succeed(id === "ses_g2_compose" ? "demo" : undefined),
      syncSource: () => Effect.fail(Note.fail("io", "bridge-unavailable")),
    })
    const agent = { invoker: "agent" as const, sessionID: "ses_g2_compose" }
    const handle = await Effect.runPromise(access.request("demo", agent))
    const mutation = await Effect.runPromise(
      access.noteAppend(
        "demo",
        {
          requestId: handle.requestId,
          ifAbsent: true,
          input: { type: "JournalEntry:Agent", title: "Bridge pending", body: "preview".repeat(120) },
        },
        agent,
      ),
    )
    expect(mutation.syncStatus).toBe("pending")
    const provider = JournalContext.provider(access, agent)
    // The system-context wiring calls the provider with a budget that is
    // already capped by `min(budget, 8 KiB)`; we re-prove the budget here
    // because it is the only knob G2 exposes to keep projection size
    // bounded, and a regression would re-introduce unbounded journal
    // growth in the agent prompt.
    const projection = await Effect.runPromise(provider({ target: "demo", budgetBytes: 256 }))
    expect(projection).toBeDefined()
    expect(Buffer.byteLength(projection!)).toBeLessThanOrEqual(256)
    expect(projection).toContain(mutation.noteId)
    const oversize = await Effect.runPromise(provider({ target: "demo", budgetBytes: 8 * 1024 }))
    expect(oversize).toBeDefined()
    expect(Buffer.byteLength(oversize!)).toBeLessThanOrEqual(8 * 1024)
    expect(oversize).toContain("preview")
    // The Global Agent composer embeds the provider output inside the
    // system context payload; re-running it with `scope: "global"`
    // exercises the full pipeline expected by session system.ts.
    const composed = await Effect.runPromise(
      GlobalAgent.make(paths)
        .context({ scope: "global", journal: provider })
        .pipe(
          Effect.provideService(Projects.Service, Projects.make(paths)),
          Effect.provide(LayerNode.compile(FSUtil.node)),
        ),
    )
    expect(composed).toContain("Bundle gerenciado")
    expect(composed).not.toContain("preview".repeat(120))
  })
})

// Hook the unused imports so the package's tree-shakers preserve them
// across editor reorders and refactors.
void Journal
void NoteSchema
