import { expect, test } from "bun:test"
import { readSessionProject, selectSessionProject, transitionSessionProject } from "../../../src/feature-plugins/positronic/session-project"

const state = {
  selection: "project" as const,
  projectKey: "alpha",
  revision: 2,
  projectID: "proj_alpha",
  directory: "/projects/alpha",
  availability: "available" as const,
}

test("selection without placement authority does not mutate project state", async () => {
  const calls: { path: string; method: string }[] = []
  const api = {
    async request(path: string, init?: RequestInit) {
      calls.push({ path, method: init?.method ?? "GET" })
      return new Response(null, { status: 403 })
    },
  }
  await expect(selectSessionProject(api, "ses", "alpha")).rejects.toThrow("operator-required")
  expect(calls).toEqual([{ path: "/experimental/positronic/sessions/ses/project", method: "GET" }])
})

test("session placement reads and sends an authenticated revisioned transition", async () => {
  const calls: { path: string; init?: RequestInit }[] = []
  const api = {
    async request(path: string, init?: RequestInit) {
      calls.push({ path, init })
      if (!init?.method) return Response.json(state)
      return Response.json({ receipt: { requestID: "r", revision: 3 }, state: { ...state, revision: 3 }, journal: { status: "not-configured" } })
    },
  }
  expect(await readSessionProject(api, "ses alpha")).toEqual(state)
  const result = await transitionSessionProject(api, {
    sessionID: "ses alpha",
    expectedRevision: state.revision,
    selection: { kind: "project", keyOrName: "alpha" },
  })
  expect(result.state.revision).toBe(3)
  expect(calls[0]?.path).toBe("/experimental/positronic/sessions/ses%20alpha/project")
  expect(calls[1]?.init?.method).toBe("POST")
  expect(JSON.parse(String(calls[1]?.init?.body))).toMatchObject({ expectedRevision: 2, selection: { kind: "project", keyOrName: "alpha" } })
})

test("session placement reconciles a lost server response through its receipt", async () => {
  const calls: string[] = []
  const api = {
    async request(path: string, init?: RequestInit) {
      calls.push(path)
      if (init?.method === "POST") return new Response("unavailable", { status: 503 })
      return Response.json({ receipt: { requestID: "r", revision: 3 }, state: { ...state, revision: 3 }, journal: { status: "recorded", noteID: "note" } })
    },
  }
  const result = await transitionSessionProject(api, {
    sessionID: "ses",
    expectedRevision: 2,
    selection: { kind: "global" },
  })
  expect(result.receipt.revision).toBe(3)
  expect(calls).toHaveLength(2)
  expect(calls[1]).toStartWith("/experimental/positronic/sessions/ses/project/requests/")
})

test("transport uncertainty keeps the request identity for a later reconciliation", async () => {
  const calls: { path: string; method?: string; body?: string }[] = []
  let attempt = 0
  const api = {
    async request(path: string, init?: RequestInit) {
      calls.push({ path, method: init?.method, body: String(init?.body ?? "") })
      if (init?.method === "POST" && attempt++ === 0) throw new Error("connection lost")
      if (init?.method === "POST") return Response.json({ receipt: { requestID: "same", revision: 3 }, state: { ...state, revision: 3 }, journal: { status: "not-configured" } })
      return new Response(null, { status: 404 })
    },
  }
  await expect(transitionSessionProject(api, { sessionID: "uncertain", expectedRevision: 2, selection: { kind: "global" } })).rejects.toThrow("placement-result-indeterminate")
  await expect(transitionSessionProject(api, { sessionID: "uncertain", expectedRevision: 2, selection: { kind: "project", keyOrName: "other" } })).rejects.toThrow("placement-result-indeterminate")
  const result = await transitionSessionProject(api, { sessionID: "uncertain", expectedRevision: 2, selection: { kind: "global" } })
  const posts = calls.filter((call) => call.method === "POST")
  expect(posts).toHaveLength(2)
  expect(JSON.parse(posts[0].body ?? "").requestID).toBe(JSON.parse(posts[1].body ?? "").requestID)
  expect(result.receipt.revision).toBe(3)
})
