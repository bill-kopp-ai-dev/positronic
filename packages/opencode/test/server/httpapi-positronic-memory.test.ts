import { Tool } from "../../src/tool/tool"
import { MessageID } from "../../src/session/schema"
import { afterAll, beforeAll, expect, test } from "bun:test"
import { join } from "node:path"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { Effect } from "effect"
import { Projects } from "@positronic/projects"
import { MemoryEvidence } from "@positronic/memory-graphify"
import { Tokens } from "@positronic/global-agent"
import { createOpencodeClient } from "@opencode-ai/sdk/v2"
import { Server } from "../../src/server/server"
import { AppRuntime } from "../../src/effect/app-runtime"
import { disposeAllInstances, provideTestInstance } from "../fixture/fixture"
import { InstanceRef } from "../../src/effect/instance-ref"
import { Session } from "../../src/session/session"
import { MemoryRecall } from "../../src/positronic/memory/recall"
import { MemoryAccess } from "../../src/positronic/memory/access"
import { MemoryContracts } from "../../src/positronic/memory/contracts"
import { MemoryRuntime } from "../../src/positronic/memory/runtime"
import { memorySnapshot, seedLegacyMemory } from "../fixture/memory-legacy"
import { entry, principal } from "../../../positronic-memory-graphify/test/fixture/global-corpus"
import { createWorkerFetch } from "../../src/cli/tui/fetch"
import { memoryApi } from "../../../tui/src/feature-plugins/positronic/memory/api"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { pollWithTimeout } from "../lib/effect"

