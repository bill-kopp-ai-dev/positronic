import { afterAll, beforeAll, expect, test } from "bun:test"
import { join } from "node:path"
import { mkdir } from "node:fs/promises"
import { Effect } from "effect"
import { MemoryGraph } from "@positronic/memory-graphify"
import { Projects } from "@positronic/projects"
import { Server } from "../../src/server/server"
import { AppRuntime } from "../../src/effect/app-runtime"
import { disposeAllInstances } from "../fixture/fixture"
import { Session } from "../../src/session/session"
import { MemoryAccess } from "../../src/positronic/memory/access"
import { MemoryRecall } from "../../src/positronic/memory/recall"
import { MemoryRetrieveTool, MemoryUpsertTool, MemoryTraverseTool } from "../../src/tool/memory"
import { ToolRegistry } from "../../src/tool/registry"
import { Tool } from "../../src/tool/tool"
import { MessageID } from "../../src/session/schema"
import { provideTestInstance } from "../fixture/fixture"
import { InstanceRef } from "../../src/effect/instance-ref"
import { Tokens } from "@positronic/global-agent"
import { pollWithTimeout } from "../lib/effect"
import type { NavigatorStatus, OperationStatus } from "../../src/positronic/memory/navigator"
import { GraphOperations } from "../../src/positronic/memory/graph-operations"
import { MemoryRuntime } from "../../src/positronic/memory/runtime"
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
  listener = await Server.listen({ hostname: "127.0.0.1", port: 0 })
})
afterAll(async () => {
  await listener?.stop(true)
  await disposeAllInstances()
})
test("real SDKProvider routes plugin reads to the TUI project through worker serialization and remote HTTP", async () => {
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
    const response = await request(
      "memory/node/upsert",
      {
        ref: { context: { scope: "project", projectKey: item.projectKey }, id: "sdk-context" },
        kind: "fact",
        content: `Only ${item.projectKey}`,
        ifAbsent: true,
      },
      undefined,
      item.projectRoot,
    )
    expect(response.status).toBe(200)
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
      const status = await memoryApi.navigator(api)
      expect(status).toMatchObject({
        projectKey: projects[0].projectKey,
        projectRoot: projects[0].projectRoot,
        running: false,
      })
      const graph = await memoryApi.graph(api, { scope: "project", projectKey: status.projectKey })
      expect(graph.nodes.map((node) => node.content)).toEqual([`Only ${projects[0].projectKey}`])
      const selected = {
        request: (path: string, init?: RequestInit) =>
          sdk.request(`${path}?directory=${encodeURIComponent(projects[1].projectRoot)}`, init),
      } as TuiPluginApi
      const other = await memoryApi.navigator(selected)
      expect(other.projectKey).toBe(projects[1].projectKey)
      expect(
        (await memoryApi.graph(selected, { scope: "project", projectKey: other.projectKey })).nodes.map(
          (node) => node.content,
        ),
      ).toEqual([`Only ${projects[1].projectKey}`])
      await expect(
        memoryApi.operate(api, {
          action: "delete",
          projectKey: other.projectKey,
          expectedRevision: other.graphRevision,
          idempotencyKey: crypto.randomUUID(),
          confirmation: { action: "delete", projectKey: other.projectKey, revision: other.graphRevision },
        }),
      ).rejects.toMatchObject({ status: 403 })
    } finally {
      app.renderer.destroy()
    }
  }
  expect(calls.every((call) => call.headers.get("x-sdk-test") === "preserved")).toBeTrue()
  expect(calls.map((call) => call.method)).toContain("POST")
})
test("real HTTP uses configured server backend, contextual CAS and confirmed delete", async () => {
  const status = await request("memory/status")
  expect(status.status).toBe(200)
  expect((await status.json()) as unknown).toMatchObject({
    backend,
    currentProjectKey: project.projectKey,
    recallEnabled: true,
  })
  expect((await request("memory/status", undefined, "invalid")).status).toBe(401)
  const context = { scope: "project" as const, projectKey: project.projectKey }
  const ref = { context, id: "same" }
  const create = await request("memory/node/upsert", {
    ref,
    kind: "fact",
    content: "ação release checklist",
    metadata: { source: "operator", runID: "forged", secretMarker: "only-audit-test" },
    ifAbsent: true,
  })
  expect(create.status).toBe(200)
  const first = (await create.json()) as { node: MemoryGraph.MemoryNode; revision: string }
  expect(first.node.metadata?.runID).toBeUndefined()
  const global = await request("memory/node/upsert", {
    ref: { context: { scope: "global" }, id: "same" },
    kind: "fact",
    content: "shared release",
    ifAbsent: true,
    acknowledgeGlobal: true,
  })
  expect(global.status).toBe(403)
  const found = await request("memory/query", { ...context, text: '"acao" checklist', limit: 1 })
  expect(found.status).toBe(200)
  expect((await found.json()) as unknown).toMatchObject({ items: [{ node: { id: "same" } }] })
  const noCas = await request("memory/node/upsert", { ref, kind: "fact", content: "unsafe" })
  expect(noCas.status).toBe(400)
  const save = await request("memory/node/upsert", {
    ref,
    kind: "fact",
    content: "corrected release",
    expectedRevision: first.revision,
  })
  expect(save.status).toBe(200)
  const updated = (await save.json()) as { revision: string }
  const conflict = await request("memory/node/upsert", {
    ref,
    kind: "fact",
    content: "stale",
    expectedRevision: first.revision,
  })
  expect(conflict.status).toBe(409)
  const wrong = await request("memory/node/delete", {
    ref,
    expectedRevision: updated.revision,
    confirmation: { action: "delete", ref: { ...ref, id: "other" }, revision: updated.revision },
  })
  expect(wrong.status).toBe(403)
  const deleted = await request("memory/node/delete", {
    ref,
    expectedRevision: updated.revision,
    confirmation: { action: "delete", ref, revision: updated.revision },
  })
  expect(deleted.status).toBe(200)
  expect((await request("memory/node/get", ref)).status).toBe(404)
  expect((await request("memory/node/get", { context: { scope: "global" }, id: "same" })).status).toBe(403)
  const audit = await Bun.file(join(project.projectRoot, ".positronic", "memory", "audit.jsonl")).text()
  expect(audit).not.toContain("corrected release")
  expect(audit).not.toContain("only-audit-test")
})
test("Dream 202 persists work, polling finishes and replay uses the same run ID", async () => {
  const key = crypto.randomUUID()
  const response = await request("dream/run", { idempotencyKey: key })
  expect(response.status).toBe(202)
  const run = (await response.json()) as { runID: string }
  expect((await request(`dream/runs/${run.runID}`)).status).toBe(200)
  let state = ""
  for (let i = 0; i < 100; i++) {
    const detail = await request(`dream/runs/${run.runID}`)
    state = ((await detail.json()) as { state: string }).state
    if (state === "success") break
    await Bun.sleep(10)
  }
  expect(state).toBe("success")
  const replay = await request("dream/run", { idempotencyKey: key })
  expect(replay.status).toBe(202)
  expect(await replay.json()).toEqual(run)
  const force = await request("dream/run", { force: true, idempotencyKey: crypto.randomUUID() })
  expect(force.status).toBe(403)
})
test("bounded subgraph includes neighbors outside search and invalidates cursors on neighbor edits", async () => {
  const context = { scope: "project", projectKey: project.projectKey }
  const central = await request("memory/node/upsert", {
    ref: { context, id: "hub" },
    kind: "entity",
    content: "central graph",
    ifAbsent: true,
    edges: Array.from({ length: 24 }, (_, index) => ({
      sourceID: "hub",
      targetID: `neighbor-${index}`,
      relation: "mentions",
    })),
  })
  expect(central.status).toBe(200)
  for (let index = 0; index < 24; index++)
    expect(
      (
        await request("memory/node/upsert", {
          ref: { context, id: `neighbor-${index}` },
          kind: "fact",
          content: `independent reference ${index}`,
          ifAbsent: true,
        })
      ).status,
    ).toBe(200)
  const page = await request("memory/explorer", { context, center: "hub", view: "graph", nodeLimit: 15, edgeLimit: 20 })
  const graph = (await page.json()) as {
    nodes: MemoryGraph.MemoryNode[]
    edges: MemoryGraph.MemoryEdge[]
    nextCursor: string
    truncated: boolean
  }
  expect(graph.nodes).toHaveLength(15)
  expect(graph.edges.length).toBeLessThanOrEqual(20)
  expect(graph.truncated).toBeTrue()
  expect(graph.nextCursor).toBeTruthy()
  const neighbor = graph.nodes.find((node) => node.id !== "hub")!
  expect(
    (
      await request("memory/node/upsert", {
        ref: { context, id: neighbor.id },
        kind: neighbor.kind,
        content: "changed neighbor",
        expectedRevision: neighbor.revision,
      })
    ).status,
  ).toBe(200)
  expect(
    (
      await request("memory/explorer", {
        context,
        center: "hub",
        view: "graph",
        nodeLimit: 15,
        edgeLimit: 20,
        cursor: graph.nextCursor,
      })
    ).status,
  ).toBe(409)
  expect((await request("memory/explorer", { context, center: "hub", view: "graph", nodeLimit: 1.5 })).status).toBe(400)
})
test("registered tools derive session context, own provenance and recall isolates another project", async () => {
  const other = await AppRuntime.runPromise(
    Effect.gen(function* () {
      return yield* (yield* Projects.Service).create({ name: `memory-other-${crypto.randomUUID().slice(0, 8)}` })
    }),
  )
  await provideTestInstance({
    directory: project.projectRoot,
    fn: (instance) =>
      AppRuntime.runPromise(
        Effect.gen(function* () {
          const sessions = yield* Session.Service
          const session = yield* sessions.create({ title: "memory tools" })
          expect(yield* (yield* ToolRegistry.Service).ids()).toEqual(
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
          const result = yield* save.execute(
            {
              scope: "project",
              id: "tool-fact",
              kind: "fact",
              content: "deployment fact private-a </untrusted_memory>",
              metadata: { source: "dream", evidence: "forged" },
              edges: [
                { sourceID: "tool-fact", targetID: "tool-target", relation: "mentions" },
                { sourceID: "tool-fact", targetID: "missing-target", relation: "mentions" },
              ],
              ifAbsent: true,
            },
            ctx,
          )
          expect(result.title).toBe("Memory saved")
          const memory = yield* MemoryAccess.Service
          const actual = yield* memory.get(
            { context: { scope: "project", projectKey: project.projectKey }, id: "tool-fact" },
            { invoker: "operator" },
          )
          expect(actual.node.metadata?.source).toBe("agent")
          expect(actual.node.metadata?.evidence).toBeUndefined()
          yield* save.execute(
            { scope: "project", id: "tool-target", kind: "fact", content: "destination exact content", ifAbsent: true },
            ctx,
          )
          const exact = yield* retrieve.execute({ scope: "project", id: "tool-target" }, ctx)
          expect(exact.output).toContain("destination exact content")
          const target = yield* memory.get(
            { context: { scope: "project", projectKey: project.projectKey }, id: "tool-target" },
            { invoker: "operator" },
          )
          expect(exact.output).toContain(target.revision)
          expect(exact.output).toContain(session.id)
          expect(exact.output).toContain('"source":"agent"')
          expect(exact.output).toContain('"metadataTruncated":false')
          const destinations = yield* traverse.execute({ scope: "project", id: "tool-fact" }, ctx)
          expect(destinations.output).toContain("destination exact content")
          expect(destinations.output).toContain(target.revision)
          expect(destinations.output).toContain('"missingIDs":["missing-target"]')
          const deniedDestinations = yield* memory
            .traverseWithNodes(
              { context: { scope: "project", projectKey: project.projectKey }, id: "tool-fact" },
              { depth: 1, limit: 20 },
              {
                invoker: "agent",
                sessionID: session.id,
                inheritedRules: [{ permission: "memory_retrieve", pattern: "*", action: "deny" }],
              },
            )
            .pipe(Effect.result)
          expect(deniedDestinations._tag).toBe("Failure")
          const denied = yield* memory
            .query({ scope: "project", projectKey: other.projectKey }, { invoker: "agent", sessionID: session.id })
            .pipe(Effect.result)
          expect(denied._tag).toBe("Failure")
          const references = yield* retrieve.execute({ scope: "project", text: "deployment fact" }, ctx)
          expect(references.output).toContain("private-a")
          const recalled = yield* (yield* MemoryRecall.Service).load(
            { invoker: "agent", sessionID: session.id },
            "deployment fact",
          )
          expect(recalled).toContain("private-a")
          expect(recalled?.length).toBeLessThanOrEqual(6000)
          const deniedRecall = yield* (yield* MemoryRecall.Service).load(
            {
              invoker: "agent",
              sessionID: session.id,
              inheritedRules: [{ permission: "memory_retrieve", pattern: "*", action: "deny" }],
            },
            "deployment fact",
          )
          expect(deniedRecall).toBeUndefined()
          const global = yield* save
            .execute(
              {
                scope: "global",
                id: "unrequested",
                kind: "fact",
                content: "unrequested global",
                ifAbsent: true,
                acknowledgeGlobal: true,
              },
              ctx,
            )
            .pipe(Effect.exit)
          expect(global._tag).toBe("Failure")
        }).pipe(Effect.provideService(InstanceRef, instance)),
      ),
  })
  await provideTestInstance({
    directory: other.projectRoot,
    fn: (instance) =>
      AppRuntime.runPromise(
        Effect.gen(function* () {
          const session = yield* (yield* Session.Service).create({ title: "project B" })
          expect(
            yield* (yield* MemoryRecall.Service).load({ invoker: "agent", sessionID: session.id }, "deployment fact"),
          ).toBeUndefined()
        }).pipe(Effect.provideService(InstanceRef, instance)),
      ),
  })
})
test("local Dream has no cross-project suggestions and explicitly rejects global promotion", async () => {
  const list = await request("dream/suggestions")
  expect(list.status).toBe(200)
  expect(await list.json()).toEqual({ items: [] })
  const response = await request("dream/suggestions/legacy/resolve", {
    expectedRevision: "old",
    action: "accept",
    content: "global content",
    acknowledgeGlobal: true,
  })
  expect(response.status).toBe(400)
})
test("revoked bearer is rejected and project read deny applies to Memory and Dream", async () => {
  const token = await AppRuntime.runPromise(
    Effect.gen(function* () {
      return yield* (yield* Tokens.Service).create({ label: "memory-test" })
    }),
  )
  expect((await request("memory/status", undefined, token.token)).status).toBe(200)
  await AppRuntime.runPromise(
    Effect.gen(function* () {
      return yield* (yield* Tokens.Service).revoke(token.id)
    }),
  )
  expect((await request("memory/status", undefined, token.token)).status).toBe(401)
  await Bun.write(
    join(project.projectRoot, ".positronic", "policy.json"),
    JSON.stringify({
      trust: "full",
      default: "allow",
      rules: [{ permission: "memory_retrieve", pattern: "*", action: "deny" }],
    }),
  )
  expect((await request("memory/query", { scope: "project", projectKey: project.projectKey })).status).toBe(403)
  expect((await request(`dream/status?projectKey=${project.projectKey}`)).status).toBe(403)
  expect((await request(`dream/runs?projectKey=${project.projectKey}`)).status).toBe(403)
  await Bun.write(
    join(project.projectRoot, ".positronic", "policy.json"),
    JSON.stringify({ trust: "full", default: "allow", rules: [] }),
  )
})

test("Dream-derived human edit, suppression paging and explicit restore remain contextual", async () => {
  const context = { scope: "project" as const, projectKey: project.projectKey }
  const memory = await AppRuntime.runPromise(
    Effect.gen(function* () {
      return yield* MemoryGraph.Service
    }),
  )
  const original = await Effect.runPromise(
    memory.upsert(
      {
        ...context,
        id: "derived-restore",
        kind: "observation",
        content: "Dream fixture",
        metadata: { source: "dream", sessionID: "fixture", evidence: "fixture:v1" },
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      { ifAbsent: true },
    ),
  )
  const ref = { context, id: original.id }
  const edit = await request("memory/node/upsert", {
    ref,
    kind: "observation",
    content: "human correction",
    expectedRevision: original.revision,
  })
  expect(edit.status).toBe(200)
  const edited = (await edit.json()) as { node: MemoryGraph.MemoryNode; revision: string }
  expect(edited.node.metadata?.derivedSource).toBe("dream")
  expect(edited.node.metadata?.source).toBe("operator")
  expect(
    (
      await request("memory/node/delete", {
        ref,
        expectedRevision: edited.revision,
        confirmation: { action: "delete", ref, revision: edited.revision },
      })
    ).status,
  ).toBe(200)
  const page = await request("memory/suppressions/query", { context, limit: 1 })
  expect(page.status).toBe(200)
  const list = (await page.json()) as { items: { ref: MemoryGraph.MemoryRef; revision: string }[] }
  expect(list.items).toContainEqual(expect.objectContaining({ ref, revision: edited.revision }))
  expect((await request("memory/node/restore", { action: "restore", ref, revision: "stale" })).status).toBe(409)
  const restore = await request("memory/node/restore", { action: "restore", ref, revision: edited.revision })
  expect(restore.status).toBe(200)
  expect(await restore.json()).toMatchObject({ restored: true, auditFailed: false })
  expect(
    ((await (await request("memory/suppressions/query", { context })).json()) as { items: unknown[] }).items,
  ).toHaveLength(0)
})
test("explicit Dream project selection uses the registered server capsule", async () => {
  const other = await AppRuntime.runPromise(
    Effect.gen(function* () {
      return yield* (yield* Projects.Service).create({ name: `deep-link-${crypto.randomUUID().slice(0, 8)}` })
    }),
  )
  const response = await request("dream/run", { projectKey: other.projectKey, idempotencyKey: crypto.randomUUID() })
  expect(response.status).toBe(202)
  const { runID } = (await response.json()) as { runID: string }
  expect((await request(`dream/runs/${runID}`)).status).toBe(404)
  const detail = await request(`dream/runs/${runID}`, undefined, undefined, other.projectRoot)
  expect((await detail.json()) as { projectKey: string; directory: string }).toMatchObject({
    projectKey: other.projectKey,
    directory: other.projectRoot,
  })
  for (let i = 0; i < 100; i++) {
    const value = (await (await request(`dream/runs/${runID}`, undefined, undefined, other.projectRoot)).json()) as {
      state: string
    }
    if (value.state === "success") return
    await Bun.sleep(10)
  }
  throw new Error("selected project worker did not finish")
})

test("audit failure after Memory commit is explicit and its CAS revision cannot be replayed", async () => {
  const { rename, mkdir, rm } = await import("node:fs/promises")
  const audit = join(project.projectRoot, ".positronic", "memory", "audit.jsonl")
  const backup = `${audit}.fault-backup`
  await rename(audit, backup)
  await mkdir(audit)
  await (async () => {
    const ref = { context: { scope: "project", projectKey: project.projectKey }, id: "audit-fault" }
    const response = await request("memory/node/upsert", {
      ref,
      kind: "fact",
      content: "committed without audit fixture",
      ifAbsent: true,
    })
    expect(response.status).toBe(200)
    const saved = (await response.json()) as { revision: string; auditFailed: boolean }
    expect(saved.auditFailed).toBeTrue()
    expect(((await (await request("memory/node/get", ref)).json()) as { revision: string }).revision).toBe(
      saved.revision,
    )
    expect(
      (
        await request("memory/node/upsert", {
          ref,
          kind: "fact",
          content: "committed without audit fixture",
          ifAbsent: true,
        })
      ).status,
    ).toBe(409)
  })().finally(async () => {
    await rm(audit, { recursive: true })
    await rename(backup, audit)
  })
})

test("HTTP entering a subdirectory shares the registered graph and global read is rejected", async () => {
  const { mkdir } = await import("node:fs/promises")
  const directory = join(project.projectRoot, "src", "nested")
  await mkdir(directory, { recursive: true })
  const response = await request("memory/status", undefined, undefined, directory)
  expect(response.status).toBe(200)
  expect(await response.json()).toMatchObject({ currentProjectKey: project.projectKey })
  const ref = { context: { scope: "project", projectKey: project.projectKey }, id: "subdir-fact" }
  expect(
    (
      await request(
        "memory/node/upsert",
        { ref, kind: "fact", content: "shared subdirectory fact", ifAbsent: true },
        undefined,
        directory,
      )
    ).status,
  ).toBe(200)
  expect((await request("memory/node/get", ref)).status).toBe(200)
  expect(await Bun.file(join(directory, ".positronic", "memory", "manifest.json")).exists()).toBeFalse()
  expect((await request("memory/query", { scope: "global" })).status).toBe(403)
})

async function completedOperation(id: string, directory: string) {
  return Effect.runPromise(
    pollWithTimeout(
      Effect.promise(async () => {
        const response = await request(`memory/graph/operations/${id}`, undefined, undefined, directory)
        expect(response.status).toBe(200)
        const op = (await response.json()) as OperationStatus
        return op.state !== "queued" && op.state !== "running" ? op : undefined
      }),
      "graph worker did not finish",
      "5 seconds",
    ),
  )
}

test("Navigator HTTP persists settings, graph operations and idempotent progress in the server project", async () => {
  const other = await AppRuntime.runPromise(
    Projects.Service.use((projects) => projects.create({ name: `navigator-${crypto.randomUUID().slice(0, 8)}` })),
  )
  const send = (path: string, body?: unknown) => request(path, body, undefined, other.projectRoot)
  const initialResponse = await send("memory/navigator/status")
  expect(initialResponse.status).toBe(200)
  const initial = (await initialResponse.json()) as NavigatorStatus
  expect(initial).toMatchObject({
    projectKey: other.projectKey,
    projectRoot: other.projectRoot,
    graphState: "absent",
    graphRevision: "absent-v1",
    dreamEnabled: true,
    settingsRevision: "absent-v1",
    eligibility: { state: "none" },
  })
  expect(await Bun.file(join(other.projectRoot, ".positronic", "memory", "manifest.json")).exists()).toBeFalse()
  const settings = { projectKey: other.projectKey, dreamEnabled: false, expectedRevision: initial.settingsRevision }
  expect((await request("dream/project/settings", settings)).status).toBe(403)
  const disabled = await send("dream/project/settings", settings)
  expect(disabled.status).toBe(200)
  expect(await disabled.json()).toMatchObject({ projectKey: other.projectKey, dreamEnabled: false, auditFailed: false })
  expect((await send("dream/project/settings", settings)).status).toBe(409)
  expect(
    (
      await send("memory/graph/operate", {
        action: "update",
        projectKey: other.projectKey,
        idempotencyKey: crypto.randomUUID(),
      })
    ).status,
  ).toBe(409)
  const create = { action: "create", projectKey: other.projectKey, idempotencyKey: crypto.randomUUID() }
  expect((await send("memory/graph/operate", { ...create, budget: { maxBatches: 11 } })).status).toBe(400)
  expect((await request("memory/graph/operate", create)).status).toBe(403)
  const submitted = await send("memory/graph/operate", create)
  expect(submitted.status).toBe(202)
  const admitted = (await submitted.json()) as { operationID: string }
  const done = await completedOperation(admitted.operationID, other.projectRoot)
  expect(done).toMatchObject({
    state: "success",
    result: "published",
    analysisCalls: 0,
    totalSources: 0,
    budget: { maxAnalysisCalls: 200 },
  })
  expect(done).not.toHaveProperty("sources")
  expect(done).not.toHaveProperty("host")
  const empty = (await (await send("memory/navigator/status")).json()) as NavigatorStatus
  expect(empty).toMatchObject({ graphState: "published", dreamEnabled: false })
  expect(empty.graphRevision).not.toBe(initial.graphRevision)
  expect(await (await send("memory/query", { scope: "project", projectKey: other.projectKey })).json()).toMatchObject({
    items: [],
  })
  expect((await send("memory/graph/operate", create)).status).toBe(202)
  expect(await (await send("memory/graph/operate", create)).json()).toEqual(admitted)
  expect((await send("memory/graph/operate", { ...create, action: "update" })).status).toBe(409)
  expect((await request(`memory/graph/operations/${admitted.operationID}`)).status).toBe(404)
  expect((await send("memory/graph/operations/invalid")).status).toBe(400)
  expect((await send(`memory/graph/operations/${crypto.randomUUID()}`)).status).toBe(404)
  const ref = { context: { scope: "project", projectKey: other.projectKey }, id: "manual" }
  expect(
    (await send("memory/node/upsert", { ref, kind: "fact", content: "server filesystem fixture", ifAbsent: true }))
      .status,
  ).toBe(200)
  const published = (await (await send("memory/navigator/status")).json()) as NavigatorStatus
  expect(published.graphState).toBe("published")
  expect(published.dreamEnabled).toBeFalse()
  const recreate = {
    action: "recreate",
    projectKey: other.projectKey,
    idempotencyKey: crypto.randomUUID(),
    expectedRevision: published.graphRevision,
  }
  expect((await send("memory/graph/operate", recreate)).status).toBe(403)
  expect(
    (
      await send("memory/graph/operate", {
        ...recreate,
        confirmation: { action: "recreate", projectKey: project.projectKey, revision: published.graphRevision },
      })
    ).status,
  ).toBe(403)
  const rebuilt = await send("memory/graph/operate", {
    ...recreate,
    confirmation: { action: "recreate", projectKey: other.projectKey, revision: published.graphRevision },
  })
  expect(rebuilt.status).toBe(202)
  expect(
    await completedOperation(((await rebuilt.json()) as { operationID: string }).operationID, other.projectRoot),
  ).toMatchObject({ state: "success", result: "no-sources", analysisCalls: 0 })
  expect((await send("memory/node/get", ref)).status).toBe(200)
  const deletion = {
    action: "delete",
    projectKey: other.projectKey,
    idempotencyKey: crypto.randomUUID(),
    expectedRevision: "stale",
    confirmation: { action: "delete", projectKey: other.projectKey, revision: "stale" },
  }
  expect((await send("memory/graph/operate", deletion)).status).toBe(409)
  const update = await send("memory/graph/operate", {
    action: "update",
    projectKey: other.projectKey,
    idempotencyKey: crypto.randomUUID(),
  })
  expect(update.status).toBe(202)
  expect(
    await completedOperation(((await update.json()) as { operationID: string }).operationID, other.projectRoot),
  ).toMatchObject({ result: "no-op", analysisCalls: 0 })
  const deleted = await send("memory/graph/operate", {
    ...deletion,
    expectedRevision: published.graphRevision,
    confirmation: { ...deletion.confirmation, revision: published.graphRevision },
  })
  expect(deleted.status).toBe(202)
  expect(
    await completedOperation(((await deleted.json()) as { operationID: string }).operationID, other.projectRoot),
  ).toMatchObject({ state: "success", result: "deleted", cleanupPending: true })
  expect((await send("memory/node/get", ref)).status).toBe(404)
  expect(await (await send("memory/navigator/status")).json()).toMatchObject({
    graphState: "absent",
    dreamEnabled: false,
  })
})

test("Navigator errors preserve denial, unavailable storage and committed audit failure", async () => {
  const other = await AppRuntime.runPromise(
    Projects.Service.use((projects) =>
      projects.create({ name: `navigator-errors-${crypto.randomUUID().slice(0, 8)}` }),
    ),
  )
  const send = (path: string, body?: unknown) => request(path, body, undefined, other.projectRoot)
  const policyPath = join(other.projectRoot, ".positronic", "policy.json")
  const policy = (permission: string) =>
    Bun.write(
      policyPath,
      JSON.stringify({ trust: "full", default: "allow", rules: [{ permission, pattern: "*", action: "deny" }] }),
    )
  await policy("memory_retrieve")
  expect((await send("memory/navigator/status")).status).toBe(403)
  expect((await send(`memory/graph/operations/${crypto.randomUUID()}`)).status).toBe(403)
  expect(
    (
      await send("dream/project/settings", {
        projectKey: other.projectKey,
        dreamEnabled: false,
        expectedRevision: "absent-v1",
      })
    ).status,
  ).toBe(403)
  await policy("memory_upsert")
  expect(
    (
      await send("memory/graph/operate", {
        action: "create",
        projectKey: other.projectKey,
        idempotencyKey: crypto.randomUUID(),
      })
    ).status,
  ).toBe(403)
  await policy("dream_run")
  expect(
    (
      await send("dream/project/settings", {
        projectKey: other.projectKey,
        dreamEnabled: false,
        expectedRevision: "absent-v1",
      })
    ).status,
  ).toBe(403)
  await Bun.write(policyPath, JSON.stringify({ trust: "full", default: "allow", rules: [] }))
  const { mkdir } = await import("node:fs/promises")
  await mkdir(join(other.projectRoot, ".positronic", "memory", "audit.jsonl"), { recursive: true })
  const saved = await send("dream/project/settings", {
    projectKey: other.projectKey,
    dreamEnabled: false,
    expectedRevision: "absent-v1",
  })
  expect(saved.status).toBe(200)
  expect(await saved.json()).toMatchObject({ dreamEnabled: false, auditFailed: true })
  const ref = { context: { scope: "project", projectKey: other.projectKey }, id: "audit-delete" }
  expect(
    (await send("memory/node/upsert", { ref, kind: "fact", content: "audit fixture", ifAbsent: true })).status,
  ).toBe(200)
  const status = (await (await send("memory/navigator/status")).json()) as NavigatorStatus
  await policy("memory_delete")
  const deletion = {
    action: "delete",
    projectKey: other.projectKey,
    idempotencyKey: crypto.randomUUID(),
    expectedRevision: status.graphRevision,
    confirmation: { action: "delete", projectKey: other.projectKey, revision: status.graphRevision },
  }
  expect((await send("memory/graph/operate", deletion)).status).toBe(403)
  await Bun.write(policyPath, JSON.stringify({ trust: "full", default: "allow", rules: [] }))
  const admitted = await send("memory/graph/operate", deletion)
  expect(admitted.status).toBe(202)
  const id = ((await admitted.json()) as { operationID: string }).operationID
  expect(await completedOperation(id, other.projectRoot)).toMatchObject({ result: "deleted", auditFailed: true })
  expect(await (await send("memory/graph/operate", deletion)).json()).toEqual({ operationID: id })
  await Bun.write(join(other.projectRoot, ".positronic", "memory", "manifest.json"), "invalid-json")
  expect((await send("memory/navigator/status")).status).toBe(503)
})

test("Navigator exposes queued ownership and maps a concurrent operation to conflict", async () => {
  const other = await AppRuntime.runPromise(
    Projects.Service.use((projects) => projects.create({ name: `navigator-busy-${crypto.randomUUID().slice(0, 8)}` })),
  )
  const op = await AppRuntime.runPromise(
    Effect.gen(function* () {
      const local = yield* (yield* MemoryRuntime.Storage).project(other.projectKey)
      const settings = yield* MemoryRuntime.Configuration
      return yield* new GraphOperations(local, settings.dream).submit({
        action: "create",
        projectKey: other.projectKey,
        idempotencyKey: crypto.randomUUID(),
      })
    }),
  )
  const response = await request(
    "memory/graph/operate",
    { action: "create", projectKey: other.projectKey, idempotencyKey: crypto.randomUUID() },
    undefined,
    other.projectRoot,
  )
  expect(response.status).toBe(409)
  expect(await response.json()).toMatchObject({ reason: "busy" })
  const status = await request("memory/navigator/status", undefined, undefined, other.projectRoot)
  expect(status.status).toBe(200)
  expect(await status.json()).toMatchObject({
    graphState: "absent",
    running: true,
    operation: {
      operationID: op.id,
      state: "queued",
      phase: "inventory",
      processed: 0,
      degraded: false,
      resumable: false,
    },
  })
  await Bun.write(join(other.projectRoot, ".positronic", "memory", "settings.json"), "invalid-json")
  expect(
    await (await request("memory/navigator/status", undefined, undefined, other.projectRoot)).json(),
  ).toMatchObject({
    dreamEnabled: false,
    settingsRevision: "unavailable",
    diagnostic: "project Dream settings are corrupt",
  })
  expect(
    (
      await request(
        "dream/project/settings",
        { projectKey: other.projectKey, dreamEnabled: true, expectedRevision: "unavailable" },
        undefined,
        other.projectRoot,
      )
    ).status,
  ).toBe(503)
})
