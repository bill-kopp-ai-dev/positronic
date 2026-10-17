import { NodeHttpServer } from "@effect/platform-node"
import { describe, expect, spyOn } from "bun:test"
import yargs from "yargs/yargs"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Context, Effect, Layer, Option, Schema } from "effect"
import { HttpApi, HttpApiBuilder, HttpApiEndpoint, HttpApiGroup } from "effect/unstable/httpapi"
import { HttpClient, HttpClientRequest, HttpRouter, HttpServer } from "effect/unstable/http"
import { BundleStore, Inventory, Journal, JournalOutbox, JournalSource, Note, Reconciliation } from "@positronic/journal"
import { MemoryEvidence, MemoryGraph } from "@positronic/memory-graphify"
import { GlobalStorage } from "../../src/positronic/memory/global-storage"
import { admin } from "../../../positronic-memory-graphify/test/fixture/global-corpus"
import { Paths } from "@positronic/projects"
import { Policy } from "@positronic/policy-hierarchy"
import { Tokens } from "@positronic/global-agent"
import { JournalAccess } from "../../src/positronic/journal/access"
import {
  makeJournalHandlers,
  legacyComposite,
  legacyEnvelope,
} from "../../src/server/routes/instance/httpapi/handlers/journal"
import {
  journalEndpoints,
  JournalErrors,
  asJournalError,
  LegacyJournal,
} from "../../src/server/routes/instance/httpapi/groups/journal"
import {
  JournalReconcileRequestSchema,
  JournalReconcileResponseSchema,
  Positronic,
} from "../../src/server/routes/instance/httpapi/groups/positronic"
import { Authorization, authorizationLayer } from "../../src/server/routes/instance/httpapi/middleware/authorization"
import {
  SchemaErrorMiddleware,
  schemaErrorLayer,
} from "../../src/server/routes/instance/httpapi/middleware/schema-error"
import { ServerAuth } from "../../src/server/auth"
import { journalHttp, PositronicJournalNoteCommand } from "../../src/cli/cmd/positronic-journal-note"
import { testEffect } from "../lib/effect"

const agent = { invoker: "agent", sessionID: "ses_writer" } as const
const operator = { invoker: "operator" } as const
const root = "/experimental/positronic/journal/global"
const api = HttpApi.make("journal-test")
  .add(
    HttpApiGroup.make("journal")
      .add(
        ...journalEndpoints,
        HttpApiEndpoint.post("reconcile", Positronic.PositronicPaths.journalReconcile, {
          params: Schema.Struct({ keyOrName: Note.ID }),
          payload: JournalReconcileRequestSchema,
          success: JournalReconcileResponseSchema,
          error: JournalErrors,
        }),
        HttpApiEndpoint.get("legacy", "/experimental/positronic/journal/:keyOrName", {
          params: Schema.Struct({ keyOrName: Note.ID }),
          success: LegacyJournal,
          error: JournalErrors,
        }),
        HttpApiEndpoint.get("session", "/session/:id", {
          params: Schema.Struct({ id: Schema.String }),
          success: Schema.Struct({ id: Schema.String, directory: Schema.String }),
        }),
        HttpApiEndpoint.post("prompt", "/session/:id/prompt_async", {
          params: Schema.Struct({ id: Schema.String }),
          query: Schema.Struct({ directory: Schema.String }),
          payload: Schema.Struct({
            parts: Schema.Array(Schema.Struct({ type: Schema.Literal("text"), text: Schema.String })),
          }),
          success: Schema.Struct({ submitted: Schema.Boolean }),
        }),
      )
      .middleware(Authorization),
  )
  .middleware(SchemaErrorMiddleware)

