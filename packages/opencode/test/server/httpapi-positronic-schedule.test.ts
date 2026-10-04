import { afterAll, afterEach, expect, test } from "bun:test"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Context, Effect } from "effect"
import { TestLLMServer } from "../lib/llm-server"
import { testProviderConfig } from "../lib/test-provider"

const previousHome = process.env.POSITRONIC_HOME
const home = await mkdtemp(join(tmpdir(), "positronic-schedule-http-"))
process.env.POSITRONIC_HOME = home
const { disposeAllInstances, tmpdir: projectDir } = await import("../fixture/fixture")
const { resetDatabase } = await import("../fixture/db")
const { HttpApiApp } = await import("../../src/server/routes/instance/httpapi/server")
const context = Context.empty() as Context.Context<unknown>

function request(route: string, directory: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers)
  headers.set("x-opencode-directory", directory)
  return HttpApiApp.webHandler().handler(new Request(`http://localhost${route}`, { ...init, headers }), context)
}

function json(method: string, payload: object): RequestInit {
  return { method, headers: { "content-type": "application/json" }, body: JSON.stringify(payload) }
}

afterEach(async () => {
  await disposeAllInstances()
  await resetDatabase()
})

afterAll(async () => {
  if (previousHome === undefined) delete process.env.POSITRONIC_HOME
  else process.env.POSITRONIC_HOME = previousHome
  await rm(home, { recursive: true, force: true })
})

test("schedule HTTP lifecycle preserves identity and detects a changed definition", async () => {
  await using project = await projectDir({ git: true })
  const base = "/experimental/positronic/schedule"
  const input = {
    name: "http-lifecycle",
    kind: "interval",
    intervalMs: 60_000,
    trigger: "notify_only",
    prompt: "Before.",
  }
  const created = await request(base, project.path, json("POST", input))
  expect(created.status).toBe(200)
  const first = (await created.json()) as {
    schedule: { id: string; name: string; prompt: string; enabled: boolean; updatedAt: number }
    nextRunAt?: number
  }
  expect(first.nextRunAt).toBeNumber()
  expect((await request(base, project.path, json("POST", input))).status).toBe(409)
  expect((await request(`${base}/http-lifecycle`, project.path)).status).toBe(200)

  const edited = await request(
    `${base}/http-lifecycle`,
    project.path,
    json("PUT", { prompt: "After.", expected: first.schedule }),
  )
  expect(edited.status).toBe(200)
  const second = (await edited.json()) as typeof first
  expect(second.schedule.id).toBe(first.schedule.id)
  expect(second.schedule.prompt).toBe("After.")
  expect(second.nextRunAt).toBe(first.nextRunAt)
  expect(
    (await request(`${base}/http-lifecycle`, project.path, json("PUT", { prompt: "Old.", expected: first.schedule })))
      .status,
  ).toBe(409)
  expect(
    (await request(`${base}/http-lifecycle`, project.path, json("PUT", { prompt: "", expected: second.schedule })))
      .status,
  ).toBe(400)

  const file = join(home, "schedules", "http-lifecycle.md")
  const markdown = await readFile(file, "utf8")
  await writeFile(file, markdown.replace("After.", "Manual edit."))
  expect(
    (
      await request(
        `${base}/http-lifecycle`,
        project.path,
        json("PUT", { prompt: "Conflict.", expected: second.schedule }),
      )
    ).status,
  ).toBe(409)

  const pause = await request(`${base}/http-lifecycle/pause`, project.path, { method: "POST" })
  expect(pause.status).toBe(200)
  expect(((await pause.json()) as typeof first).schedule.enabled).toBeFalse()
  const resume = await request(`${base}/http-lifecycle/resume`, project.path, { method: "POST" })
  expect(resume.status).toBe(200)
  expect(((await resume.json()) as typeof first).schedule.enabled).toBeTrue()
  const history = await request(`${base}/http-lifecycle/runs?limit=1`, project.path)
  expect(history.status).toBe(200)
  expect(await history.json()).toEqual({ runs: [] })
  expect((await request(`${base}/http-lifecycle/runs?limit=0`, project.path)).status).toBe(400)
  expect((await request(`${base}/http-lifecycle`, project.path, { method: "DELETE" })).status).toBe(200)
  expect(await (await request(`${base}/http-lifecycle`, project.path, { method: "DELETE" })).json()).toEqual({
    name: "http-lifecycle",
    deleted: false,
  })
  expect((await request(`${base}/http-lifecycle/runs`, project.path)).status).toBe(404)
})

test("schedule create validates timing and destination", async () => {
  await using project = await projectDir({ git: true })
  const base = "/experimental/positronic/schedule"
  expect(
    (await request(base, project.path, json("POST", { name: "no-kind", trigger: "notify_only", prompt: "No." })))
      .status,
  ).toBe(400)
  expect(
    (
      await request(
        base,
        project.path,
        json("POST", {
          name: "bad-cron",
          kind: "cron",
          cron: "bad",
          trigger: "notify_only",
          prompt: "No.",
        }),
      )
    ).status,
  ).toBe(400)
  expect(
    (
      await request(
        base,
        project.path,
        json("POST", {
          name: "bad-session",
          kind: "interval",
          intervalMs: 60_000,
          trigger: "wake_session",
          sessionID: "ses_missing",
          prompt: "No.",
        }),
      )
    ).status,
  ).toBe(400)
  expect((await request(`${base}/absent`, project.path)).status).toBe(404)
  expect((await request(`${base}/absent/pause`, project.path, { method: "POST" })).status).toBe(404)
  expect((await request(`${base}/absent/resume`, project.path, { method: "POST" })).status).toBe(404)
})

