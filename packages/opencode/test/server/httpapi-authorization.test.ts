import { NodeHttpServer } from "@effect/platform-node"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect } from "bun:test"
import { Effect, Layer, Option, Schema } from "effect"
import { HttpClient, HttpClientRequest, HttpRouter } from "effect/unstable/http"
import { HttpApi, HttpApiBuilder, HttpApiEndpoint, HttpApiError, HttpApiGroup } from "effect/unstable/httpapi"
import { ServerAuth } from "../../src/server/auth"
import { Tokens } from "@positronic/global-agent"
import {
  Authorization,
  authorizationLayer,
  ServerAuthorization,
  serverAuthorizationLayer,
  requireMcpOperator,
  ensureMcpOperatorToken,
  requireAttachedMeasureOperator,
} from "../../src/server/routes/instance/httpapi/middleware/authorization"
import { testEffect } from "../lib/effect"

const Api = HttpApi.make("test-authorization").add(
  HttpApiGroup.make("test")
    .add(
      HttpApiEndpoint.get("probe", "/probe", {
        success: Schema.String,
      }),
      HttpApiEndpoint.get("missing", "/missing", {
        success: Schema.String,
        error: HttpApiError.NotFound,
      }),
    )
    .middleware(Authorization),
)

const ServerApi = HttpApi.make("test-server-authorization").add(
  HttpApiGroup.make("test.v2")
    .add(
      HttpApiEndpoint.get("probe", "/api/probe", {
        success: Schema.String,
      }),
    )
    .middleware(ServerAuthorization),
)

const AdminApi = HttpApi.make("test-mcp-admin").add(
  HttpApiGroup.make("admin")
    .add(HttpApiEndpoint.get("mutate", "/experimental/positronic/mcp/managed/command", {
      success: Schema.String,
      error: [HttpApiError.Unauthorized, HttpApiError.InternalServerError],
    }))
    .middleware(Authorization),
)
let adminMutations = 0
const adminHandlers = HttpApiBuilder.group(AdminApi, "admin", (handlers) =>
  handlers.handle("mutate", () => Effect.gen(function* () {
    yield* requireMcpOperator()
    adminMutations += 1
    return "ok"
  })),
)

const MeasureApi = HttpApi.make("test-measure-operator").add(
  HttpApiGroup.make("measure")
    .add(HttpApiEndpoint.post("measure", "/experimental/positronic/agent/projects/:projectKey/measure", {
      params: Schema.Struct({ projectKey: Schema.String }),
      success: Schema.String,
      error: [HttpApiError.Unauthorized, HttpApiError.Forbidden, HttpApiError.InternalServerError],
    }))
    .middleware(Authorization),
)
const measureHandlers = HttpApiBuilder.group(MeasureApi, "measure", (handlers) =>
  handlers.handle("measure", () => Effect.gen(function* () {
    const admission = yield* requireAttachedMeasureOperator()
    if (admission === "placement") return yield* new HttpApiError.Forbidden({})
    return admission
  })),
)
const measureApiLayer = HttpRouter.serve(
  HttpApiBuilder.layer(MeasureApi).pipe(Layer.provide(measureHandlers), Layer.provide(authorizationLayer)),
  { disableListenLog: true, disableLogger: true },
).pipe(Layer.provideMerge(NodeHttpServer.layerTest))
const adminApiLayer = HttpRouter.serve(
  HttpApiBuilder.layer(AdminApi).pipe(Layer.provide(adminHandlers), Layer.provide(authorizationLayer)),
  { disableListenLog: true, disableLogger: true },
).pipe(Layer.provideMerge(NodeHttpServer.layerTest))

const handlers = HttpApiBuilder.group(Api, "test", (handlers) =>
  handlers
    .handle("probe", () => Effect.succeed("ok"))
    .handle("missing", () => Effect.fail(new HttpApiError.NotFound({}))),
)

const serverHandlers = HttpApiBuilder.group(ServerApi, "test.v2", (handlers) =>
  handlers.handle("probe", () => Effect.succeed("ok")),
)

const apiLayer = HttpRouter.serve(
  HttpApiBuilder.layer(Api).pipe(Layer.provide(handlers), Layer.provide(authorizationLayer)),
  { disableListenLog: true, disableLogger: true },
).pipe(Layer.provideMerge(NodeHttpServer.layerTest))

const v2ApiLayer = HttpRouter.serve(
  HttpApiBuilder.layer(ServerApi).pipe(Layer.provide(serverHandlers), Layer.provide(serverAuthorizationLayer)),
  { disableListenLog: true, disableLogger: true },
).pipe(Layer.provideMerge(NodeHttpServer.layerTest))

