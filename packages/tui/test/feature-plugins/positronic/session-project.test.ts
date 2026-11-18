import { expect, test } from "bun:test"
import { createPlacementClient } from "../../../src/index"
import { readSessionProject, selectSessionProject, transitionSessionProject } from "../../../src/placement"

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
  const result = await createPlacementClient(api).transition({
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
  const client = createPlacementClient(api)
  await expect(client.transition({ sessionID: "uncertain", expectedRevision: 2, selection: { kind: "global" } })).rejects.toThrow("placement-result-indeterminate")
  await expect(client.transition({ sessionID: "uncertain", expectedRevision: 2, selection: { kind: "project", keyOrName: "other" } })).rejects.toThrow("placement-result-indeterminate")
  const result = await client.transition({ sessionID: "uncertain", expectedRevision: 2, selection: { kind: "global" } })
  const posts = calls.filter((call) => call.method === "POST")
  expect(posts).toHaveLength(2)
  expect(JSON.parse(posts[0].body ?? "").requestID).toBe(JSON.parse(posts[1].body ?? "").requestID)
  expect(result.receipt.revision).toBe(3)
})


test("pending transitions are isolated by client and session and block concurrent conflicts", async () => {
  let release: ((response: Response) => void) | undefined
  const first = createPlacementClient({ request: async (path) => path.includes("another")
    ? Response.json({ receipt: { requestID: "another", revision: 3 }, state, journal: { status: "not-configured" } })
    : new Promise<Response>((resolve) => { release = resolve }) })
  const second = createPlacementClient({ request: async () => Response.json({ receipt: { requestID: "other", revision: 3 }, state, journal: { status: "not-configured" } }) })
  const input = { sessionID: "same", expectedRevision: 2, selection: { kind: "global" as const } }
  const pending = first.transition(input)
  await expect(first.transition({ ...input, selection: { kind: "project", keyOrName: "other" } })).rejects.toThrow("placement-result-indeterminate")
  expect((await second.transition(input)).receipt.requestID).toBe("other")
  expect((await first.transition({ ...input, sessionID: "another" })).receipt.requestID).toBe("another")
  release?.(Response.json({ receipt: { requestID: "first", revision: 3 }, state, journal: { status: "not-configured" } }))
  await pending
})

test("selection retries the original revision after an uncertain response", async () => {
  const bodies: string[] = []
  let reads = 0
  const client = createPlacementClient({ request: async (path, init) => {
    if (init?.method === "POST") {
      bodies.push(String(init.body))
      if (bodies.length === 1) throw new Error("lost")
      return Response.json({ receipt: { requestID: "r", revision: 3 }, state, journal: { status: "not-configured" } })
    }
    if (path.includes("/requests/")) return new Response(null, { status: 404 })
    reads++
    return Response.json({ ...state, revision: reads === 1 ? 2 : 3 })
  } })
  await expect(client.select("ses", "alpha")).rejects.toThrow("placement-result-indeterminate")
  await client.select("ses", "alpha")
  expect(reads).toBe(1)
  expect(bodies[0]).toBe(bodies[1])
  await client.select("ses", "alpha")
  expect(reads).toBe(2)
})

test("a confirmed receipt clears the unresolved operation for its session", async () => {
  let requestID = ""
  let reconciled = false
  const client = createPlacementClient({ request: async (_path, init) => {
    if (init?.method === "POST") {
      requestID = JSON.parse(String(init.body)).requestID
      if (!reconciled) throw new Error("lost")
      return Response.json({ receipt: { requestID, revision: 4 }, state, journal: { status: "not-configured" } })
    }
    if (!reconciled) return new Response(null, { status: 503 })
    return Response.json({ receipt: { requestID, revision: 3 }, state, journal: { status: "not-configured" } })
  } })
  await expect(client.transition({ sessionID: "ses", expectedRevision: 2, selection: { kind: "global" } })).rejects.toThrow("placement-result-indeterminate")
  reconciled = true
  expect((await client.receipt("ses", requestID)).receipt.revision).toBe(3)
  expect((await client.transition({ sessionID: "ses", expectedRevision: 3, selection: { kind: "project", keyOrName: "alpha" } })).receipt.revision).toBe(4)
})

test("close retries an uncertain transition without rereading or changing the original revision", async () => {
  const calls = { reads: 0, posts: 0 }
  const bodies: string[] = []
  const current = { ...state }
  let requestID = ""
  const client = createPlacementClient({ request: async (path, init) => {
    if (path.includes("/requests/")) return new Response(null, { status: 404 })
    if (init?.method === "POST") {
      calls.posts++
      bodies.push(String(init.body))
      requestID = JSON.parse(String(init.body)).requestID
      if (calls.posts === 1) throw new Error("response lost")
      return Response.json({ receipt: { requestID, revision: 3 }, state: current, journal: { status: "not-configured" } })
    }
    calls.reads++
    return Response.json({ ...current, revision: calls.reads === 1 ? 2 : 3 })
  } })
  await expect(client.close("ses")).rejects.toThrow("placement-result-indeterminate")
  expect((await client.close("ses")).receipt.revision).toBe(3)
  expect(calls.reads).toBe(1)
  expect(calls.posts).toBe(2)
  expect(bodies).toHaveLength(2)
  expect(JSON.parse(bodies[0] ?? "{}")).toMatchObject({ requestID, expectedRevision: 2, selection: { kind: "global" } })
  expect(bodies[1]).toBe(bodies[0])
})