function makeFixture(home: string, syncSource?: Parameters<typeof JournalAccess.make>[0]["syncSource"]) {
  const paths = Paths.resolvePositronicPaths({ HOME: home, POSITRONIC_HOME: home })
  const store = new BundleStore.BundleJournalStore({ home, enabled: () => true })
  const journal = Journal.make(paths, { enabled: () => true })
  const policy = Policy.make(paths)
  const sessions = new Map<string, string | undefined>([
    ["ses_writer", undefined],
    ["ses_other", undefined],
    ["ses_project", "demo"],
  ])
  const syncCalls: string[] = []
  const syncState: { current: typeof syncSource } = { current: syncSource }
  const access = JournalAccess.make({
    journal: { ...store, ...journal },
    home,
    syncSource: (target, noteId, principal, actor) =>
      syncState.current?.(target, noteId, principal, actor) ?? Effect.sync(() => { syncCalls.push(noteId) }),
    project: (key) =>
      key === "demo" || key === "demo.v1"
        ? Effect.succeed({ key: "demo", projectKey: "demo", projectRoot: join(home, "project"), displayName: "Demo" })
        : Effect.fail(Note.fail(key === "corrupt" ? "io" : "not-found")),
    sessionProject: (id) =>
      sessions.has(id) ? Effect.succeed(sessions.get(id)) : Effect.fail(Note.fail("forbidden", "session-unavailable")),
    authorize: policy.authorize,
  })
  const prompts: unknown[] = []
  return {
    home,
    store,
    access,
    sessions,
    prompts,
    syncCalls,
    policy,
    setSyncSource: (next: typeof syncSource) => { syncState.current = next },
  }
}
class Fixture extends Context.Service<Fixture, ReturnType<typeof makeFixture>>()("JournalTestFixture") {}
const fixtureLayer = Layer.effect(
  Fixture,
  Effect.gen(function* () {
    const home = yield* Effect.acquireRelease(
      Effect.promise(() => mkdtemp(join(tmpdir(), "journal-http-"))),
      (home) => Effect.promise(() => rm(home, { recursive: true, force: true })),
    )
    yield* Effect.promise(() => writeFile(join(home, "policy.json"), JSON.stringify({ trust: "full" })))
    return makeFixture(home)
  }),
)
const handlers = HttpApiBuilder.group(api, "journal", (handlers) =>
  Effect.gen(function* () {
    const fixture = yield* Fixture
    const http = makeJournalHandlers(fixture.access)
    return handlers
      .handle("journalNoteList", http.list)
      .handle("journalNoteSearch", http.search)
      .handle("journalNoteRead", http.read)
      .handle("journalNoteHistory", http.history)
      .handle("journalNoteAppend", http.append)
      .handle("journalNoteUpdate", http.update)
      .handle("journalNoteArchive", http.archive)
      .handle("journalNoteProtection", http.protection)
      .handle("journalNoteLifecycle", http.lifecycle)
      .handle("journalNoteReviewFlag", http.flagReview)
      .handle("journalNoteReviewResolve", http.resolveReview)
      .handle("journalNoteReinforce", http.reinforce)
      .handle("journalNoteRestore", http.restore)
      .handle("journalStorageStats", http.storageStats)
      .handle("journalAgingCandidates", http.agingCandidates)
      .handle("journalRepoMaintenance", http.repoMaintenance)
      .handle("journalCompact", http.compact)
      .handle("journalNoteIndex", http.index)
      .handle("journalRequest", http.request)
      .handle("journalOperation", http.operation)
      .handle("journalOperationByRequest", http.byRequest)
      .handle("reconcile", http.reconcile)
      .handle("session", (ctx) => Effect.succeed({ id: ctx.params.id, directory: fixture.home }))
      .handle("prompt", (ctx) =>
        Effect.sync(() => {
          fixture.prompts.push(ctx)
          return { submitted: true }
        }),
      )
      .handle("legacy", (ctx) =>
        legacyComposite(fixture.access, ctx.params.keyOrName).pipe(
          Effect.map((result) =>
            legacyEnvelope(result, {
              schemaVersion: 1,
              projectKey: "global",
              projectPath: fixture.home,
              journalPointer: join(fixture.home, "journals/global"),
              displayName: "Global",
            }),
          ),
          Effect.mapError(asJournalError),
        ),
      )
  }),
)
const routeLayer = HttpRouter.serve(
  HttpApiBuilder.layer(api).pipe(Layer.provide(handlers), Layer.provide([authorizationLayer, schemaErrorLayer])),
  { disableListenLog: true, disableLogger: true },
).pipe(Layer.provideMerge(NodeHttpServer.layerTest))
const it = testEffect(
  routeLayer.pipe(
    Layer.provideMerge(fixtureLayer),
    Layer.provide([
      ServerAuth.Config.configLayer({ password: Option.some("secret"), username: "opencode" }),
      Layer.mock(Tokens.Service, {
        active: () => Effect.succeed(true),
        authenticate: ({ token }) => Effect.succeed(token === "ptok_valid" ? ("allow" as const) : ("deny" as const)),
      }),
    ]),
  ),
)
const get = (path: string, auth = "Bearer ptok_valid") =>
  HttpClientRequest.get(path).pipe(HttpClientRequest.setHeader("authorization", auth), HttpClient.execute)
