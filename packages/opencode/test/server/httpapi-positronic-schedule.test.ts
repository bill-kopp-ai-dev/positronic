import { afterEach, expect, test } from "bun:test"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { Context, Effect } from "effect"
import { ProjectV2 } from "@positronic/opencode-core/project"
import { TestLLMServer } from "../lib/llm-server"
import { testProviderConfig } from "../lib/test-provider"
import { ServerAuth } from "../../src/server/auth"
import { AppRuntime } from "../../src/effect/app-runtime"
import { Projects } from "@positronic/projects"

const home = process.env.POSITRONIC_HOME!
const { Schedule } = await import("@positronic/schedule")
const { disposeAllInstances, tmpdir: projectDir } = await import("../fixture/fixture")
const { resetDatabase } = await import("../fixture/db")
const { HttpApiApp } = await import("../../src/server/routes/instance/httpapi/server")
const context = Context.empty() as Context.Context<unknown>

function request(route: string, directory: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers)
  headers.set("x-opencode-directory", directory)
  // These tests exercise Schedule as an in-process operator; auth has dedicated HTTP tests.
  return HttpApiApp.webHandler().handler(
    new Request(`http://localhost${route}`, { ...init, headers }),
    Context.add(context, ServerAuth.LocalOperator, true),
  )
}

function json(method: string, payload: object): RequestInit {
  return { method, headers: { "content-type": "application/json" }, body: JSON.stringify(payload) }
}

afterEach(async () => {
  await disposeAllInstances()
  await resetDatabase()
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
    grants: [{ permission: "agentmail_send_email", pattern: "to=reports@example.com" }],
  }
  const created = await request(base, project.path, json("POST", input))
  expect(created.status).toBe(200)
  const first = (await created.json()) as {
    schedule: {
      id: string
      name: string
      prompt: string
      enabled: boolean
      updatedAt: number
      grants?: unknown[]
      approvalFingerprint?: string
    }
    nextRunAt?: number
    authorization: "current" | "approval-stale" | "grants-absent"
  }
  expect(first.authorization).toBe("current")
  expect(first.nextRunAt).toBeNumber()
  expect((await request(base, project.path, json("POST", input))).status).toBe(409)
  expect((await request(`${base}/http-lifecycle`, project.path)).status).toBe(200)
  expect((await request(`${base}/http-lifecycle`, project.path, json("PUT", { prompt: "After.", expected: first.schedule }))).status).toBe(409)
  expect(((await (await request(`${base}/http-lifecycle`, project.path)).json()) as typeof first).schedule.prompt).toBe("Before.")

  const edited = await request(
    `${base}/http-lifecycle`,
    project.path,
    json("PUT", { prompt: "After.", expected: first.schedule, confirmAuthorizationInvalidation: true }),
  )
  expect(edited.status).toBe(200)
  const second = (await edited.json()) as typeof first & { authorizationInvalidated?: boolean }
  expect(second.schedule.id).toBe(first.schedule.id)
  expect(second.schedule.prompt).toBe("After.")
  expect(second.authorizationInvalidated).toBeTrue()
  expect(second.authorization).toBe("approval-stale")
  expect(second.schedule.grants).toEqual(first.schedule.grants)
  expect(second.schedule.approvalFingerprint).toBe(first.schedule.approvalFingerprint)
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
  expect(await history.json()).toEqual({ runs: [], total: 0 })
  expect((await request(`${base}/http-lifecycle/runs?limit=0`, project.path)).status).toBe(400)
  expect((await request(`${base}/http-lifecycle`, project.path, { method: "DELETE" })).status).toBe(200)
  expect(await (await request(`${base}/http-lifecycle`, project.path, { method: "DELETE" })).json()).toEqual({
    name: "http-lifecycle",
    deleted: false,
  })
  expect((await request(`${base}/http-lifecycle/runs`, project.path)).status).toBe(404)
})

