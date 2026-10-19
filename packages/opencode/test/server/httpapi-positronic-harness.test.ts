import { describe, expect } from "bun:test"
import { CrossSpawnSpawner } from "@positronic/opencode-core/cross-spawn-spawner"
import { LayerNode } from "@positronic/runtime/layer-node"
import { NodeHttpServer } from "@effect/platform-node"
import { Effect, Layer, Option, Schema, Stream } from "effect"
import { HttpClient, HttpClientRequest, HttpRouter } from "effect/unstable/http"
import { HttpApi, HttpApiBuilder, HttpApiEndpoint, HttpApiGroup } from "effect/unstable/httpapi"
import { GlobalAgent, Harness, Tokens } from "@positronic/global-agent"
import { Paths } from "@positronic/projects"
import { mkdir, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { ServerAuth } from "../../src/server/auth"
import { Authorization, authorizationLayer } from "../../src/server/routes/instance/httpapi/middleware/authorization"
import {
  harnessEndpoints,
  HarnessErrors,
  IdentityUpdateRequest,
} from "../../src/server/routes/instance/httpapi/groups/harness"
import { makeHarnessHandlers, asHarnessError } from "../../src/server/routes/instance/httpapi/handlers/harness"
import { testEffect } from "../lib/effect"
import { tmpdirScoped } from "../fixture/fixture"

const Api = HttpApi.make("harness-test").add(
  HttpApiGroup.make("harness")
    .add(
      ...harnessEndpoints,
      HttpApiEndpoint.get("failure", "/failure/:reason", {
        params: Schema.Struct({ reason: Harness.Error.fields.reason }),
        success: Schema.Void,
        error: HarnessErrors,
      }),
      HttpApiEndpoint.put("legacy", "/experimental/positronic/agent/identity", {
        payload: IdentityUpdateRequest,
        success: Schema.Struct({ soul: Schema.optional(Schema.String), user: Schema.optional(Schema.String) }),
        error: HarnessErrors,
      }),
    )
    .middleware(Authorization),
)
const agentLayer = Layer.effect(
  GlobalAgent.Service,
  Effect.gen(function* () {
    const tmp = yield* tmpdirScoped()
    return GlobalAgent.make(Paths.resolvePositronicPaths({ HOME: tmp, POSITRONIC_HOME: join(tmp, "state") }))
  }),
).pipe(Layer.provide(LayerNode.compile(CrossSpawnSpawner.node)))
function server(local: boolean, secured = false) {
  const handlers = HttpApiBuilder.group(Api, "harness", (h) =>
    Effect.gen(function* () {
      const agent = yield* GlobalAgent.Service
      const api = makeHarnessHandlers(agent)
      // Emulate the trusted in-process boundary, never an HTTP header.
      return h
        .handle("failure", (ctx) =>
          Effect.fail(
            asHarnessError(new Harness.Error({ reason: ctx.params.reason, message: "Sanitized storage error" })),
          ),
        )
        .handle("harnessDocument", (ctx) => api.read(ctx).pipe(Effect.provideService(ServerAuth.LocalOperator, local)))
        .handleRaw("writeHarnessDocument", (ctx) =>
          api.write(ctx).pipe(Effect.provideService(ServerAuth.LocalOperator, local)),
        )
        .handleRaw("legacy", (ctx) => api.legacy(ctx).pipe(Effect.provideService(ServerAuth.LocalOperator, local)))
    }),
  )
  return HttpRouter.serve(HttpApiBuilder.layer(Api).pipe(Layer.provide(handlers), Layer.provide(authorizationLayer)), {
    disableListenLog: true,
    disableLogger: true,
  }).pipe(
    Layer.provideMerge(NodeHttpServer.layerTest),
    Layer.provideMerge(agentLayer),
    Layer.provide(
      Layer.mock(Tokens.Service)({
        active: () => Effect.succeed(false),
        authenticate: ({ token }) => Effect.succeed(token === "valid-remote" ? ("allow" as const) : ("deny" as const)),
      }),
    ),
    Layer.provide(
      Layer.succeed(ServerAuth.Config, {
        username: "opencode",
        password: secured ? Option.some("fixture-password") : Option.none(),
      }),
    ),
  )
}
const local = testEffect(server(true))
const remote = testEffect(server(false))
const secured = testEffect(server(false, true))
const endpoint = (id = "agents") => `/experimental/positronic/agent/harness/${id}`
const json = (url: string, body: unknown) => HttpClientRequest.put(url).pipe(HttpClientRequest.bodyJsonUnsafe(body))

describe("harness HttpApi", () => {
  local.live("reads absence and writes all three fixed server paths with CAS", () =>
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient
      for (const id of ["agents", "soul", "user"]) {
        const absent = yield* client.get(endpoint(id))
        expect(absent.status).toBe(200)
        expect(yield* absent.json).toMatchObject({ id, exists: false, editable: true, revision: null })
        const created = yield* client.execute(json(endpoint(id), { content: `${id}\r\n`, expectedRevision: null }))
        expect(created.status).toBe(200)
        expect(yield* created.json).toMatchObject({ id, exists: true, content: `${id}\r\n`, editable: true })
        const stale = yield* client.execute(json(endpoint(id), { content: "stale", expectedRevision: null }))
        expect(stale.status).toBe(409)
        expect(yield* stale.json).toMatchObject({ reason: "revision" })
      }
    }),
  )
  local.live("validates ids, revisions, content and encoding without leaking private input", () =>
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient
      for (const input of [
        { content: "PRIVATE_SENTINEL" },
        { content: "PRIVATE_SENTINEL", expectedRevision: "bad" },
        { content: "x".repeat(8001), expectedRevision: null },
        { content: "\ud800", expectedRevision: null },
      ]) {
        const response = yield* client.execute(json(endpoint(), input))
        expect(response.status).toBe(400)
        expect(yield* response.text).not.toContain("PRIVATE_SENTINEL")
      }
      expect((yield* client.get(endpoint("tokens"))).status).toBe(400)
      const invalid = yield* client.execute(
        HttpClientRequest.put(endpoint()).pipe(HttpClientRequest.bodyText("{PRIVATE_SENTINEL", "application/json")),
      )
      expect(invalid.status).toBe(400)
      expect(yield* invalid.text).not.toContain("PRIVATE_SENTINEL")
    }),
  )
  local.live("enforces the bounded raw body with JSON overhead and escaped text", () =>
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient
      const response = yield* client.execute(
        HttpClientRequest.put(endpoint()).pipe(
          HttpClientRequest.bodyText("x".repeat(6 * Harness.MAX_BYTES + 1025), "application/json"),
        ),
      )
      expect(response.status).toBe(413)
      expect(yield* response.json).toMatchObject({ reason: "too-large" })
      const chunked = yield* client.execute(
        HttpClientRequest.put(endpoint()).pipe(
          HttpClientRequest.bodyStream(
            Stream.make(Buffer.alloc(3 * Harness.MAX_BYTES + 1024), Buffer.alloc(3 * Harness.MAX_BYTES + 1024)),
            { contentType: "application/json" },
          ),
        ),
      )
      expect(chunked.status).toBe(413)
      const escaped = yield* client.execute(
        json(endpoint(), { content: "\u0000".repeat(8000), expectedRevision: null }),
      )
      expect(escaped.status).toBe(200)
    }),
  )
  local.live("legacy writer uses the same store and validation", () =>
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient
      expect(
        (yield* client.execute(json(endpoint("soul"), { content: "original", expectedRevision: null }))).status,
      ).toBe(200)
      const legacy = yield* client.execute(json("/experimental/positronic/agent/identity", { soul: "legacy" }))
      expect(legacy.status).toBe(200)
      expect(yield* legacy.json).toEqual({ soul: "legacy" })
      expect(
        (yield* client.execute(json("/experimental/positronic/agent/identity", { soul: "x".repeat(6001) }))).status,
      ).toBe(400)
    }),
  )
  local.live("maps invalid file encoding and excessive file bytes", () =>
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient
      const agent = yield* GlobalAgent.Service
      const doc = yield* agent.readHarnessDocument("agents")
      yield* Effect.promise(() => mkdir(dirname(doc.path), { recursive: true }))
      yield* Effect.promise(() => writeFile(doc.path, Buffer.from([255])))
      const invalid = yield* client.get(endpoint())
      expect(invalid.status).toBe(400)
      expect(yield* invalid.json).toMatchObject({ reason: "encoding" })
      yield* Effect.promise(() => writeFile(doc.path, "x".repeat(Harness.MAX_BYTES + 1)))
      expect((yield* client.get(endpoint())).status).toBe(413)
    }),
  )
  local.live("encodes all stable domain reason/status combinations", () =>
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient
      for (const [reason, status] of [
        ["invalid-input", 400],
        ["encoding", 400],
        ["write-limit", 400],
        ["revision", 409],
        ["path", 409],
        ["too-large", 413],
        ["busy", 503],
        ["io", 500],
      ] as const) {
        const response = yield* client.get(`/failure/${reason}`)
        expect(response.status).toBe(status)
        expect(yield* response.json).toMatchObject({ reason, message: "Sanitized storage error" })
      }
    }),
  )
  remote.live("HTTP including localhost is read only; headers/URL never grant local authority", () =>
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient
      const response = yield* client.get(endpoint())
      expect(yield* response.json).toMatchObject({ editable: false, exists: false })
      for (const url of [
        endpoint(),
        `${endpoint()}?invoker=operator&localOperator=true`,
        "/experimental/positronic/agent/identity",
      ]) {
        const result = yield* client.execute(
          json(url, { content: "forbidden", soul: "forbidden", expectedRevision: null }).pipe(
            HttpClientRequest.setHeaders({
              "x-positronic-operator": "MCP-credential",
              "x-local-operator": "true",
              authorization: "Bearer valid-remote",
            }),
          ),
        )
        expect(result.status).toBe(403)
        expect(yield* result.json).toMatchObject({ reason: "operator-required" })
      }
      const agent = yield* GlobalAgent.Service
      expect((yield* agent.readHarnessDocument("agents")).exists).toBe(false)
      expect((yield* agent.readHarnessDocument("soul")).exists).toBe(false)
    }),
  )
  secured.live("authentication remains required; Basic, bearer and URL credentials never elevate writes", () =>
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient
      expect((yield* client.get(endpoint())).status).toBe(401)
      const basic = `Basic ${Buffer.from("opencode:fixture-password").toString("base64")}`
      for (const headers of [{ authorization: basic }, { authorization: "Bearer valid-remote" }]) {
        const read = yield* client.get(endpoint(), { headers })
        expect(read.status).toBe(200)
        expect(yield* read.json).toMatchObject({ editable: false })
        for (const url of [endpoint(), "/experimental/positronic/agent/identity"]) {
          const write = yield* client.execute(
            json(url, { content: "denied", soul: "denied", expectedRevision: null }).pipe(
              HttpClientRequest.setHeaders(headers),
            ),
          )
          expect(write.status).toBe(403)
        }
      }
      const query = encodeURIComponent(Buffer.from("opencode:fixture-password").toString("base64"))
      expect(
        (yield* client.execute(
          json(`${endpoint()}?auth_token=${query}`, { content: "denied", expectedRevision: null }),
        )).status,
      ).toBe(403)
      expect((yield* client.get(endpoint(), { headers: { authorization: "Bearer invalid" } })).status).toBe(401)
    }),
  )
})