let listener: Awaited<ReturnType<typeof Server.listen>>
let a: Projects.ProjectSummary
let b: Projects.ProjectSummary
let beforeA: Awaited<ReturnType<typeof memorySnapshot>>
let beforeB: Awaited<ReturnType<typeof memorySnapshot>>
let saved: Awaited<ReturnType<typeof save>>
const backend = process.env.POSITRONIC_MEMORY_TEST_BACKEND === "sqlite" ? "sqlite" : "graphify"
const actor = { invoker: "operator" as const }
const context = { scope: "global" as const }
async function request(path: string, body?: unknown, token?: string, directory = process.env.POSITRONIC_HOME!) {
  return fetch(new URL(`/experimental/positronic/${path}`, listener.url), {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "x-opencode-directory": directory,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
}
function save(key: string, directory: string, content = `deploy ${key}`) {
  return provideTestInstance({
    directory,
    fn: (instance) =>
      AppRuntime.runPromise(
        MemoryAccess.Service.use((memory) =>
          memory.upsert(
            { version: 3, target: "global", key, originScope: "project", kind: "fact", content, ifAbsent: true },
            actor,
          ),
        ).pipe(Effect.provideService(InstanceRef, instance)),
      ),
  })
}
beforeAll(async () => {
  await Bun.write(
    join(process.env.XDG_CONFIG_HOME!, "opencode", "opencode.json"),
    JSON.stringify({
      experimental: {
        positronic: { memory: { backend, dream: { enabled: false }, recall: { enabled: true, timeout_ms: 2000 } } },
      },
    }),
  )
  const projects = await AppRuntime.runPromise(Projects.Service)
  a = await AppRuntime.runPromise(projects.create({ name: `memory-a-${crypto.randomUUID().slice(0, 8)}` }))
  b = await AppRuntime.runPromise(projects.create({ name: `memory-b-${crypto.randomUUID().slice(0, 8)}` }))
  beforeA = await memorySnapshot((await seedLegacyMemory(a.projectRoot, backend)).root)
  beforeB = await memorySnapshot((await seedLegacyMemory(b.projectRoot, backend)).root)
  listener = await Server.listen({ hostname: "127.0.0.1", port: 0 })
})
afterAll(async () => {
  expect(await memorySnapshot(join(a.projectRoot, ".positronic", "memory"))).toEqual(beforeA)
  expect(await memorySnapshot(join(b.projectRoot, ".positronic", "memory"))).toEqual(beforeB)
  await listener?.stop(true)
  await disposeAllInstances()
})
test("global status opens without a capsule and create publishes empty graph through the global protocol", async () => {
  const response = await request("memory/navigator/status")
  expect(response.status).toBe(200)
  const status = await response.json()
  expect(status).toMatchObject({ version: 3, target: "global", graphState: "absent", dreamEnabled: false })
  const created = await request("memory/graph/operate", {
    version: 3,
    target: "global",
    action: "create",
    idempotencyKey: "initial-global-create",
    expectedRevision: status.graphRevision,
    sourceFingerprint: status.sourceFingerprint,
    budget: status.budget,
  })
  expect(created.status).toBe(202)
  const { operationID } = await created.json()
  const complete = await AppRuntime.runPromise(
    pollWithTimeout(
      Effect.tryPromise({
        try: async () => {
          const value = await (await request(`memory/graph/operations/${operationID}`)).json()
          return value.state === "success" ? value : undefined
        },
        catch: (error) => error,
      }),
      "global operation did not publish",
      10000,
    ),
  )
  expect(complete).toMatchObject({ target: "global", result: "published", totalSources: 0 })
  const authority = await AppRuntime.runPromise(MemoryRuntime.Storage)
  const storage = await Effect.runPromise(authority.global())
  expect(storage.root).toBe(join(process.env.POSITRONIC_HOME!, "memory"))
  saved = await save("active-A", a.projectRoot)
  await save("outside-B", b.projectRoot)
  const grant = { ...principal([a.projectKey, b.projectKey]), administrative: true }
  await Effect.runPromise(
    storage.mutate((lease) =>
      Effect.all(
        [
          lease.memory.commit(entry(a.projectKey, "shared-a", "deploy authorized A"), grant),
          lease.memory.commit(entry(b.projectKey, "shared-b", "deploy SECRET-B"), grant),
        ],
        { concurrency: 1 },
      ),
    ),
  )
})
test("old mutation contracts are refused and SDK/TUI transport query the same server graph from multiple directories", async () => {
  for (const [path, body] of [
    ["memory/graph/operate", { action: "delete", projectKey: a.projectKey, idempotencyKey: "old-delete" }],
    [
      "memory/node/upsert",
      {
        ref: { context: { scope: "project", projectKey: a.projectKey }, id: "old" },
        kind: "fact",
        content: "old",
        ifAbsent: true,
      },
    ],
    [
      "memory/node/delete",
      {
        ref: { context, id: saved.node.id },
        expectedRevision: saved.revision,
        confirmation: { action: "delete", ref: { context, id: saved.node.id }, revision: saved.revision },
      },
    ],
    ["dream/global/settings", { projectKey: a.projectKey, dreamEnabled: true, expectedRevision: "absent-global-v2" }],
    ["dream/run", { projectKey: a.projectKey, idempotencyKey: "old-dream" }],
  ] as const)
    expect((await request(path, body)).status).toBe(400)
  expect((await request("dream/project/settings", { projectKey: a.projectKey, dreamEnabled: true })).status).toBe(400)
  const client = createOpencodeClient({ baseUrl: listener.url.toString(), directory: b.projectRoot })
  const result = await client.experimental.positronic.memory.query({
    scope: "global",
    filter: { projectKeys: [a.projectKey] },
  })
  expect(result.data?.items.some((item) => item.node.id === saved.node.id)).toBeTrue()
  const worker = createWorkerFetch({
    async call(_method, input) {
      const incoming = new Request(input.url, { method: input.method, headers: input.headers, body: input.body })
      const response = await Server.Default().app.fetch(incoming)
      return {
        status: response.status,
        headers: Object.fromEntries(response.headers.entries()),
        body: await response.text(),
      }
    },
  })
  const api = {
    request: (path: string, init?: RequestInit) => worker(new Request(new URL(path, listener.url), init)),
  } as TuiPluginApi
  expect((await memoryApi.navigator(api)).target).toBe("global")
  expect((await memoryApi.graph(api, context)).nodes.length).toBeGreaterThan(0)
})
test("Policy denies B before projection, counts, search, traversal and recall; filter/principal spoofing cannot grant access", async () => {
  const path = join(b.projectRoot, ".positronic", "policy.json")
  const previous = await Bun.file(path).text()
  await Bun.write(
    path,
    JSON.stringify({
      schemaVersion: 1,
      rules: [
        { permission: "memory_*", pattern: "*", action: "deny" },
        { permission: "dream_run", pattern: "*", action: "deny" },
      ],
    }),
  )
  try {
    expect(
      (await request("memory/query", { scope: "global", principal: { read: { projectKeys: [b.projectKey] } } })).status,
    ).toBe(400)
    const query = await request("memory/query", { scope: "global" })
    expect(query.status).toBe(200)
    const page = await query.json()
    expect(JSON.stringify(page)).not.toContain("SECRET-B")
    expect(page.authorizedTotal).toBe(2)
    const filtered = await (
      await request("memory/query", { scope: "global", filter: { projectKeys: [b.projectKey] } })
    ).json()
    expect(filtered.items).toEqual([])
    expect(filtered.filteredTotal).toBe(0)
    const search = await (await request("memory/query", { scope: "global", filter: { text: "SECRET-B" } })).json()
    expect(search.items).toEqual([])
    const first = await (await request("memory/query", { scope: "global", filter: { limit: 1 } })).json()
    expect(first.truncated).toBeTrue()
    expect(first.nextCursor).toBeDefined()
    const next = await (
      await request("memory/query", { scope: "global", filter: { limit: 1, cursor: first.nextCursor } })
    ).json()
    expect(next.items).toHaveLength(1)
    expect(next.truncated).toBeFalse()
    await provideTestInstance({
      directory: a.projectRoot,
      fn: (instance) =>
        AppRuntime.runPromise(
          Effect.gen(function* () {
            const sessions = yield* Session.Service
            const session = yield* sessions.create({ title: "contextual recall" })
            const recall = yield* MemoryRecall.Service
            const reference = yield* recall.load(
              { invoker: "agent", sessionID: session.id, directory: a.projectRoot },
              "deploy",
            )
            expect(reference).toContain("active-A")
            expect(reference).not.toContain("SECRET-B")
            expect(reference).not.toContain("outside-B")
          }).pipe(Effect.provideService(InstanceRef, instance)),
        ),
    })
    const status = await (await request("memory/navigator/status")).json()
    expect(status.viewFilters.projectKeys).toContain(a.projectKey)
    expect(status.viewFilters.projectKeys).not.toContain(b.projectKey)
    expect(status.sourceSelection == null).toBeTrue()
    const forbidden = await request("memory/graph/operate", {
      version: 3,
      target: "global",
      action: "delete",
      idempotencyKey: "limited-delete",
      expectedRevision: status.graphRevision,
      sourceFingerprint: status.sourceFingerprint,
      budget: status.budget,
      confirmation: { action: "delete", revision: status.graphRevision, acknowledgement: "DELETE GLOBAL MEMORY" },
    })
    expect(forbidden.status).toBe(403)
    expect((await forbidden.json()).code).toBe("permission-insufficient")
    await Bun.write(path, previous)
    const revokedCursor = await request("memory/query", {
      scope: "global",
      filter: { limit: 1, cursor: first.nextCursor },
    })
    expect(revokedCursor.status).toBe(409)
    expect((await revokedCursor.json()).code).toBe("cursor-invalidated")
  } finally {
    await Bun.write(path, previous)
  }
})
test("manual evidence CAS, selective retraction/restore and settings CAS survive project changes", async () => {
  const read = await (await request("memory/node/get", { context, id: saved.node.id }, undefined, b.projectRoot)).json()
  expect(read.node.content).toBe("deploy active-A")
  const changed = await request(
    "memory/node/upsert",
    {
      version: 3,
      target: "global",
      key: "active-A",
      originScope: "project",
      kind: "fact",
      content: "deploy updated-A",
      expectedRevision: saved.evidenceRevision,
    },
    undefined,
    a.projectRoot,
  )
  expect(changed.status).toBe(200)
  const updated = await changed.json()
  const stale = await request(
    "memory/node/upsert",
    {
      version: 3,
      target: "global",
      key: "active-A",
      originScope: "project",
      kind: "fact",
      content: "stale",
      expectedRevision: saved.evidenceRevision,
    },
    undefined,
    a.projectRoot,
  )
  expect(stale.status).toBe(409)
  expect((await stale.json()).code).toBe("revision-changed")
  const evidenceID = updated.node.contributions[0].evidence.id
  const confirmation = {
    version: 3,
    target: "global",
    action: "delete",
    evidenceID,
    revision: updated.evidenceRevision,
  }
  expect(
    (
      await request("memory/node/delete", {
        version: 3,
        target: "global",
        evidenceID,
        expectedRevision: confirmation.revision,
        confirmation,
      })
    ).status,
  ).toBe(200)
  expect((await request("memory/node/get", { context, id: saved.node.id })).status).toBe(404)
  const suppressions = await (await request("memory/suppressions/query", { context })).json()
  const suppressed = suppressions.items.find((item: MemoryEvidence.Evidence) => item.id === evidenceID)
  expect(suppressed).toBeDefined()
  expect(
    (await request("memory/node/restore", { ...confirmation, action: "restore", revision: suppressed.revision }))
      .status,
  ).toBe(200)
  const status = await (await request("memory/navigator/status")).json()
  const toggled = await request("dream/global/settings", {
    version: 3,
    target: "global",
    dreamEnabled: false,
    expectedRevision: status.settingsRevision,
  })
  expect(toggled.status).toBe(200)
  expect(
    (
      await request("dream/global/settings", {
        version: 3,
        target: "global",
        dreamEnabled: true,
        expectedRevision: status.settingsRevision,
      })
    ).status,
  ).toBe(409)
  const tokenService = await AppRuntime.runPromise(Tokens.Service)
  const token = await Effect.runPromise(tokenService.create({ label: "memory-mg4" }))
  expect((await request("memory/navigator/status", undefined, token.token)).status).toBe(200)
  await Effect.runPromise(tokenService.revoke(token.id))
  expect((await request("memory/navigator/status", undefined, token.token)).status).toBe(401)
})

test("registered legacy tools use global contracts and preserve server session provenance", async () => {
  await provideTestInstance({
    directory: a.projectRoot,
    fn: (instance) =>
      AppRuntime.runPromise(
        Effect.gen(function* () {
          const { MemoryRetrieveTool, MemoryUpsertTool, MemoryTraverseTool } = yield* Effect.promise(
            () => import("../../src/tool/memory"),
          )
          const sessions = yield* Session.Service
          const session = yield* sessions.create({ title: "global memory tool" })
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
          const written = yield* save.execute(
            {
              version: 3,
              target: "global",
              key: "tool-note",
              originScope: "project",
              kind: "fact",
              content: "deploy from actual session",
              ifAbsent: true,
            },
            ctx,
          )
          const details = JSON.parse(written.output)
          expect(details.ref.context).toEqual(context)
          const exact = yield* retrieve.execute({ scope: "global", id: details.ref.id }, ctx)
          expect(exact.output).toContain("deploy from actual session")
          expect(exact.output).toContain(session.id)
          expect(exact.output).toContain(a.projectKey)
          const relations = yield* traverse.execute({ scope: "global", id: details.ref.id }, ctx)
          expect(relations.output).toContain("deploy from actual session")
          const globalDenied = yield* Effect.exit(
            save.execute(
              {
                version: 3,
                target: "global",
                key: "unrequested-global",
                originScope: "global",
                kind: "fact",
                content: "must not save",
                ifAbsent: true,
                acknowledgeGlobal: true,
              },
              ctx,
            ),
          )
          expect(globalDenied._tag).toBe("Failure")
        }).pipe(Effect.provideService(InstanceRef, instance)),
      ),
  })
})

test("authenticated remote Navigator renders the server global graph and narrow filtered view", async () => {
  const token = await AppRuntime.runPromise(Tokens.Service.use((tokens) => tokens.create({ label: "mg5-remote" })))
  const artifacts = await mkdtemp(join(tmpdir(), `positronic-memory-mg5-${backend}-`))
  const child = Bun.spawn(["bun", "test/fixture/memory-remote-smoke.tsx"], {
    cwd: join(import.meta.dir, "../../../tui"),
    env: {
      ...process.env,
      MEMORY_SMOKE_URL: listener.url.toString(),
      MEMORY_SMOKE_DIRECTORY: process.env.POSITRONIC_HOME!,
      MEMORY_SMOKE_TOKEN: token.token,
      MEMORY_SMOKE_PROJECT: a.projectKey,
      MEMORY_SMOKE_ARTIFACTS: artifacts,
    },
    stdout: "pipe",
    stderr: "pipe",
  })
  const result = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()])
  expect({ code: result[0], stderr: result[0] ? result[2] : "" }).toEqual({ code: 0, stderr: "" })
  expect(result[1]).toContain('"remote":true')
  expect(await Bun.file(join(artifacts, "narrow.txt")).text()).toContain("deploy")
  console.log(result[1].trim())
}, 30000)

