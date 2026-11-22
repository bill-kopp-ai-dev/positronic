import { describe, expect } from "bun:test"
import { NodeHttpServer } from "@effect/platform-node"
import { Effect, Layer, Option } from "effect"
import { HttpClient, HttpRouter } from "effect/unstable/http"
import { HttpApi, HttpApiBuilder, HttpApiGroup } from "effect/unstable/httpapi"
import { Tokens } from "@positronic/global-agent"
import { ServerAuth } from "../../src/server/auth"
import { Authorization, authorizationLayer } from "../../src/server/routes/instance/httpapi/middleware/authorization"
import { agentStatsEndpoint } from "../../src/server/routes/instance/httpapi/groups/positronic"
import { AgentStats } from "../../src/positronic/agent-stats/collector"
import { testEffect } from "../lib/effect"

const endpoint = "/experimental/positronic/agent/stats"

// The real endpoint definition and the real collector, served behind the real
// authorization middleware, so the actor matrix exercises the shipped contract.
const Api = HttpApi.make("agent-stats-test").add(
  HttpApiGroup.make("positronic").add(agentStatsEndpoint).middleware(Authorization),
)

function server(secured = false) {
  const handlers = HttpApiBuilder.group(Api, "positronic", (h) =>
    Effect.gen(function* () {
      const stats = yield* AgentStats.Service
      return h.handle("agentStats", () => stats.snapshot())
    }),
  )
  return HttpRouter.serve(HttpApiBuilder.layer(Api).pipe(Layer.provide(handlers), Layer.provide(authorizationLayer)), {
    disableListenLog: true,
    disableLogger: true,
  }).pipe(
    Layer.provideMerge(NodeHttpServer.layerTest),
    Layer.provideMerge(AgentStats.layer),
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

const open = testEffect(server(false))
const secured = testEffect(server(true))

type SnapshotBody = {
  schemaVersion: number
  observedAt: string
  generation: string
  scope: string
  source: string
  boundary: string
  metrics: Record<string, number | undefined>
  events: Record<string, number | undefined>
  pressure: Record<string, number | undefined>
  reason?: string
}

describe("agent stats HttpApi", () => {
  open.live("reports one attributed snapshot without leaking paths or process details", () =>
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient
      const response = yield* client.get(endpoint)
      expect(response.status).toBe(200)
      const body = (yield* response.json) as SnapshotBody
      expect(body.schemaVersion).toBe(1)
      expect(Number.isNaN(Date.parse(body.observedAt))).toBe(false)
      expect(body.generation).not.toBe("")
      expect(["agent-service", "agent-container", "server-process"]).toContain(body.scope)
      expect(["cgroup-v2", "process-rss"]).toContain(body.source)
      expect(body.boundary).not.toBe("")
      expect(typeof body.metrics.current).toBe("number")
      expect(body.metrics.current!).toBeGreaterThan(0)
      const text = JSON.stringify(body)
      expect(text).not.toContain("/sys/fs/cgroup")
      expect(text).not.toContain("/proc/")
      expect(text).not.toContain("cgroup.procs")
    }),
  )

  open.live("keeps the generation stable while the measured group does not change", () =>
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient
      const first = (yield* (yield* client.get(endpoint)).json) as SnapshotBody
      const second = (yield* (yield* client.get(endpoint)).json) as SnapshotBody
      expect(second.generation).toBe(first.generation)
    }),
  )

  open.live("never reports an unavailable metric as zero", () =>
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient
      const body = (yield* (yield* client.get(endpoint)).json) as SnapshotBody
      if (body.source === "process-rss") {
        // The process fallback cannot decompose the footprint, so the
        // composition counters stay absent instead of reporting zeros.
        expect(body.metrics.peak).toBeUndefined()
        expect(body.metrics.anon).toBeUndefined()
        expect(body.metrics.file).toBeUndefined()
        expect(body.metrics.kernel).toBeUndefined()
      }
      for (const group of [body.metrics, body.events, body.pressure]) {
        for (const value of Object.values(group)) {
          expect(typeof value).toBe("number")
          expect(value!).toBeGreaterThanOrEqual(0)
        }
      }
    }),
  )

  secured.live("requires authentication and never accepts an invalid credential", () =>
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient
      expect((yield* client.get(endpoint)).status).toBe(401)
      expect((yield* client.get(endpoint, { headers: { authorization: "Bearer invalid" } })).status).toBe(401)
      const allowed = yield* client.get(endpoint, { headers: { authorization: "Bearer valid-remote" } })
      expect(allowed.status).toBe(200)
      expect(((yield* allowed.json) as SnapshotBody).schemaVersion).toBe(1)
    }),
  )
})
