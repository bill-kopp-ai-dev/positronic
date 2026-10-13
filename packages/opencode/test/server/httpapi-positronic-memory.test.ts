import { afterAll, beforeAll, expect, test } from "bun:test"
import { join } from "node:path"
import { mkdir } from "node:fs/promises"
import { Cause, Effect } from "effect"
import { Projects } from "@positronic/projects"
import { Tokens } from "@positronic/global-agent"
import { Server } from "../../src/server/server"
import { AppRuntime } from "../../src/effect/app-runtime"
import { disposeAllInstances, provideTestInstance } from "../fixture/fixture"
import { InstanceRef } from "../../src/effect/instance-ref"
import { Session } from "../../src/session/session"
import { MessageID } from "../../src/session/schema"
import { MemoryRecall } from "../../src/positronic/memory/recall"
import { MemoryRetrieveTool, MemoryUpsertTool, MemoryTraverseTool } from "../../src/tool/memory"
import { ToolRegistry } from "../../src/tool/registry"
import { Tool } from "../../src/tool/tool"
import { MemoryRuntime } from "../../src/positronic/memory/runtime"
import { memorySnapshot, seedLegacyMemory } from "../fixture/memory-legacy"
import { admin } from "../../../positronic-memory-graphify/test/fixture/global-corpus"
import { createComponent } from "solid-js"
import { testRender } from "@opentui/solid"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { SDKProvider, useSDK } from "@opencode-ai/tui/context/sdk"
import { createWorkerFetch } from "../../src/cli/tui/fetch"
import { memoryApi } from "../../../tui/src/feature-plugins/positronic/memory/api"
let listener: Awaited<ReturnType<typeof Server.listen>>
let project: Projects.ProjectSummary
const backend = process.env.POSITRONIC_MEMORY_TEST_BACKEND === "sqlite" ? "sqlite" : "graphify"
async function request(path: string, body?: unknown, token?: string, directory?: string) {
  return fetch(new URL(`/experimental/positronic/${path}`, listener.url), {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "x-opencode-directory": directory ?? project.projectRoot,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
}
beforeAll(async () => {
  await Bun.write(
    join(process.env.XDG_CONFIG_HOME!, "opencode", "opencode.json"),
    JSON.stringify({
      experimental: { positronic: { memory: { backend, dream: { enabled: false }, recall: { enabled: true } } } },
    }),
  )
  project = await AppRuntime.runPromise(
    Effect.gen(function* () {
      return yield* (yield* Projects.Service).create({ name: `memory-test-${crypto.randomUUID().slice(0, 8)}` })
    }),
  )
  await seedLegacyMemory(project.projectRoot, backend)
  listener = await Server.listen({ hostname: "127.0.0.1", port: 0 })
})
afterAll(async () => {
  await listener?.stop(true)
  await disposeAllInstances()
})
test("SDKProvider keeps project routing while retired Memory returns errors through worker and remote HTTP", async () => {
  const projects = await AppRuntime.runPromise(
    Projects.Service.use((service) =>
      Effect.all([
        service.create({ name: `sdk-a-${crypto.randomUUID().slice(0, 8)}` }),
        service.create({ name: `sdk-b-${crypto.randomUUID().slice(0, 8)}` }),
      ]),
    ),
  )
  for (const item of projects) {
    await mkdir(join(item.projectRoot, "São Paulo"), { recursive: true })
    await Bun.write(join(item.projectRoot, "sdk-read.txt"), "Synthetic routing fixture")
    await seedLegacyMemory(item.projectRoot, backend)
  }
  const calls: Request[] = []
  const worker = createWorkerFetch({
    async call(_method, input) {
      const incoming = new Request(input.url, { method: input.method, headers: input.headers, body: input.body })
      calls.push(incoming.clone())
      const response = await Server.Default().app.fetch(incoming)
      return {
        status: response.status,
        headers: Object.fromEntries(response.headers.entries()),
        body: await response.text(),
      }
    },
  })
  for (const transport of [worker, fetch]) {
    let sdk!: ReturnType<typeof useSDK>
    function Probe() {
      sdk = useSDK()
      return null
    }
    const app = await testRender(() =>
      createComponent(SDKProvider, {
        url: listener.url.toString(),
        directory: join(projects[0].projectRoot, "São Paulo"),
        fetch: transport,
        headers: { "x-sdk-test": "preserved" },
        events: { subscribe: async () => () => {} },
        get children() {
          return createComponent(Probe, {})
        },
      }),
    )
    try {
      const api = { request: sdk.request } as TuiPluginApi
      for (const path of [
        `/projects/${projects[0].projectKey}/tree?depth=1`,
        `/projects/${projects[0].projectKey}/file?path=sdk-read.txt`,
        "/skill/list?scope=local",
        "/skill/list?scope=global",
      ]) {
        const response = await sdk.request(`/experimental/positronic${path}`)
        expect({ path, status: response.status }).toEqual({ path, status: 200 })
      }
      expect(process.cwd()).not.toBe(projects[0].projectRoot)
      await expect(memoryApi.navigator(api)).rejects.toMatchObject({ status: 400 })
      await expect(
        memoryApi.graph(api, { scope: "project", projectKey: projects[0].projectKey }),
      ).rejects.toMatchObject({ status: 400 })
      const selected = {
        request: (path: string, init?: RequestInit) =>
          sdk.request(`${path}?directory=${encodeURIComponent(projects[1].projectRoot)}`, init),
      } as TuiPluginApi
      await expect(memoryApi.navigator(selected)).rejects.toMatchObject({ status: 400 })
    } finally {
      app.renderer.destroy()
    }
  }
  expect(calls.every((call) => call.headers.get("x-sdk-test") === "preserved")).toBeTrue()
  expect(calls.map((call) => call.method)).toContain("POST")
})
test("HTTP refuses legacy reads, graph operations and settings without opening old graphs or creating global state", async () => {
  const root = join(project.projectRoot, ".positronic", "memory")
  const before = await memorySnapshot(root)
  const context = { scope: "project" as const, projectKey: project.projectKey }
  const ref = { context, id: "legacy-private" }
  const cases: [string, unknown?][] = [
    ["memory/status"],
    ["memory/navigator/status"],
    ["memory/query", context],
    ["memory/node/get", ref],
    ["memory/node/upsert", { ref, kind: "fact", content: "must not save", ifAbsent: true }],
    ["memory/node/delete", { ref, expectedRevision: "old", confirmation: { action: "delete", ref, revision: "old" } }],
    ["memory/node/restore", { action: "restore", ref, revision: "old" }],
    ["memory/suppressions/query", { context }],
    ["memory/traverse", { ref, options: { depth: 1 } }],
    ["memory/explorer", { context, view: "graph" }],
    ["dream/status"],
    ["dream/runs"],
    ["dream/run", { idempotencyKey: "old-dream" }],
    ["dream/project/settings", { projectKey: project.projectKey, dreamEnabled: true, expectedRevision: "absent-v1" }],
    ["memory/graph/operations/old-operation"],
    ...["create", "update", "delete", "recreate"].map((action): [string, unknown] => [
      "memory/graph/operate",
      {
        action,
        projectKey: project.projectKey,
        idempotencyKey: `old-${action}`,
        expectedRevision: "old",
        confirmation: { action, projectKey: project.projectKey, revision: "old" },
      },
    ]),
  ]
  for (const [path, body] of cases) {
    const response = await request(path, body)
    expect({ path, status: response.status }).toEqual({ path, status: 400 })
    expect(await response.json()).toMatchObject({
      reason: "invalid-input",
      message: expect.stringContaining("storage is retired"),
    })
  }
  expect(await memorySnapshot(root)).toEqual(before)
  const storage = await AppRuntime.runPromise(MemoryRuntime.Storage.use((authority) => authority.global()))
  expect((await Effect.runPromise(storage.manifest())).generation).toBeUndefined()
  expect((await Effect.runPromise(storage.settings())).dreamEnabled).toBeFalse()
  expect(await Effect.runPromise(storage.coordinator())).toBeUndefined()
  expect(await Bun.file(storage.path("manifest.json")).exists()).toBeFalse()
})

test("retired requests cannot reinterpret a published global graph or its Dream settings", async () => {
  const storage = await AppRuntime.runPromise(MemoryRuntime.Storage.use((authority) => authority.global()))
  await Effect.runPromise(storage.createEmpty((await Effect.runPromise(storage.manifest())).revision))
  const before = await memorySnapshot(storage.root)
  const context = { scope: "project", projectKey: project.projectKey }
  expect((await request("memory/query", context)).status).toBe(400)
  expect(
    (
      await request("dream/project/settings", {
        projectKey: project.projectKey,
        dreamEnabled: true,
        expectedRevision: "absent-v1",
      })
    ).status,
  ).toBe(400)
  expect(
    (
      await request("memory/graph/operate", {
        action: "create",
        projectKey: project.projectKey,
        idempotencyKey: "must-not-import",
      })
    ).status,
  ).toBe(400)
  expect(
    (
      await request("memory/node/upsert", {
        ref: { context: { scope: "global" }, id: "forged" },
        kind: "fact",
        content: "must not save",
        ifAbsent: true,
        acknowledgeGlobal: true,
      })
    ).status,
  ).toBe(403)
  expect(await memorySnapshot(storage.root)).toEqual(before)
  expect((await Effect.runPromise(storage.read((lease) => lease!.memory.query(admin)))).authorizedTotal).toBe(0)
})

test("registered agent tools refuse old storage and enabled recall omits legacy content", async () => {
  const before = await memorySnapshot(join(project.projectRoot, ".positronic", "memory"))
  await provideTestInstance({
    directory: project.projectRoot,
    fn: (instance) =>
      AppRuntime.runPromise(
        Effect.gen(function* () {
          const sessions = yield* Session.Service
          const session = yield* sessions.create({ title: "clean initialization tools" })
          const registry = yield* ToolRegistry.Service
          expect(yield* registry.ids()).toEqual(
            expect.arrayContaining(["memory_retrieve", "memory_upsert", "memory_traverse"]),
          )
          const save = yield* Tool.init(yield* MemoryUpsertTool)
          const retrieve = yield* Tool.init(yield* MemoryRetrieveTool)
          const traverse = yield* Tool.init(yield* MemoryTraverseTool)
          const ctx: Tool.Context = {
            sessionID: session.id,
            messageID: MessageID.ascending(),
            agent: "build",
            abort: new AbortController().signal,
            messages: [],
            metadata: () => Effect.void,
            ask: () => Effect.void,
          }
          const requests: readonly Effect.Effect<unknown>[] = [
            save.execute(
              { scope: "project", id: "legacy-private", kind: "fact", content: "must not write", ifAbsent: true },
              ctx,
            ),
            retrieve.execute({ scope: "project", id: "legacy-private" }, ctx),
            traverse.execute({ scope: "project", id: "legacy-private" }, ctx),
          ]
          for (const work of requests) {
            const result = yield* Effect.exit(work)
            expect(result._tag).toBe("Failure")
            if (result._tag === "Failure") expect(Cause.pretty(result.cause)).toContain("storage is retired")
          }
          const recall = yield* MemoryRecall.Service
          expect(
            yield* recall.load({ invoker: "agent", sessionID: session.id }, "old graph stay untouched"),
          ).toBeUndefined()
          expect(yield* sessions.get(session.id)).toMatchObject({ id: session.id, title: session.title })
        }).pipe(Effect.provideService(InstanceRef, instance)),
      ),
  })
  expect(await memorySnapshot(join(project.projectRoot, ".positronic", "memory"))).toEqual(before)
})

test("invalid or revoked bearer and denied project permissions still block legacy requests", async () => {
  expect((await request("memory/query", { scope: "project", projectKey: project.projectKey }, "invalid")).status).toBe(
    401,
  )
  const tokens = await AppRuntime.runPromise(Tokens.Service)
  const token = await Effect.runPromise(tokens.create({ label: "memory-test" }))
  expect((await request("memory/navigator/status", undefined, token.token)).status).toBe(400)
  await Effect.runPromise(tokens.revoke(token.id))
  expect((await request("memory/navigator/status", undefined, token.token)).status).toBe(401)
  const policyPath = join(project.projectRoot, ".positronic", "policy.json")
  const original = await Bun.file(policyPath).text()
  await Bun.write(
    policyPath,
    JSON.stringify({
      trust: "full",
      default: "allow",
      rules: [{ permission: "memory_retrieve", pattern: "*", action: "deny" }],
    }),
  )
  try {
    expect((await request("memory/query", { scope: "project", projectKey: project.projectKey })).status).toBe(403)
    expect((await request(`dream/status?projectKey=${project.projectKey}`)).status).toBe(400)
    expect((await request(`dream/runs?projectKey=${project.projectKey}`)).status).toBe(400)
  } finally {
    await Bun.write(policyPath, original)
  }
})