test("memory admin archive recovers status and manually publishes a graph without server restart", async () => {
  const homeRoot = process.env.POSITRONIC_HOME!
  const memoryRoot = join(homeRoot, "memory")
  const seedPath = join(memoryRoot, "graph.json")
  const tokenService = await AppRuntime.runPromise(Tokens.Service)
  const token = await Effect.runPromise(tokenService.create({ label: "mg6-admin-archive" }))
  await Bun.write(seedPath, '{"legacy":"httpapi"}')
  const archived = await request("memory/admin/archive", {}, token.token)
  expect(archived.status).toBe(200)
  const archivedJson = (await archived.json()) as { archive: string; renamed: string[] }
  expect(archivedJson.renamed).toContain("graph.json")
  expect(archivedJson.renamed.length).toBeGreaterThan(0)
  expect(archivedJson.archive.endsWith(".bak")).toBeTrue()
  const follow = await request("memory/navigator/status", undefined, token.token)
  expect(follow.status).toBe(200)
  const status = await follow.json()
  expect(status.graphState).toBe("absent")
  expect(status.diagnostic).toBeNull()
  const created = await request(
    "memory/graph/operate",
    {
      version: 3,
      target: "global",
      action: "create",
      idempotencyKey: "post-archive-create",
      expectedRevision: status.graphRevision,
      sourceFingerprint: status.sourceFingerprint,
      budget: status.budget,
    },
    token.token,
  )
  expect(created.status).toBe(202)
  const { operationID } = await created.json()
  await AppRuntime.runPromise(
    pollWithTimeout(
      Effect.tryPromise({
        try: async () => {
          const result = await (await request(`memory/graph/operations/${operationID}`, undefined, token.token)).json()
          if (["failed", "partial", "cancelled"].includes(result.state)) throw new Error(JSON.stringify(result))
          return result.state === "success" ? result : undefined
        },
        catch: (cause) => cause,
      }),
      "manual graph creation after archive did not complete",
      10000,
    ),
  )
  expect((await (await request("memory/navigator/status", undefined, token.token)).json()).graphState).toBe("published")
  await Effect.runPromise(tokenService.revoke(token.id))
}, 20000)
