import { NodeHttpServer } from "@effect/platform-node"
import { describe, expect, spyOn } from "bun:test"
import yargs from "yargs/yargs"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Context, Effect, Layer, Option, Schema } from "effect"
import { HttpApi, HttpApiBuilder, HttpApiEndpoint, HttpApiGroup } from "effect/unstable/httpapi"
import { HttpClient, HttpClientRequest, HttpRouter, HttpServer } from "effect/unstable/http"
import { BundleStore, Note } from "@positronic/journal"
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

function makeFixture(home: string) {
  const paths = Paths.resolvePositronicPaths({ HOME: home, POSITRONIC_HOME: home })
  const store = new BundleStore.BundleJournalStore({ home, enabled: () => true })
  const policy = Policy.make(paths)
  const sessions = new Map<string, string | undefined>([
    ["ses_writer", undefined],
    ["ses_other", undefined],
    ["ses_project", "demo"],
  ])
  const access = JournalAccess.make({
    journal: store,
    project: (key) =>
      key === "demo" || key === "demo.v1"
        ? Effect.succeed({ key: "demo", projectKey: "demo", projectRoot: join(home, "project"), displayName: "Demo" })
        : Effect.fail(Note.fail(key === "corrupt" ? "io" : "not-found")),
    sessionProject: (id) =>
      sessions.has(id) ? Effect.succeed(sessions.get(id)) : Effect.fail(Note.fail("forbidden", "session-unavailable")),
    authorize: policy.authorize,
  })
  ;(access as unknown as { reconcile: unknown }).reconcile = () =>
    Effect.fail(Note.fail("disabled", "reconcile-not-available-in-fixture"))
  const prompts: unknown[] = []
  return { home, store, access, sessions, prompts }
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
          mutations: 7,
          lookups: 1,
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
