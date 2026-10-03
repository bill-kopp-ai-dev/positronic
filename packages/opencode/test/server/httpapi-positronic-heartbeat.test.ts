import { afterEach, expect, test } from "bun:test"
import { Context } from "effect"
import { HttpApiApp } from "../../src/server/routes/instance/httpapi/server"
import { disposeAllInstances, tmpdir } from "../fixture/fixture"
import { resetDatabase } from "../fixture/db"

const context = Context.empty() as Context.Context<unknown>

function request(route: string, directory: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers)
  headers.set("x-opencode-directory", directory)
  return HttpApiApp.webHandler().handler(new Request(`http://localhost${route}`, { ...init, headers }), context)
}

afterEach(async () => {
  await disposeAllInstances()
  await resetDatabase()
})

test("heartbeat HTTP lifecycle is scoped to an existing session", async () => {
  await using project = await tmpdir({ git: true })
  const created = await request("/session", project.path, { method: "POST" })
  expect(created.status).toBe(200)
  const session = (await created.json()) as { id: string }
  const path = `/experimental/positronic/heartbeat/session/${session.id}`

  const missing = await request(path, project.path)
  expect(missing.status).toBe(200)
  expect((await missing.json()) as unknown).toEqual({ heartbeat: null })

  const invalid = await request(path, project.path, {
    method: "PUT", headers: { "content-type": "application/json" },
    body: JSON.stringify({ everyMs: 59_000, prompt: "Check CI" }),
  })
  expect(invalid.status).toBe(400)

  const set = await request(path, project.path, {
    method: "PUT", headers: { "content-type": "application/json" },
    body: JSON.stringify({ everyMs: 60_000, prompt: "Check CI" }),
  })
  expect(set.status).toBe(200)
  const body = (await set.json()) as { heartbeat: { sessionID: string; enabled: boolean } }
  expect(body.heartbeat.sessionID).toBe(session.id)
  expect(body.heartbeat.enabled).toBeTrue()

  const pause = await request(`${path}/pause`, project.path, { method: "POST" })
  expect(pause.status).toBe(200)
  expect(((await pause.json()) as { heartbeat: { enabled: boolean } }).heartbeat.enabled).toBeFalse()
  const resume = await request(`${path}/resume`, project.path, { method: "POST" })
  expect(resume.status).toBe(200)
  expect(((await resume.json()) as { heartbeat: { enabled: boolean } }).heartbeat.enabled).toBeTrue()
  const history = await request(`${path}/history?limit=10`, project.path)
  expect(history.status).toBe(200)
  expect((await history.json()) as unknown).toEqual({ runs: [] })
  const clear = await request(path, project.path, { method: "DELETE" })
  expect(clear.status).toBe(200)
  expect((await clear.json()) as unknown).toEqual({ cleared: true })
})