const noAuthLayer = ServerAuth.Config.configLayer({ password: Option.none(), username: "opencode" })
const secretLayer = ServerAuth.Config.configLayer({ password: Option.some("secret"), username: "opencode" })
const kitSecretLayer = ServerAuth.Config.configLayer({ password: Option.some("secret"), username: "kit" })
const tokensLayer = Layer.mock(Tokens.Service, {
  active: () => Effect.succeed(false),
  authenticate: () => Effect.succeed("deny" as const),
})
const bearerTokensLayer = Layer.mock(Tokens.Service, {
  active: () => Effect.succeed(true),
  authenticate: (input) => Effect.succeed(input.token === "ptok_valid" ? ("allow" as const) : ("deny" as const)),
})
const itAdmin = testEffect(adminApiLayer.pipe(Layer.provide([noAuthLayer, bearerTokensLayer])))
const itMeasure = testEffect(measureApiLayer.pipe(Layer.provide([noAuthLayer, tokensLayer])))

const it = testEffect(apiLayer.pipe(Layer.provide([noAuthLayer, tokensLayer])))
const itSecret = testEffect(apiLayer.pipe(Layer.provide([secretLayer, tokensLayer])))
const itKitSecret = testEffect(apiLayer.pipe(Layer.provide([kitSecretLayer, tokensLayer])))
const itBearer = testEffect(apiLayer.pipe(Layer.provide([noAuthLayer, bearerTokensLayer])))
const itV2Secret = testEffect(v2ApiLayer.pipe(Layer.provide([secretLayer, tokensLayer])))
const itV2Bearer = testEffect(v2ApiLayer.pipe(Layer.provide([noAuthLayer, bearerTokensLayer])))

const basic = (username: string, password: string) => ServerAuth.header({ username, password }) ?? ""

const token = (username: string, password: string) => Buffer.from(`${username}:${password}`).toString("base64")

const getProbe = (headers?: Record<string, string>) =>
  HttpClientRequest.get("/probe").pipe(
    headers ? HttpClientRequest.setHeaders(headers) : (request) => request,
    HttpClient.execute,
  )