test("the history read says how many occurrences the bound left out", async () => {
  await using project = await projectDir({ git: true })
  const base = "/experimental/positronic/schedule"
  const created = await request(
    base,
    project.path,
    json("POST", { name: "history-total", kind: "interval", intervalMs: 60_000, trigger: "notify_only", prompt: "Report." }),
  )
  expect(created.status).toBe(200)
  const schedule = ((await created.json()) as { schedule: { id: string } }).schedule
  const store = new Schedule.Store.ScheduleStore({ home })
  for (const at of [Date.now() + 60_000, Date.now() + 120_000]) {
    const run = await Effect.runPromise(store.claimDue(schedule.id, at))
    await Effect.runPromise(store.completeRun(run!.id, "succeeded"))
  }
  const history = await request(`${base}/history-total/runs?limit=1`, project.path)
  expect(history.status).toBe(200)
  const body = (await history.json()) as { runs: { id: string }[]; total: number }
  expect(body.runs).toHaveLength(1)
  // The total counts the occurrences of the agenda, so the bound of the read
  // does not pass as the whole history.
  expect(body.total).toBeGreaterThanOrEqual(2)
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

test("schedule create rejects an unavailable explicit V2 target before persisting it", async () => {
  await using project = await projectDir({ git: true })
  const response = await request("/experimental/positronic/schedule", project.path, json("POST", {
    name: "missing-v2-session",
    kind: "once",
    runAt: Date.now() + 60_000,
    trigger: "wake_session",
    prompt: "Check the project.",
    target: { generation: "v2", sessionID: "ses_missing_v2_target", projectKey: "sample", projectPath: project.path },
  }))
  expect(response.status).toBe(404)
})

test("schedule sessions lists eligible V2 sessions without waking them", async () => {
  const projects = await AppRuntime.runPromise(Projects.Service)
  const project = await AppRuntime.runPromise(projects.create({ name: `schedule-v2-${crypto.randomUUID().slice(0, 8)}` }))
  try {
    const sessionResponse = await request("/api/session", project.projectRoot, json("POST", { location: { directory: project.projectRoot } }))
    expect(sessionResponse.status).toBe(200)
    const session = (await sessionResponse.json()) as { data: { id: string; title: string } }
    const sessionsResponse = await request(`/experimental/positronic/schedule/sessions?projectKey=${encodeURIComponent(project.projectKey)}`, project.projectRoot)
    expect(sessionsResponse.status).toBe(200)
    const listed = (await sessionsResponse.json()) as { sessions: { id: string; title: string; projectKey: string }[] }
    expect(listed.sessions.some((item) => item.id === session.data.id && item.projectKey === project.projectKey)).toBe(true)
  } finally {
    await AppRuntime.runPromise(projects.delete(project.projectKey).pipe(Effect.ignore))
  }
})

test("once wake_session reaches the session and completes its run", async () => {
  await mkdir(home, { recursive: true })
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

test("V2 schedule pilot delivers to an idle session and waits behind an occupied session", async () => {
  await mkdir(home, { recursive: true })
  await writeFile(join(home, "policy.json"), JSON.stringify({ trust: "full" }))
  const projects = await AppRuntime.runPromise(Projects.Service)
  const project = await AppRuntime.runPromise(projects.create({ name: `schedule-v2-pilot-${crypto.randomUUID().slice(0, 8)}`, git: { enabled: true, commitInitial: true } }))
  try {
    await Effect.runPromise(Effect.gen(function* () {
      const llm = yield* TestLLMServer
      yield* Effect.promise(() => mkdir(join(project.projectRoot, ".opencode"), { recursive: true }))
      yield* Effect.promise(() => writeFile(join(project.projectRoot, ".opencode", "opencode.json"), JSON.stringify({
        $schema: "https://opencode.ai/config.json",
        providers: {
          test: {
            api: { type: "aisdk", package: "@ai-sdk/openai-compatible", url: llm.url },
            request: { body: { apiKey: "test-key" } },
            models: {
              "test-model": {
                api: { type: "aisdk", package: "@ai-sdk/openai-compatible", id: "test-model", url: llm.url },
                capabilities: { tools: true, input: [], output: [] },
                limit: { context: 100_000, output: 10_000 },
              },
            },
          },
        },
      })))
      yield* Effect.promise(() => disposeAllInstances())
      const catalogWarmup = yield* Effect.promise(() => request(`/experimental/positronic/schedule/sessions?projectKey=${encodeURIComponent(project.projectKey)}`, project.projectRoot))
      expect(catalogWarmup.status).toBe(200)
      const sessionResponse = yield* Effect.promise(() => request("/api/session", project.projectRoot, json("POST", {
        location: { directory: project.projectRoot },
        agent: "build",
        model: { id: "test-model", providerID: "test" },
      })))
      expect(sessionResponse.status).toBe(200)
      const session = (yield* Effect.promise(() => sessionResponse.json())) as { data: { id: string } }
      yield* Effect.sleep("1 second")
      const target = { generation: "v2", sessionID: session.data.id, projectKey: project.projectKey, projectPath: project.projectRoot }
      const grants = [{ permission: "agentmail_send_email", pattern: "*" }]
      const create = (name: string, prompt: string) => request("/experimental/positronic/schedule", project.projectRoot, json("POST", {
        name,
        kind: "once",
        // Leave enough time for the isolated serve fixture to persist the
        // schedule and wake the dispatcher when the complete file runs.
        runAt: Date.now() + 3_000,
        trigger: "wake_session",
        prompt,
        target,
        grants,
      }))
      expect((yield* Effect.promise(() => create("v2-idle", "Idle V2 prompt"))).status).toBe(200)
      let idleRun: { status: string; detail?: string; receipt?: { parentSessionID?: string; childSessionID?: string } } | undefined
      for (let attempt = 0; attempt < 35; attempt++) {
        yield* Effect.sleep("500 millis")
        const response = yield* Effect.promise(() => request("/experimental/positronic/schedule/v2-idle/runs", project.projectRoot))
        idleRun = ((yield* Effect.promise(() => response.json())) as { runs: typeof idleRun[] }).runs[0]
        if (idleRun?.status === "succeeded") break
      }
      expect(idleRun).toMatchObject({ status: "succeeded" })

      let release!: () => void
      const held = new Promise<void>((resolve) => { release = resolve })
      yield* llm.hold("occupied", held)
      expect((yield* Effect.promise(() => create("v2-occupied", "Occupied V2 prompt"))).status).toBe(200)
      let occupiedRun: { status: string; receipt?: { parentSessionID?: string; childSessionID?: string } } | undefined
      for (let attempt = 0; attempt < 25; attempt++) {
        yield* Effect.sleep("500 millis")
        const response = yield* Effect.promise(() => request("/experimental/positronic/schedule/v2-occupied/runs", project.projectRoot))
        occupiedRun = ((yield* Effect.promise(() => response.json())) as { runs: typeof occupiedRun[] }).runs[0]
        if (occupiedRun?.status === "running") break
      }
      expect(occupiedRun?.status).toBe("running")
      release()
      for (let attempt = 0; attempt < 25; attempt++) {
        yield* Effect.sleep("500 millis")
        const response = yield* Effect.promise(() => request("/experimental/positronic/schedule/v2-occupied/runs", project.projectRoot))
        occupiedRun = ((yield* Effect.promise(() => response.json())) as { runs: typeof occupiedRun[] }).runs[0]
        if (occupiedRun?.status === "succeeded") break
      }
      expect(occupiedRun?.status).toBe("succeeded")
      expect(idleRun?.receipt).toMatchObject({ parentSessionID: session.data.id })
      expect(occupiedRun?.receipt).toMatchObject({ parentSessionID: session.data.id })
      expect(idleRun?.receipt?.childSessionID).toBeDefined()
      expect(occupiedRun?.receipt?.childSessionID).toBeDefined()
      expect(occupiedRun?.receipt?.childSessionID).not.toBe(idleRun?.receipt?.childSessionID)
    }).pipe(Effect.provide(TestLLMServer.layer), Effect.scoped))
  } finally {
    await AppRuntime.runPromise(projects.delete(project.projectKey).pipe(Effect.ignore))
  }
}, 60_000)

test("wake_session accepts a global session outside the schedule project", async () => {
  await writeFile(join(home, "policy.json"), JSON.stringify({ trust: "minimal" }))
  await Effect.runPromise(Effect.gen(function* () {
    const llm = yield* TestLLMServer
    const global = yield* Effect.acquireRelease(
      Effect.promise(() => projectDir({ config: testProviderConfig(llm.url) })),
      (value) => Effect.promise(() => value[Symbol.asyncDispose]()),
    )
    const project = yield* Effect.acquireRelease(
      Effect.promise(() => projectDir({ git: true })),
      (value) => Effect.promise(() => value[Symbol.asyncDispose]()),
    )
    const sessionResponse = yield* Effect.promise(() => request("/session", global.path, json("POST", {
      title: "Global scheduled wake",
      model: { providerID: "test", id: "test-model" },
    })))
    expect(sessionResponse.status).toBe(200)
    const session = (yield* Effect.promise(() => sessionResponse.json())) as { id: string; projectID: string }
    expect(session.projectID).toBe(ProjectV2.ID.global)
    const store = new Schedule.Store.ScheduleStore({ home })
    const created = yield* store.create({
      name: "global-project-wake",
      kind: "once",
      runAt: Date.now() + 1_000,
      trigger: "wake_session",
      sessionID: session.id,
      projectPath: project.path,
      prompt: "Say the global scheduled greeting.",
      grants: [{ permission: "bash", pattern: "pwd" }],
    })
    expect(Schedule.Authorization.hasCurrentAuthorization(created.schedule)).toBe(true)

    let run: { id: string; status: string } | undefined
    for (let attempt = 0; attempt < 35; attempt++) {
      yield* Effect.sleep("500 millis")
      const history = yield* store.history(created.schedule.id)
      run = history[0]
      if (run?.status === "succeeded") break
    }
    expect(run?.status).toBe("succeeded")
    const response = yield* Effect.promise(() => request(`/session/${session.id}/message`, global.path))
    const messages = (yield* Effect.promise(() => response.json())) as {
      info: { role: string }
      parts: { text?: string; metadata?: { positronicScheduleRunID?: string } }[]
    }[]
    expect(messages.some((message) => message.info.role === "user" && message.parts.some((part) =>
      part.text === "Say the global scheduled greeting." && part.metadata?.positronicScheduleRunID === run?.id,
    ))).toBe(true)
  }).pipe(Effect.provide(TestLLMServer.layer), Effect.scoped))
}, 30_000)

test("wake_session still rejects a session from another project", async () => {
  await writeFile(join(home, "policy.json"), JSON.stringify({ trust: "full" }))
  await Effect.runPromise(Effect.gen(function* () {
    const llm = yield* TestLLMServer
    const target = yield* Effect.acquireRelease(
      Effect.promise(() => projectDir({ git: true, config: testProviderConfig(llm.url) })),
      (value) => Effect.promise(() => value[Symbol.asyncDispose]()),
    )
    const other = yield* Effect.acquireRelease(
      Effect.promise(() => projectDir({ git: true })),
      (value) => Effect.promise(() => value[Symbol.asyncDispose]()),
    )
    const response = yield* Effect.promise(() => request("/session", target.path, json("POST", {
      title: "Project scheduled wake",
      model: { providerID: "test", id: "test-model" },
    })))
    const session = (yield* Effect.promise(() => response.json())) as { id: string; projectID: string }
    expect(session.projectID).not.toBe(ProjectV2.ID.global)
    const store = new Schedule.Store.ScheduleStore({ home })
    const created = yield* store.create({
      name: "other-project-wake",
      kind: "once",
      runAt: Date.now() + 1_000,
      trigger: "wake_session",
      sessionID: session.id,
      projectPath: other.path,
      prompt: "This should not arrive.",
    })

    let run: { status: string; detail?: string } | undefined
    for (let attempt = 0; attempt < 35; attempt++) {
      yield* Effect.sleep("500 millis")
      const history = yield* store.history(created.schedule.id)
      run = history[0]
      if (run?.status === "skipped") break
    }
    expect(run).toMatchObject({ status: "skipped", detail: "target session belongs to another project" })
    const messagesResponse = yield* Effect.promise(() => request(`/session/${session.id}/message`, target.path))
    const messages = (yield* Effect.promise(() => messagesResponse.json())) as { info: { role: string } }[]
    expect(messages.some((message) => message.info.role === "user")).toBe(false)
  }).pipe(Effect.provide(TestLLMServer.layer), Effect.scoped))
}, 30_000)

test("project deny blocks a scheduled tool in a global session", async () => {
  await writeFile(join(home, "policy.json"), JSON.stringify({ trust: "minimal" }))
  await Effect.runPromise(Effect.gen(function* () {
    const llm = yield* TestLLMServer
    const global = yield* Effect.acquireRelease(
      Effect.promise(() => projectDir({ config: testProviderConfig(llm.url) })),
      (value) => Effect.promise(() => value[Symbol.asyncDispose]()),
    )
    const project = yield* Effect.acquireRelease(
      Effect.promise(() => projectDir({ git: true })),
      (value) => Effect.promise(() => value[Symbol.asyncDispose]()),
    )
    yield* Effect.promise(() => mkdir(join(project.path, ".positronic"), { recursive: true }))
    yield* Effect.promise(() => writeFile(join(project.path, ".positronic", "policy.json"), JSON.stringify({
      trust: "minimal",
      rules: [{ permission: "bash", pattern: "pwd", action: "deny" }],
    })))
    const response = yield* Effect.promise(() => request("/session", global.path, json("POST", {
      title: "Global denied tool wake",
      model: { providerID: "test", id: "test-model" },
    })))
    const session = (yield* Effect.promise(() => response.json())) as { id: string; projectID: string }
    expect(session.projectID).toBe(ProjectV2.ID.global)
    const store = new Schedule.Store.ScheduleStore({ home })
    const created = yield* store.create({
      name: "global-project-deny",
      kind: "once",
      runAt: Date.now() + 1_000,
      trigger: "wake_session",
      sessionID: session.id,
      projectPath: project.path,
      prompt: "Attempt pwd for the scheduled check.",
      grants: [{ permission: "bash", pattern: "pwd" }],
    })
    yield* llm.toolMatch((hit) => JSON.stringify(hit.body).includes("Attempt pwd"), "bash", { command: "pwd" })
    yield* llm.textMatch((hit) => JSON.stringify(hit.body).includes("bash"), "done")

    let run: { id: string; status: string; detail?: string } | undefined
    for (let attempt = 0; attempt < 35; attempt++) {
      yield* Effect.sleep("500 millis")
      const history = yield* store.history(created.schedule.id)
      run = history[0]
      if (run?.status === "skipped") break
    }
    expect(run).toMatchObject({ status: "skipped", detail: "tool permission bash was denied" })
    const audit = (yield* Effect.promise(() => readFile(join(home, "logs", "audit.jsonl"), "utf8")))
      .trim().split("\n").map((line) => JSON.parse(line)) as {
        permission: string; action: string; scope: string; scheduleID?: string; scheduleRunID?: string; projectKey?: string
      }[]
    expect(audit.some((event) => event.permission === "bash" && event.action === "deny" &&
      event.scope === "project" && event.scheduleID === created.schedule.id && event.scheduleRunID === run?.id,
    )).toBe(true)
  }).pipe(Effect.provide(TestLLMServer.layer), Effect.scoped))
}, 30_000)

test("removed Markdown grants produce a diagnosed blocked run that can be reapproved and retried", async () => {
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
      runAt: Date.now() + 2_000,
      trigger: "wake_session",
      sessionID: session.id,
      prompt: "Say the scheduled greeting.",
      grants: [{ permission: "schedule.trigger.wake_session", pattern: "blocked-wake" }],
    })))
    expect(createdResponse.status).toBe(200)
    const path = join(home, "schedules", "blocked-wake.md")
    const markdown = yield* Effect.promise(() => readFile(path, "utf8"))
    yield* Effect.promise(() => writeFile(path, markdown.split("\n")
      .filter((line) => !line.startsWith("grants: ") && !line.startsWith("approval_fingerprint: "))
      .join("\n")))
    let run: { id: string; status: string; reasonCode?: string } | undefined
    for (let attempt = 0; attempt < 35; attempt++) {
      yield* Effect.sleep("500 millis")
      const response = yield* Effect.promise(() => request(`${base}/blocked-wake/runs`, project.path))
      const history = (yield* Effect.promise(() => response.json())) as { runs: { id: string; status: string; reasonCode?: string }[] }
      run = history.runs[0]
      if (run?.status === "blocked") break
    }
    expect(run).toMatchObject({ status: "blocked", reasonCode: "grants-absent" })
    if (!run) throw new Error("blocked run was not recorded")
    const blockedRun = run

    const currentResponse = yield* Effect.promise(() => request(`${base}/blocked-wake`, project.path))
    const current = (yield* Effect.promise(() => currentResponse.json())) as { schedule: object }

    const authorization = yield* Effect.promise(() => request(`${base}/blocked-wake/authorization`, project.path, json("PUT", {
      grants: [{ permission: "schedule.trigger.wake_session", pattern: "blocked-wake" }],
      expected: current.schedule,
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
    const final = yield* Effect.promise(() => request(`${base}/blocked-wake/runs`, project.path))
    const finalHistory = (yield* Effect.promise(() => final.json())) as { runs: { events: { status: string; reasonCode?: string }[] }[] }
    expect(finalHistory.runs[0]?.events.some((event) => event.status === "blocked" && event.reasonCode === "grants-absent")).toBe(true)
  }).pipe(Effect.provide(TestLLMServer.layer), Effect.scoped))
}, 45_000)