test("once wake_session reaches the session and completes its run", async () => {
  await writeFile(join(home, "policy.json"), JSON.stringify({ trust: "full" }))
  await Effect.runPromise(Effect.gen(function* () {
    const llm = yield* TestLLMServer
    const project = yield* Effect.acquireRelease(
      Effect.promise(() => projectDir({ git: true, config: testProviderConfig(llm.url) })),
      (value) => Effect.promise(() => value[Symbol.asyncDispose]()),
    )
    const sessionResponse = yield* Effect.promise(() => request("/session", project.path, json("POST", {
      title: "Scheduled wake",
      model: { providerID: "test", id: "test-model" },
    })))
    expect(sessionResponse.status).toBe(200)
    const session = (yield* Effect.promise(() => sessionResponse.json())) as { id: string }
    const createdResponse = yield* Effect.promise(() => request("/experimental/positronic/schedule", project.path, json("POST", {
      name: "wake-e2e",
      kind: "once",
      runAt: Date.now() + 1_000,
      trigger: "wake_session",
      sessionID: session.id,
      prompt: "Say the scheduled greeting.",
    })))
    expect(createdResponse.status).toBe(200)
    const created = (yield* Effect.promise(() => createdResponse.json())) as { schedule: { id: string } }
    let run: { id: string; status: string } | undefined
    for (let attempt = 0; attempt < 35; attempt++) {
      yield* Effect.sleep("500 millis")
      const historyResponse = yield* Effect.promise(() => request(`/experimental/positronic/schedule/wake-e2e/runs`, project.path))
      const history = (yield* Effect.promise(() => historyResponse.json())) as { runs: { id: string; status: string }[] }
      run = history.runs[0]
      if (run?.status === "succeeded") break
    }
    expect(run?.status).toBe("succeeded")
    const messagesResponse = yield* Effect.promise(() => request(`/session/${session.id}/message`, project.path))
    const messages = (yield* Effect.promise(() => messagesResponse.json())) as {
      info: { role: string }
      parts: { type: string; text?: string; metadata?: { positronicScheduleRunID?: string } }[]
    }[]
    expect(messages.some((message) => message.info.role === "user" && message.parts.some((part) =>
      part.text === "Say the scheduled greeting." && part.metadata?.positronicScheduleRunID === run?.id,
    ))).toBe(true)
  }).pipe(Effect.provide(TestLLMServer.layer), Effect.scoped))
}, 30_000)

test("policy-blocked once run is visible, can be approved, and retries with the same run ID", async () => {
  await writeFile(join(home, "policy.json"), JSON.stringify({ trust: "minimal" }))
  await Effect.runPromise(Effect.gen(function* () {
    const llm = yield* TestLLMServer
    const project = yield* Effect.acquireRelease(
      Effect.promise(() => projectDir({ git: true, config: testProviderConfig(llm.url) })),
      (value) => Effect.promise(() => value[Symbol.asyncDispose]()),
    )
    const sessionResponse = yield* Effect.promise(() => request("/session", project.path, json("POST", {
      title: "Blocked scheduled wake",
      model: { providerID: "test", id: "test-model" },
    })))
    const session = (yield* Effect.promise(() => sessionResponse.json())) as { id: string }
    const base = "/experimental/positronic/schedule"
    const createdResponse = yield* Effect.promise(() => request(base, project.path, json("POST", {
      name: "blocked-wake",
      kind: "once",
      runAt: Date.now() + 1_000,
      trigger: "wake_session",
      sessionID: session.id,
      prompt: "Say the scheduled greeting.",
    })))
    expect(createdResponse.status).toBe(200)
    const created = (yield* Effect.promise(() => createdResponse.json())) as { schedule: { id: string; name: string } }
    let run: { id: string; status: string } | undefined
    for (let attempt = 0; attempt < 35; attempt++) {
      yield* Effect.sleep("500 millis")
      const response = yield* Effect.promise(() => request(`${base}/blocked-wake/runs`, project.path))
      const history = (yield* Effect.promise(() => response.json())) as { runs: { id: string; status: string }[] }
      run = history.runs[0]
      if (run?.status === "blocked") break
    }
    expect(run?.status).toBe("blocked")
    if (!run) throw new Error("blocked run was not recorded")
    const blockedRun = run

    const authorization = yield* Effect.promise(() => request(`${base}/blocked-wake/authorization`, project.path, json("PUT", {
      grants: [{ permission: "schedule.trigger.wake_session", pattern: "blocked-wake" }],
      expected: created.schedule,
    })))
    expect(authorization.status).toBe(200)
    const retry = yield* Effect.promise(() => request(`${base}/blocked-wake/runs/${blockedRun.id}/retry`, project.path, json("POST", {})))
    expect(retry.status).toBe(200)

    let retried: { id: string; status: string; attempts: number } | undefined
    for (let attempt = 0; attempt < 35; attempt++) {
      yield* Effect.sleep("500 millis")
      const response = yield* Effect.promise(() => request(`${base}/blocked-wake/runs`, project.path))
      const history = (yield* Effect.promise(() => response.json())) as { runs: { id: string; status: string; attempts: number }[] }
      retried = history.runs[0]
      if (retried?.status === "succeeded") break
    }
    expect(retried).toMatchObject({ id: blockedRun.id, status: "succeeded", attempts: 2 })
  }).pipe(Effect.provide(TestLLMServer.layer), Effect.scoped))
}, 45_000)