describe("HttpApi authorization middleware", () => {
  itMeasure.live("admits an attached project measurement with the HOME operator token", () =>
    Effect.gen(function* () {
      const previous = process.env.POSITRONIC_HOME
      process.env.POSITRONIC_HOME = yield* Effect.promise(() => mkdtemp(join(tmpdir(), "positronic-measure-auth-")))
      try {
        const credential = yield* Effect.promise(ensureMcpOperatorToken)
        const post = (headers?: Record<string, string>) => HttpClientRequest.post("/experimental/positronic/agent/projects/fixture-key/measure").pipe(
          headers ? HttpClientRequest.setHeaders(headers) : (value) => value,
          HttpClient.execute,
        )
        const missing = yield* post()
        const wrong = yield* post({ "x-positronic-operator": "0".repeat(64) })
        const operator = yield* post({ "x-positronic-operator": credential })
        expect(missing.status).toBe(403)
        expect(wrong.status).toBe(401)
        expect(operator.status).toBe(200)
        expect(yield* operator.json).toBe("operator")
      } finally {
        if (previous === undefined) delete process.env.POSITRONIC_HOME
        else process.env.POSITRONIC_HOME = previous
      }
    }),
  )
  itAdmin.live("requires operator credential even with a valid remote bearer", () =>
    Effect.gen(function* () {
      const previous = process.env.POSITRONIC_HOME
      process.env.POSITRONIC_HOME = yield* Effect.promise(() => mkdtemp(join(tmpdir(), "positronic-admin-auth-")))
      try {
        const credential = yield* Effect.promise(ensureMcpOperatorToken)
        adminMutations = 0
        const request = (headers?: Record<string, string>) => HttpClientRequest.get("/experimental/positronic/mcp/managed/command").pipe(
          headers ? HttpClientRequest.setHeaders(headers) : (value) => value,
          HttpClient.execute,
        )
        const anonymous = yield* request()
        const bearer = yield* request({ authorization: "Bearer ptok_valid" })
        const operator = yield* request({ "x-positronic-operator": credential })
        expect(anonymous.status).toBe(401)
        expect(bearer.status).toBe(401)
        expect(operator.status).toBe(200)
        expect(adminMutations).toBe(1)
      } finally {
        if (previous === undefined) delete process.env.POSITRONIC_HOME
        else process.env.POSITRONIC_HOME = previous
      }
    }),
  )
  it.live("allows requests when server password is not configured", () =>
    Effect.gen(function* () {
      const response = yield* getProbe()

      expect(response.status).toBe(200)
      expect(yield* response.json).toBe("ok")
    }),
  )

  itSecret.live("requires configured password for basic auth", () =>
    Effect.gen(function* () {
      const [missing, badPassword, good] = yield* Effect.all(
        [
          getProbe(),
          getProbe({ authorization: basic("opencode", "wrong") }),
          getProbe({ authorization: basic("opencode", "secret") }),
        ],
        { concurrency: "unbounded" },
      )

      expect(missing.status).toBe(401)
      expect(missing.headers["www-authenticate"] ?? "").toContain("Basic")
      expect(badPassword.status).toBe(401)
      expect(badPassword.headers["www-authenticate"] ?? "").toContain("Basic")
      expect(good.status).toBe(200)
    }),
  )

  itKitSecret.live("respects configured basic auth username", () =>
    Effect.gen(function* () {
      const [defaultUser, configuredUser] = yield* Effect.all(
        [getProbe({ authorization: basic("opencode", "secret") }), getProbe({ authorization: basic("kit", "secret") })],
        { concurrency: "unbounded" },
      )

      expect(defaultUser.status).toBe(401)
      expect(configuredUser.status).toBe(200)
    }),
  )

  itSecret.live("accepts auth token query credentials", () =>
    Effect.gen(function* () {
      const response = yield* HttpClient.get(`/probe?auth_token=${encodeURIComponent(token("opencode", "secret"))}`)

      expect(response.status).toBe(200)
    }),
  )

  itBearer.live("accepts bearer tokens and rejects invalid bearer tokens", () =>
    Effect.gen(function* () {
      const [allowed, denied] = yield* Effect.all(
        [getProbe({ authorization: "Bearer ptok_valid" }), getProbe({ authorization: "Bearer ptok_invalid" })],
        { concurrency: "unbounded" },
      )

      expect(allowed.status).toBe(200)
      expect(denied.status).toBe(401)
      expect(denied.headers["www-authenticate"] ?? "").toContain("Bearer")
    }),
  )

  itSecret.live("prefers auth token query credentials over basic auth", () =>
    Effect.gen(function* () {
      const response = yield* HttpClientRequest.get(
        `/probe?auth_token=${encodeURIComponent(token("opencode", "secret"))}`,
      ).pipe(HttpClientRequest.setHeader("authorization", basic("opencode", "wrong")), HttpClient.execute)

      expect(response.status).toBe(200)
    }),
  )

  itSecret.live("preserves handler errors when basic auth succeeds", () =>
    Effect.gen(function* () {
      const response = yield* HttpClientRequest.get("/missing").pipe(
        HttpClientRequest.setHeader("authorization", basic("opencode", "secret")),
        HttpClient.execute,
      )

      expect(response.status).toBe(404)
    }),
  )

  itSecret.live("preserves handler errors when auth token query succeeds", () =>
    Effect.gen(function* () {
      const response = yield* HttpClient.get(`/missing?auth_token=${encodeURIComponent(token("opencode", "secret"))}`)

      expect(response.status).toBe(404)
    }),
  )

  itSecret.live("rejects malformed auth token query credentials", () =>
    Effect.gen(function* () {
      const response = yield* HttpClient.get("/probe?auth_token=not-base64")

      expect(response.status).toBe(401)
    }),
  )

  itV2Secret.live("returns bodyful v2 unauthorized errors", () =>
    Effect.gen(function* () {
      const response = yield* HttpClient.get("/api/probe")
      const body = yield* response.json

      expect(response.status).toBe(401)
      expect(response.headers["www-authenticate"] ?? "").toContain("Basic")
      expect(body).toEqual({ _tag: "UnauthorizedError", message: "Authentication required" })
    }),
  )

  itV2Bearer.live("enforces bearer tokens on V2 routes", () =>
    Effect.gen(function* () {
      const [missing, allowed, denied] = yield* Effect.all(
        [
          HttpClient.get("/api/probe"),
          HttpClient.get("/api/probe", { headers: { authorization: "Bearer ptok_valid" } }),
          HttpClient.get("/api/probe", { headers: { authorization: "Bearer ptok_invalid" } }),
        ],
        { concurrency: "unbounded" },
      )

      expect(missing.status).toBe(401)
      expect(allowed.status).toBe(200)
      expect(denied.status).toBe(401)
    }),
  )
})
