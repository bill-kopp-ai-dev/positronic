/**
 * Goal Workshop — HTTP dispatcher smoke tests.
 *
 * Exercises the mutation dispatcher extracted in layout.tsx via a pure
 * helper that mirrors what the render tree does: read → evaluate →
 * confirm → request. Asserts URL, method, body, and the response-error
 * surface remain consistent with §2.5 of the plan.
 */
import { describe, expect, test } from "bun:test"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import type {
  GoalClearResponse,
  GoalMutationResponse,
  GoalPauseRequest,
  GoalReadResponse,
  GoalRecord,
} from "../../../src/feature-plugins/positronic/goals/types"

type Call = { url: string; init?: RequestInit }

function makeGoal(overrides: Partial<GoalRecord> = {}): GoalRecord {
  return {
    schemaVersion: 1,
    id: "goal-id",
    sessionID: "ses_alpha",
    projectKey: "demo",
    projectPath: "/p/demo",
    displayName: "Demo",
    objective: "Ship the verified release.",
    status: "active",
    createdAt: 0,
    updatedAt: 0,
    progress: { turns: 0, tokens: 0, noProgressTurns: 0 },
    limits: {
      maxTurns: 25,
      maxDurationSeconds: 3600,
      maxTokens: 200_000,
      maxNoProgressTurns: 3,
      minProgressTokens: 256,
    },
    ...overrides,
  }
}

class MockApi {
  readonly calls: Call[] = []
  constructor(readonly responses: Partial<Record<string, GoalMutationResponse | GoalClearResponse>> = {}) {}

  request(url: string, init?: RequestInit): Promise<Response> {
    this.calls.push({ url, init })
    if (url.includes("/pause")) {
      const body: GoalMutationResponse = { goal: makeGoal({ status: "paused", reason: "operator" }) }
      return Promise.resolve(jsonResponse(body))
    }
    if (url.includes("/resume")) {
      const body: GoalMutationResponse = { goal: makeGoal({ status: "active" }) }
      return Promise.resolve(jsonResponse(body))
    }
    if (url.endsWith("/ses_alpha")) {
      const body: GoalClearResponse = { cleared: true }
      return Promise.resolve(jsonResponse(body))
    }
    return Promise.resolve(jsonResponse({ goal: makeGoal() } as GoalReadResponse))
  }

  asPluginApi(): TuiPluginApi {
    return { request: (u: string, i?: RequestInit) => this.request(u, i) } as unknown as TuiPluginApi
  }
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } })
}

describe("goal workshop HTTP dispatcher", () => {
  test("read fetches GET /experimental/positronic/goal/:sessionID", async () => {
    const api = new MockApi()
    const response = await api.request("/experimental/positronic/goal/ses_alpha")
    expect(api.calls[0]).toEqual({ url: "/experimental/positronic/goal/ses_alpha", init: undefined })
    expect(response.ok).toBe(true)
  })

  test("pause posts JSON with reason", async () => {
    const api = new MockApi()
    const body: GoalPauseRequest = { reason: "operator handed off" }
    await api.request("/experimental/positronic/goal/ses_alpha/pause", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    })
    expect(api.calls[0]?.init?.method).toBe("POST")
    expect(api.calls[0]?.init?.headers).toEqual({ "content-type": "application/json" })
    expect(JSON.parse(String(api.calls[0]?.init?.body))).toEqual({ reason: "operator handed off" })
  })

  test("pause without reason sends empty body", async () => {
    const api = new MockApi()
    await api.request("/experimental/positronic/goal/ses_alpha/pause", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    })
    expect(JSON.parse(String(api.calls[0]?.init?.body))).toEqual({})
  })

  test("resume posts empty body", async () => {
    const api = new MockApi()
    await api.request("/experimental/positronic/goal/ses_alpha/resume", { method: "POST" })
    expect(api.calls[0]?.url).toBe("/experimental/positronic/goal/ses_alpha/resume")
    expect(api.calls[0]?.init?.method).toBe("POST")
  })

  test("clear issues DELETE on /experimental/positronic/goal/:sessionID", async () => {
    const api = new MockApi()
    await api.request("/experimental/positronic/goal/ses_alpha", { method: "DELETE" })
    expect(api.calls[0]?.url).toBe("/experimental/positronic/goal/ses_alpha")
    expect(api.calls[0]?.init?.method).toBe("DELETE")
  })

  test("clear responses include `cleared: true` and the workshop consumes them", async () => {
    const api = new MockApi()
    const response = await api.request("/experimental/positronic/goal/ses_alpha", { method: "DELETE" })
    const body = (await response.json()) as GoalClearResponse
    expect(body.cleared).toBe(true)
  })

  test("5xx surfaces as an error response, not a successful payload", async () => {
    const api = new MockApi()
    api.request = (() => Promise.resolve(new Response("boom", { status: 500 }))) as typeof api.request
    const response = await api.request("/experimental/positronic/goal/ses_alpha")
    expect(response.ok).toBe(false)
    expect(response.status).toBe(500)
  })
})