const post = (path: string, body: unknown) =>
  HttpClientRequest.post(path).pipe(
    HttpClientRequest.setHeader("authorization", "Bearer ptok_valid"),
    HttpClientRequest.bodyJson(body),
    Effect.flatMap(HttpClient.execute),
  )
const append = (fixture: ReturnType<typeof makeFixture>, body = "private marker") =>
  Effect.gen(function* () {
    const handle = yield* fixture.access.request("global", agent)
    return yield* fixture.access.noteAppend(
      "global",
      { requestId: handle.requestId, ifAbsent: true, input: { type: "JournalEntry:Agent", body } },
      agent,
    )
  })

describe("Journal HTTP and access authority", () => {
  it.live("reconcile HTTP enforces persisted grants, dry-runs, applies by manifest identity and rejects drift", () =>
    Effect.gen(function* () {
      const fixture = yield* Fixture
      const sourceHome = join(fixture.home, "legacy-source")
      yield* Effect.promise(() => mkdir(sourceHome, { recursive: true }))
      yield* Effect.promise(() => writeFile(join(sourceHome, "JOURNAL.md"), [
        "## 2026-10-14T09:00:00Z · operator",
        "",
        "R11 synthetic HTTP import entry.",
        "",
      ].join("\n")))
      const scan = yield* Effect.promise(() => Inventory.scan({ home: sourceHome }, { convertedAt: "2026-10-14T12:00:00Z" }))
      const reportPath = join(fixture.home, "inventory-report.json")
      yield* Effect.promise(() => Inventory.exportScan({ ...scan, destination: reportPath }))
      const payload = {
        sourceHash: scan.sourceHash,
        inventoryReportPath: reportPath,
        reviewedAt: "2026-10-14T12:05:00Z",
        inventoryScan: scan,
        dryRun: true,
      }
      expect(() => Schema.decodeUnknownSync(JournalReconcileRequestSchema)(payload)).not.toThrow()
      const rules = ["journal_read", "journal_provenance", "journal_append", "journal_maintenance"].map((permission) =>
        ({ permission, pattern: "*", action: "allow" as const }))
      yield* Effect.promise(() => writeFile(join(fixture.home, "policy.json"), JSON.stringify({ trust: "default", default: "deny", rules })))
      const denied = yield* post(`${root}/reconcile`, payload)
      expect(denied.status).toBe(403)

      rules.push({ permission: "journal_reconcile", pattern: "*", action: "allow" })
      yield* Effect.promise(() => writeFile(join(fixture.home, "policy.json"), JSON.stringify({ trust: "default", default: "deny", rules })))
      const granted = yield* fixture.access.resolveContext("global", operator, "reconcile")
      expect(granted.principal).toMatchObject({ append: true, reconcile: true, maintenance: true })
      const dryRun = yield* post(`${root}/reconcile`, payload)
      expect(dryRun.status).toBe(200)
      expect(yield* dryRun.json).toMatchObject({ dryRun: true, published: 0, skipped: 1, rejected: 0 })
      expect(fixture.syncCalls).toEqual([])

      const applied = yield* post(`${root}/reconcile`, { ...payload, dryRun: false })
      expect(applied.status).toBe(200)
      const result = Schema.decodeUnknownSync(JournalReconcileResponseSchema)(yield* applied.json)
      expect(result).toMatchObject({ dryRun: false, published: 1, skipped: 0, rejected: 0 })
      expect(result.projections[0]?.noteId).toBe(scan.entries[0]?.noteId)
      expect(fixture.syncCalls).toEqual([scan.entries[0]?.noteId])
      const repeated = yield* post(`${root}/reconcile`, { ...payload, dryRun: false })
      expect(repeated.status).toBe(200)
      expect(yield* repeated.json).toMatchObject({ published: 0, skipped: 1, rejected: 0 })
      expect(fixture.syncCalls).toHaveLength(1)

      const drift = yield* post(`${root}/reconcile`, { ...payload, sourceHash: "0".repeat(64), dryRun: false })
      expect(drift.status).toBe(409)
      const listing = yield* fixture.access.noteList("global", {}, operator)
      expect(listing.items).toHaveLength(1)
      expect(listing.items[0]?.noteId).toBe(scan.entries[0]?.noteId)
    }),
  )

  for (const backend of ["sqlite", "graphify"] as const) it.live(`${backend}: five-entry Stage II import bridges in 3→1→5→2→4 order and keeps evidence identity on replay`, () =>
    Effect.gen(function* () {
      const fixture = yield* Fixture
      const sourceHome = join(fixture.home, "legacy-five")
      yield* Effect.promise(() => mkdir(sourceHome, { recursive: true }))
      yield* Effect.promise(() => writeFile(join(sourceHome, "JOURNAL.md"), [1, 2, 3, 4, 5].flatMap((index) => [
        `## 2026-10-14T${String(8 + index).padStart(2, "0")}:00:00Z · operator`,
        "",
        `R11 five-entry evidence ${index}.`,
        "",
      ]).join("\n")))
      const scan = yield* Effect.promise(() => Inventory.scan({ home: sourceHome }, { convertedAt: "2026-10-14T14:00:00Z" }))
      expect(scan.entries).toHaveLength(5)
      const reportPath = join(fixture.home, "five-inventory.json")
      yield* Effect.promise(() => Inventory.exportScan({ ...scan, destination: reportPath }))
      const stagedBundle = join(fixture.home, "staged-five")
      yield* Effect.promise(() => mkdir(join(stagedBundle, "notes"), { recursive: true }))
      yield* Effect.promise(() => Promise.all(scan.entries.map((entry) =>
        writeFile(join(stagedBundle, "notes", `${entry.noteId}.md`), entry.document))))

      const memory = new GlobalStorage({ home: join(fixture.home, "memory-state") }, { backend })
      yield* memory.createEmpty((yield* memory.manifest()).revision)
      const outboxPath = join(fixture.home, "journal-state", "stage-two-outbox.sqlite")
      yield* Effect.promise(() => mkdir(join(fixture.home, "journal-state"), { recursive: true, mode: 0o700 }))
      const outbox = new JournalOutbox.Outbox(outboxPath)
      const synced: string[] = []
      const attempted: string[] = []
      fixture.setSyncSource((target, noteId, principal) =>
        Effect.gen(function* () {
          yield* Effect.sync(() => attempted.push(noteId))
          const source = yield* fixture.store.noteSource(target, noteId, principal)
          const origin: MemoryEvidence.Origin = {
            version: 1,
            kind: "file",
            id: source.sourceId,
            resolution: "verified",
          }
          const domain = `journal/${MemoryGraph.fingerprint(source.bundleId)}`
          const nodeID = MemoryEvidence.observationID(origin, domain, source.noteId)
          const evidenceID = MemoryEvidence.evidenceID(origin, source.sourceRevision, "journal-okf-v1")
          const targetRef = { type: "node" as const, nodeID }
          const queued = yield* Effect.tryPromise({ try: () => outbox.enqueue({ source, authorizationRevision: principal.authorizationRevision }), catch: () => Note.fail("io") })
          yield* memory.mutate((lease) => lease.memory.commit({
            ifAbsent: true,
            evidence: {
              version: 1,
              id: evidenceID,
              revision: "server-owned",
              origin,
              sourceRevision: source.sourceRevision,
              fingerprint: MemoryGraph.fingerprint([source.sourceId, source.sourceRevision]),
              extractorVersion: "journal-okf-v1",
              observedAt: source.observedAt,
              validity: "valid",
              access: { visibility: "global" },
            },
            nodes: [{
              id: nodeID,
              domain,
              semanticKey: source.noteId,
              origin,
              kind: "observation",
              revision: "server-owned",
              createdAt: source.observedAt,
              updatedAt: source.observedAt,
            }],
            supports: [{
              version: 1,
              id: MemoryEvidence.supportID(evidenceID, targetRef),
              evidenceID,
              target: targetRef,
              access: { visibility: "global" },
              content: source.content,
              metadata: { source: "journal", noteId: source.noteId },
            }],
          }, admin).pipe(Effect.mapError(() => Note.fail("io", "fixture-memory-commit"))))
          yield* Effect.sync(() => {
            outbox.markSent(queued.id, evidenceID)
            outbox.markPublished(queued.id)
            synced.push(noteId)
          })
        }).pipe(Effect.mapError(() => Note.fail("io", "fixture-bridge"))),
      )

      const operatorContext = yield* fixture.access.resolveContext("global", operator, "reconcile")
      const order = [2, 0, 4, 1, 3]
      const orderedScan = { ...scan, entries: order.map((position) => scan.entries.find((entry) => entry.position === position)!) }
      const payload = {
        sourceHash: scan.sourceHash,
        inventoryReportPath: reportPath,
        reviewedAt: "2026-10-14T14:05:00Z",
        inventoryScan: orderedScan,
        dryRun: true,
      }
      const dryRun = yield* post(`${root}/reconcile`, payload)
      expect(dryRun.status).toBe(200)
      expect(yield* dryRun.json).toMatchObject({ dryRun: true, published: 0, skipped: 5, rejected: 0 })
      expect(synced).toEqual([])

      const applied = yield* post(`${root}/reconcile`, { ...payload, dryRun: false })
      expect(applied.status).toBe(200)
      const result = Schema.decodeUnknownSync(JournalReconcileResponseSchema)(yield* applied.json)
      expect(result).toMatchObject({ dryRun: false, published: 5, skipped: 0, rejected: 0 })
      expect(result.projections.map((item) => item.noteId)).toEqual(orderedScan.entries.map((entry) => entry.noteId))
      expect(attempted).toEqual(orderedScan.entries.map((entry) => entry.noteId))
      expect(synced).toEqual(orderedScan.entries.map((entry) => entry.noteId))
      const beforeReplay = yield* memory.read((lease) => lease!.memory.evidenceInventory(admin))
      expect(beforeReplay).toHaveLength(5)

      const replay = yield* Effect.promise(() => Reconciliation.replayFromInventory({
        inventoryScan: orderedScan,
        bundlePath: stagedBundle,
        inventoryReportPath: reportPath,
        reviewedAt: "2026-10-14T14:06:00Z",
      }))
      expect(replay.projections.map((item) => item.action)).toEqual(Array(5).fill("skip"))
      const repeated = yield* post(`${root}/reconcile`, { ...payload, dryRun: false })
      expect(yield* repeated.json).toMatchObject({ published: 0, skipped: 5, rejected: 0 })
      expect(synced).toHaveLength(5)
      const afterReplay = yield* memory.read((lease) => lease!.memory.evidenceInventory(admin))
      expect(afterReplay.map((item) => item.id).sort()).toEqual(beforeReplay.map((item) => item.id).sort())
      expect(afterReplay.map((item) => item.sourceRevision).sort()).toEqual(
        beforeReplay.map((item) => item.sourceRevision).sort(),
      )
      expect(operatorContext.principal).toMatchObject({ append: true, reconcile: true, maintenance: true })
    }),
  )

  it.live(
    "Journal Navigator renders and maintains notes through an authenticated TCP server, recovers a lost reply and clears revoked data",
    () =>
      Effect.gen(function* () {
        const fixture = yield* Fixture
        const handle = yield* fixture.access.request("global", agent)
        yield* fixture.access.noteAppend(
          "global",
          {
            requestId: handle.requestId,
            ifAbsent: true,
            input: {
              type: "JournalEntry:Agent",
              title: "Remote acceptance",
              body: "Remote authenticated terminal · 日本語",
            },
          },
          agent,
        )
        const server = yield* HttpServer.HttpServer
        if (server.address._tag !== "TcpAddress") throw new Error("TCP test server required")
        const port = server.address.port
        const child = yield* Effect.acquireRelease(
          Effect.sync(() =>
            Bun.spawn(["bun", "run", "test/fixture/journal-remote.tsx"], {
              cwd: join(import.meta.dir, "../../../tui"),
              env: {
                ...process.env,
                POSITRONIC_JOURNAL_TEST_SERVER: `http://127.0.0.1:${port}`,
                POSITRONIC_JOURNAL_TEST_POLICY: join(fixture.home, "policy.json"),
              },
              stdout: "pipe",
              stderr: "pipe",
            }),
          ),
          (child) =>
            Effect.sync(() => {
              if (child.exitCode === null) child.kill()
            }),
        )
        const [exit, output, errors] = yield* Effect.promise(() =>
          Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()]),
        )
        expect(errors).toBe("")
        expect(exit).toBe(0)
        expect(JSON.parse(output)).toMatchObject({
          success: true,
          lostReply: true,
          mutations: 6,
          operationIds: 6,
          lookups: 1,
          auditKinds: expect.arrayContaining(["lifecycle", "archive", "restore", "protection", "review"]),
          revoked: true,
        })
      }),
  )

  it.live("maintenance delegation cannot bypass policy or the operator role gate", () => Effect.gen(function* () {
    const fixture = yield* Fixture
    const saved = yield* append(fixture)
    const delegated: JournalAccess.Actor = { invoker: "runtime", sessionID: "ses_writer",
      revalidateDelegation: async () => true,
      delegation: { task: "memory-maintenance", key: "test-cool", action: "cool", noteId: saved.noteId, revision: saved.documentRevision } }
    const handle = yield* fixture.access.request("global", delegated)
    yield* Effect.promise(() => writeFile(join(fixture.home, "policy.json"), JSON.stringify({ trust: "full",
      rules: [{ permission: "journal_lifecycle", pattern: "*", action: "deny" }] })))
    const denied = yield* fixture.access.setLifecycle("global", saved.noteId, { requestId: handle.requestId,
      expectedRevision: saved.documentRevision, lifecycle: "cold", reason: "delegated" }, delegated).pipe(Effect.exit)
    expect(denied._tag).toBe("Failure")
    expect((yield* fixture.access.noteRead("global", saved.noteId, operator)).summary.lifecycle).toBe("active")
    expect((yield* fixture.access.setProtected("global", saved.noteId, { requestId: handle.requestId,
      expectedRevision: saved.documentRevision, protected: false, confirmation: "UNPROTECT JOURNAL NOTE", reason: "forged" }, delegated).pipe(Effect.exit))._tag).toBe("Failure")
  }))

  it.live("graph statistics have partial coverage and discard global inventory if grants change during sampling", () => Effect.gen(function* () {
    const fixture = yield* Fixture
    yield* append(fixture)
    let revokeOnSample = false
    let revoked = false
    const access = JournalAccess.make({
      journal: fixture.store,
      project: () => Effect.fail(Note.fail("not-found")),
      sessionProject: () => Effect.succeed(undefined),
      authorize: () => Effect.succeed({ action: revoked ? "deny" as const : "allow" as const, scope: "global", trust: "full" }),
      sourceStatus: () => Effect.sync(() => { if (revokeOnSample) revoked = true; return "synced" as const }),
    })
    const stats = yield* access.storageStats("global", operator)
    expect(stats.graphSync).toEqual({ synced: 1, pending: 0, unavailable: 0, coverage: "partial" })
    revokeOnSample = true
    const failure = yield* Effect.flip(access.storageStats("global", operator))
    expect(failure).toMatchObject({ reason: "forbidden", code: "authorization-changed" })
  }))
  it.live("project maintenance does not authorize a private global disk inventory", () => Effect.gen(function* () {
    const fixture = yield* Fixture
    yield* Effect.promise(() => writeFile(join(fixture.home, "policy.json"), JSON.stringify({ trust: "default", default: "deny",
      rules: ["journal_read", "journal_provenance", "journal_maintenance"].map((permission) => ({ permission, pattern: "project:demo", action: "allow" })) })))
    expect((yield* fixture.access.storageStats("demo", operator).pipe(Effect.exit))._tag).toBe("Failure")
    expect((yield* fixture.access.storageStats("global", operator).pipe(Effect.exit))._tag).toBe("Failure")
  }))

  it.live("CLI parses canonical note commands, reads via HTTP, and submits content as a user message", () =>
    Effect.gen(function* () {
      const fixture = yield* Fixture
      yield* append(fixture)
      const server = yield* HttpServer.HttpServer
      if (server.address._tag !== "TcpAddress") throw new Error("TCP test server required")
      const output: string[] = []
      yield* Effect.acquireRelease(
        Effect.sync(() =>
          spyOn(console, "log").mockImplementation((value) => {
            output.push(String(value))
          }),
        ),
        (mock) => Effect.sync(() => mock.mockRestore()),
      )
      const cli = (args: string[]) =>
        yargs([])
          .exitProcess(false)
          .command(PositronicJournalNoteCommand)
          .fail((message, error) => {
            throw error ?? new Error(message)
          })
          .parseAsync(args)
      const transport = ["--server", `http://127.0.0.1:${server.address.port}`, "--token", "ptok_valid"]
      yield* Effect.promise(() => cli(["note", "list", "global", ...transport]))
      expect(Schema.decodeUnknownSync(Note.Page)(JSON.parse(output[0])).total).toBe(1)
      yield* Effect.promise(() =>
        cli(["note", "append", "global", "--session", "ses_writer", "--body", "source text", ...transport]),
      )
      expect(JSON.parse(output[1])).toEqual({ submitted: true })
      expect(fixture.prompts).toEqual([
        expect.objectContaining({
          params: { id: "ses_writer" },
          query: { directory: fixture.home },
          payload: { parts: [{ type: "text", text: expect.stringContaining('"source text"') }] },
        }),
      ])
      expect((yield* fixture.access.noteList("global", {}, operator)).total).toBe(1)
      yield* Effect.promise(async () => {
        await expect(
          Promise.resolve().then(() => cli(["note", "list", "global", "--invoker", "agent", ...transport])),
        ).rejects.toThrow()
      })
    }),
  )
  it.live("legacy adapter enforces its response ceiling without silently truncating", () =>
    Effect.gen(function* () {
      const fixture = yield* Fixture
      yield* append(fixture)
      const page = yield* fixture.access.noteList("global", {}, operator)
      const access = {
        ...fixture.access,
        noteList: () =>
          Effect.succeed({
            ...page,
            items: Array.from({ length: 100 }, () => ({ ...page.items[0], description: "a".repeat(1024) })),
            nextCursor: "continued",
          }),
      }
      expect((yield* Effect.flip(legacyComposite(access, "global"))).code).toBe("legacy-response-limit")
    }),
  )
  it.live("requires remote authentication and accepts bearer/basic without changing actor", () =>
    Effect.gen(function* () {
      const fixture = yield* Fixture
      yield* append(fixture)
      const anonymous = yield* get(`${root}/notes`, "")
      const invalid = yield* get(`${root}/notes`, "Bearer bad")
      const bearer = yield* get(`${root}/notes`)
      const basic = yield* get(`${root}/notes`, ServerAuth.header({ password: "secret", username: "opencode" }))
      expect([anonymous.status, invalid.status, bearer.status, basic.status]).toEqual([401, 401, 200, 200])
      expect(JSON.stringify(yield* anonymous.json)).not.toContain("private marker")
    }),
  )
  it.live("operator writes are denied directly by authority before target resolution", () =>
    Effect.gen(function* () {
      const fixture = yield* Fixture
      const input: Note.Append = { requestId: "irrelevant", ifAbsent: true, input: { type: "Entry", body: "secret" } }
      expect((yield* Effect.flip(fixture.access.noteAppend("missing", input, operator))).code).toBe(
        "agent-content-only",
      )
      const remote = yield* post(`${root}/notes`, input)
      expect(remote.status).toBe(403)
      expect(yield* remote.json).toMatchObject({ code: "agent-content-only" })
    }),
  )
  it.live("closed schemas reject forged invoker/protection/verifier and sanitize rejected input", () =>
    Effect.gen(function* () {
      for (const extra of [
        { invoker: "agent" },
        { input: { type: "Entry", body: "PRIVATE_INVALID_VALUE", protected: false } },
        { input: { type: "Entry", body: "PRIVATE_INVALID_VALUE", verified: { by: "human:owner" } } },
      ]) {
        const response = yield* post(`${root}/notes`, {
          requestId: "handle",
          ifAbsent: true,
          input: { type: "Entry", body: "PRIVATE_INVALID_VALUE" },
          ...extra,
        })
        expect(response.status).toBe(400)
        expect(JSON.stringify(yield* response.json)).not.toContain("PRIVATE_INVALID_VALUE")
      }
      expect((yield* get(`${root}/notes?limit=101`)).status).toBe(400)
      expect((yield* get(`${root}/notes?unknown=PRIVATE_INVALID_VALUE`)).status).toBe(400)
      expect((yield* get(`${root}/notes/a%2Fb`)).status).toBe(400)
    }),
  )
  it.live("existing session, target registry and global/project separation are authoritative", () =>
    Effect.gen(function* () {
      const fixture = yield* Fixture
      expect(
        (yield* Effect.flip(fixture.access.noteList("global", {}, { invoker: "agent", sessionID: "forged" }))).code,
      ).toBe("session-unavailable")
      expect((yield* Effect.flip(fixture.access.noteList("demo", {}, agent))).reason).toBe("not-found")
      expect(
        (yield* Effect.flip(fixture.access.noteList("global", {}, { invoker: "agent", sessionID: "ses_project" })))
          .reason,
      ).toBe("not-found")
      expect((yield* Effect.flip(fixture.access.noteList("/tmp/arbitrary", {}, operator))).reason).toBe("invalid-input")
      expect((yield* get("/experimental/positronic/journal/missing/notes")).status).toBe(404)
      expect((yield* get("/experimental/positronic/journal/demo.v1/notes")).status).toBe(200)
      expect((yield* get("/experimental/positronic/journal/corrupt/notes")).status).toBe(500)
    }),
  )
  it.live("current policy blocks summaries, detail, index, cursor and operation after revocation", () =>
    Effect.gen(function* () {
      const fixture = yield* Fixture
      const saved = yield* append(fixture)
      const hidden = yield* fixture.access.noteList("global", {}, { invoker: "agent", sessionID: "ses_other" })
      expect(hidden.total).toBe(0)
      yield* Effect.promise(() =>
        writeFile(
          join(fixture.home, "policy.json"),
          JSON.stringify({
            trust: "full",
            rules: [{ permission: "journal_provenance", pattern: "*", action: "deny" }],
          }),
        ),
      )
      for (const path of [
        `${root}/notes`,
        `${root}/notes/${saved.noteId}`,
        `${root}/index`,
        `${root}/operations/${saved.operationId}`,
      ]) {
        const response = yield* get(path)
        expect(response.status).toBe(404)
        expect(JSON.stringify(yield* response.json)).not.toContain("private marker")
      }
    }),
  )
  it.live("HTTP archive uses exact CAS and an operator-owned handle; agent operation remains private", () =>
    Effect.gen(function* () {
      const fixture = yield* Fixture
      const saved = yield* append(fixture)
      expect((yield* get(`${root}/operations/${saved.operationId}`)).status).toBe(404)
      const request = yield* post(`${root}/requests`, {})
      const handle = Schema.decodeUnknownSync(Note.Handle)(yield* request.json)
      const stale = yield* post(`${root}/notes/${saved.noteId}/archive`, {
        requestId: handle.requestId,
        expectedRevision: "0".repeat(64),
        reason: "retire",
      })
      expect(stale.status).toBe(409)
      const archived = yield* post(`${root}/notes/${saved.noteId}/archive`, {
        requestId: handle.requestId,
        expectedRevision: saved.documentRevision,
        reason: "retire",
      })
      expect(archived.status).toBe(200)
      const result = Schema.decodeUnknownSync(Note.Mutation)(yield* archived.json)
      expect(result.committed).toBe(true)
      const retry = yield* post(`${root}/notes/${saved.noteId}/archive`, {
        requestId: handle.requestId,
        expectedRevision: saved.documentRevision,
        reason: "retire",
      })
      expect(retry.status).toBe(200)
      expect(Schema.decodeUnknownSync(Note.Mutation)(yield* retry.json)).toEqual(result)
      const lookup = yield* get(`${root}/operations?requestId=${encodeURIComponent(handle.requestId)}`)
      expect(Schema.decodeUnknownSync(Note.Mutation)(yield* lookup.json)).toEqual(result)
      expect(Schema.decodeUnknownSync(Note.Page)(yield* (yield* get(`${root}/notes`)).json).total).toBe(0)
    }),
  )
  it.live("authenticated CLI transport observes the same note and index as HTTP", () =>
    Effect.gen(function* () {
      const fixture = yield* Fixture
      const saved = yield* append(fixture, "CLI verified")
      const server = yield* HttpServer.HttpServer
      if (server.address._tag !== "TcpAddress") throw new Error("TCP test server required")
      const connection = { server: `http://127.0.0.1:${server.address.port}`, token: "ptok_valid" }
      const detail = yield* Effect.promise(() => journalHttp(connection, `${root}/notes/${saved.noteId}`))
      expect(Schema.decodeUnknownSync(Note.Detail)(detail).body).toBe("CLI verified")
      const index = yield* Effect.promise(() => journalHttp(connection, `${root}/index`))
      expect(Schema.decodeUnknownSync(Note.Index)(index).markdown).toContain(saved.noteId)
      const legacy = yield* get(root)
      const composite = Schema.decodeUnknownSync(LegacyJournal)(yield* legacy.json)
      expect(Object.keys(composite.header).sort()).toEqual([
        "createdAt",
        "displayName",
        "journalPointer",
        "lastEntryAt",
        "projectKey",
        "projectPath",
        "schemaVersion",
      ])
      expect(composite).toMatchObject({
        header: { schemaVersion: 1, projectKey: "global", displayName: "Global" },
        entries: [{ timestamp: expect.any(Number), author: "agent", body: "", preview: expect.any(String) }],
      })
    }),
  )
})
