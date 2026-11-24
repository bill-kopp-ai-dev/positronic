import { expect } from "bun:test"
import { mkdir } from "node:fs/promises"
import { Paths } from "@positronic/projects"
import { McpDocker, Managed } from "@positronic/mcp-docker"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { CrossSpawnSpawner } from "@opencode-ai/core/cross-spawn-spawner"
import { ApplicationTools } from "@opencode-ai/core/tool/application-tools"
import { ToolRegistry } from "@opencode-ai/core/tool/registry"
import { EventV2 } from "@opencode-ai/core/event"
import { PermissionV2 } from "@opencode-ai/core/permission"
import { Context, Effect, Fiber, Layer, Schema } from "effect"
import { MCP } from "../../src/mcp"
import { ManagedStdioTransport } from "../../src/mcp/managed-stdio"
import { McpLocationTools } from "../../src/mcp/location-tools"
import { InstanceStore } from "../../src/project/instance-store"
import { TestInstance, tmpdirScoped } from "../fixture/fixture"
import { registryFixture, sessionFixture } from "../fixture/mcp-v2"
import { awaitWithTimeout, pollWithTimeout, testEffect } from "../lib/effect"

const it = testEffect(LayerNode.compile(LayerNode.group([EventV2.node, ApplicationTools.node, CrossSpawnSpawner.node])))
const imageID = `sha256:${"a".repeat(64)}`

// Real inventory, identity gates, permissions, audit, manager and stdio MCP.
// Only image inspection and the OCI launch command are replaced with synthetic fixtures.
function setup(
  policy?: { idleMs: number; totalMs: number },
  scope: "global" | "local" = "global",
  failFirstAcquisition = false,
) {
  return Effect.gen(function* () {
    const root = (yield* TestInstance).directory
    const directory = scope === "local" ? `${root}/Projects/one` : root
    const instances = yield* InstanceStore.Service
    const events = yield* EventV2.Service
    const applications = yield* ApplicationTools.Service
    const paths = Paths.resolvePositronicPaths({ HOME: root, POSITRONIC_HOME: `${root}/home` })
    const authorization = { wait: undefined as (() => Promise<void>) | undefined }
    const fixtureCommand = [
      process.execPath,
      `${import.meta.dir}/../fixture/mcp-v2-controlled-stdio.ts`,
      `${directory}/calls.jsonl`,
    ]
    class PausingManagedServers extends Managed.ManagedServers {
      override async authorize(...args: Parameters<Managed.ManagedServers["authorize"]>) {
        await super.authorize(...args)
        await authorization.wait?.()
      }
    }
    const acquisition = { attempts: 0, fail: failFirstAcquisition, closeFails: false }
    class CountingManagedServers extends PausingManagedServers {
      override ownsCommand() {
        return true
      }
      override async recordLifecycle(
        command: readonly string[],
        directory: string | undefined,
        result: "started" | "succeeded" | "failed",
        event: Parameters<Managed.ManagedServers["recordLifecycle"]>[3],
      ) {
        await super.recordLifecycle(command, directory, result, event)
      }
      override async execution(command: readonly string[], directory?: string) {
        acquisition.attempts++
        if (acquisition.fail) throw new Error("fixture acquisition failure")
        return {
          run: crypto.randomUUID(),
          container: "fixture-container",
          holder: crypto.randomUUID(),
          joined: false,
          contexts: [],
          command: fixtureCommand,
          observe: async () => "running" as const,
          memory: async () => ({ status: "unavailable" as const, reason: "fixture" }),
          close: async () => {
            if (acquisition.closeFails) throw new Error("fixture cleanup pending")
          },
        }
      }
    }
    const managed = new CountingManagedServers(paths, async () => ({ Id: imageID, RepoDigests: [] }))
    const callsFile = `${directory}/calls.jsonl`
    yield* Effect.promise(async () => {
      await mkdir(`${directory}/.positronic`, { recursive: true })
      await Bun.write(`${directory}/.positronic/project.json`, "{}")
    })
    yield* Effect.promise(() => Bun.write(callsFile, ""))
    yield* Effect.promise(() => managed.authorizeLocalImage(imageID, 0))
    const installed = yield* Effect.promise(() =>
      managed.install({
        id: "managed",
        displayName: "Synthetic",
        description: "E3 fixture",
        version: "1",
        scope,
        source: { type: "local-image", imageId: imageID },
      }),
    )
    const assigned =
      scope === "local"
        ? yield* Effect.promise(async () => {
            const preview = await managed.previewTransition({
              id: "managed",
              targetScope: "local",
              expectedServerRevision: installed.revision,
              projects: [{ projectKey: Paths.projectKeyForPath(directory), projectRoot: directory }],
              activateWhenReady: false,
              saveDisabledDraft: true,
            })
            expect(preview.blockers).toEqual([])
            return (await managed.applyTransition(preview.proposal, preview.previewToken, crypto.randomUUID())).server
          })
        : installed
    yield* Effect.promise(() =>
      managed.saveConfig(
        "managed",
        scope === "local" ? directory : undefined,
        {
          network: "none",
          mounts: [],
          allowedTools: ["echo"],
          requestPolicy: policy ? { tool: policy } : undefined,
        },
        0,
      ),
    )
    yield* Effect.promise(() => managed.activate("managed", true, assigned.revision))
    const context = yield* Layer.build(
      Layer.fresh(
        LayerNode.compile(MCP.node, [
          [
            McpDocker.node,
            Layer.mock(McpDocker.Service, {
              managedServers: managed,
              activeConfigs: (project) =>
                Effect.promise(async () =>
                  Object.fromEntries(
                    Object.entries(await managed.effective(project)).map(([id, item]) => [
                      id,
                      {
                        type: "local" as const,
                        enabled: true as const,
                        command: [
                          "docker",
                          "run",
                          "--label",
                          "io.positronic.managed=mcp",
                          "--label",
                          "io.positronic.server-name=managed",
                          "fixture",
                        ],
                        refreshKey: item.refreshKey,
                        requestPolicy: item.requestPolicy,
                      },
                    ]),
                  ),
                ),
            }),
          ],
          [EventV2.node, Layer.succeed(EventV2.Service, events)],
        ]),
      ),
    )
    const mcp = Context.get(context, MCP.Service)
    const registryContext = yield* registryFixture({ mcp, instances, events, applications, directory })
    const session = yield* sessionFixture(registryContext, directory)
    const registry = Context.get(registryContext, ToolRegistry.Service)
    const catalog = yield* registry.materialize()
    expect(catalog.definitions).toHaveLength(failFirstAcquisition ? 0 : 1)
    const name = McpLocationTools.name("managed", "echo")
    return {
      managed,
      acquisition,
      mcp,
      session,
      registry,
      catalog,
      name,
      directory,
      authorization,
      instances,
      events,
      applications,
      permissions: Context.get(registryContext, PermissionV2.Service),
      invoke: (text = "synthetic") => session.invoke(catalog, name, { text }),
      calls: Effect.promise(() => Bun.file(callsFile).text()),
      audit: Effect.promise(() => Bun.file(`${paths.home}/logs/audit.jsonl`).text()),
      command: ["docker", "run", "--label", "io.positronic.server-name=managed", "fixture"],
    }
  })
}

it.instance("managed acquisition failure is stable across reads and explicit reconnect recovers once", () =>
  Effect.gen(function* () {
    const fixture = yield* setup(undefined, "global", true)
    const changes: string[] = []
    yield* fixture.events.listen((event) =>
      event.type === MCP.ToolsChanged.type
        ? Effect.sync(() => changes.push(Schema.decodeUnknownSync(MCP.ToolsChanged)(event).data.server))
        : Effect.void,
    )
    expect(fixture.acquisition.attempts).toBe(1)
    for (let index = 0; index < 3; index++) {
      expect((yield* fixture.mcp.status()).managed?.status).toBe("failed")
      expect(yield* fixture.mcp.tools()).toEqual({})
      expect(yield* fixture.mcp.snapshot()).toEqual([])
    }
    expect(fixture.acquisition.attempts).toBe(1)
    expect(changes).toEqual([])

    fixture.acquisition.fail = false
    const observation = yield* fixture.mcp.reconcileManaged("managed")
    expect(observation.managed?.status).toBe("ready")
    expect(fixture.acquisition.attempts).toBe(2)
    expect(Object.keys(yield* fixture.mcp.tools())).toEqual(["managed_echo"])
    expect(changes).toEqual(["managed"])
    yield* fixture.mcp.reconcileManaged("managed")
    expect(fixture.acquisition.attempts).toBe(2)
    yield* fixture.mcp.disconnect("managed")
    expect(changes).toEqual(["managed", "managed"])
  }),
)

it.instance("rejected managed acquisition is audited without reporting cleanup pending", () =>
  Effect.gen(function* () {
    const fixture = yield* setup(undefined, "global", true)
    const transport = new ManagedStdioTransport(
      { command: fixture.command[0]!, args: fixture.command.slice(1), cwd: fixture.directory },
      fixture.managed,
    )
    const failure = yield* Effect.promise(() =>
      transport.start().then(
        () => undefined,
        (cause) => cause,
      ),
    )
    expect(failure).toBeInstanceOf(Error)
    yield* Effect.promise(() => transport.failed(failure))
    expect(yield* Effect.promise(() => transport.close())).toBeUndefined()
    const audit = yield* fixture.audit
    expect(audit).toContain('"result":"started"')
    expect(audit).toContain('"result":"failed"')
    expect(audit).toContain('"code":"execution-acquire-failed"')
    expect(audit).not.toContain("cleanup-pending")
  }),
)

it.instance("rejected managed execution close remains a real cleanup failure", () =>
  Effect.gen(function* () {
    const fixture = yield* setup()
    fixture.acquisition.closeFails = true
    const transport = new ManagedStdioTransport(
      { command: fixture.command[0]!, args: fixture.command.slice(1), cwd: fixture.directory },
      fixture.managed,
    )
    yield* Effect.promise(() => transport.start())
    const failure = yield* Effect.promise(() =>
      transport.close().then(
        () => undefined,
        (cause) => cause,
      ),
    )
    expect(failure).toBeInstanceOf(Error)
    expect(String(failure)).toContain("fixture cleanup pending")
  }),
)

it.instance("persistent managed failure stays bounded during repeated reads and MCP change events", () =>
  Effect.gen(function* () {
    const fixture = yield* setup(undefined, "global", true)
    const initialAttempts = fixture.acquisition.attempts
    const runWindow = () =>
      Effect.gen(function* () {
        const auditBefore = Buffer.byteLength(yield* fixture.audit)
        const cpuStart = process.cpuUsage()
        const startedAt = performance.now()
        const memoryBefore = process.memoryUsage()
        let peakRss = memoryBefore.rss
        let peakHeap = memoryBefore.heapUsed
        let generatedEvents = 0
        for (let cycle = 0; cycle < 20; cycle++) {
          expect((yield* fixture.mcp.status()).managed?.status).toBe(fixture.acquisition.fail ? "failed" : "connected")
          expect(Object.keys(yield* fixture.mcp.tools())).toEqual(fixture.acquisition.fail ? [] : ["managed_echo"])
          expect(yield* fixture.mcp.snapshot()).toHaveLength(fixture.acquisition.fail ? 0 : 1)
          for (let index = 0; index < 5; index++) {
            yield* fixture.events.publish(MCP.ToolsChanged, { server: "managed" })
            generatedEvents++
          }
          const memory = process.memoryUsage()
          peakRss = Math.max(peakRss, memory.rss)
          peakHeap = Math.max(peakHeap, memory.heapUsed)
          yield* Effect.sleep(20)
        }
        yield* Effect.sleep(50)
        const cpu = process.cpuUsage(cpuStart)
        const memoryAfter = process.memoryUsage()
        return {
          durationMs: Math.round(performance.now() - startedAt),
          generatedEvents,
          auditBytes: Buffer.byteLength(yield* fixture.audit) - auditBefore,
          cpuMs: Math.round((cpu.user + cpu.system) / 1_000),
          rssBytes: { before: memoryBefore.rss, peak: peakRss, after: memoryAfter.rss },
          heapBytes: { before: memoryBefore.heapUsed, peak: peakHeap, after: memoryAfter.heapUsed },
        }
      })

    const failed = yield* runWindow()
    expect(fixture.acquisition.attempts - initialAttempts).toBe(0)
    expect(failed.auditBytes).toBe(0)
    fixture.acquisition.fail = false
    expect((yield* fixture.mcp.reconcileManaged("managed")).managed?.status).toBe("ready")
    const baselineAttempts = fixture.acquisition.attempts
    const healthy = yield* runWindow()
    console.info("P2 managed MCP bounded-failure comparison", JSON.stringify({ failed, healthy }))
    expect(failed.durationMs).toBeGreaterThan(0)
    expect(healthy.durationMs).toBeGreaterThan(0)
    expect(failed.generatedEvents).toBe(100)
    expect(failed.generatedEvents).toBe(healthy.generatedEvents)
    expect(healthy.auditBytes).toBe(0)
    expect(fixture.acquisition.attempts).toBe(baselineAttempts)
    expect(fixture.acquisition.attempts).toBe(initialAttempts + 1)
  }),
)

it.instance("managed generation changes permit a fresh acquisition and deactivation removes advertised tools", () =>
  Effect.gen(function* () {
    const fixture = yield* setup(undefined, "global", true)
    fixture.acquisition.fail = false
    const before = yield* Effect.promise(() => fixture.managed.inspect("managed"))
    yield* Effect.promise(() => fixture.managed.activate("managed", false, before.revision))
    expect(yield* fixture.mcp.snapshot()).toEqual([])
    expect(fixture.acquisition.attempts).toBe(1)

    const disabled = yield* Effect.promise(() => fixture.managed.inspect("managed"))
    yield* Effect.promise(() => fixture.managed.activate("managed", true, disabled.revision))
    expect(Object.keys(yield* fixture.mcp.tools())).toEqual(["managed_echo"])
    expect(fixture.acquisition.attempts).toBe(2)
  }),
)

for (const scope of ["global", "local"] as const) {
  it.instance(`managed ${scope} scope is enforced when two Locations share the same manager`, () =>
    Effect.gen(function* () {
      const fixture = yield* setup(undefined, scope)
      const other = yield* tmpdirScoped()
      const context = yield* registryFixture({ ...fixture, directory: other })
      const catalog = yield* Context.get(context, ToolRegistry.Service).materialize()
      expect(catalog.definitions).toHaveLength(scope === "global" ? 1 : 0)
      fixture.session.success(yield* fixture.invoke())
      if (scope === "global") {
        const session = yield* sessionFixture(context, other)
        session.success(yield* session.invoke(catalog, fixture.name))
      }
      expect((yield* fixture.calls).trim().split("\n")).toHaveLength(scope === "global" ? 2 : 1)
    }),
  )
}

it.instance("managed success and MCP error preserve structured envelopes and audit the actual outcome", () =>
  Effect.gen(function* () {
    const fixture = yield* setup()
    fixture.session.success(yield* fixture.invoke())
    const error = yield* fixture.invoke("error")
    expect(error.result).toMatchObject({ type: "error", value: "MCP tool returned an error" })
    expect(error.output?.structured).toMatchObject({
      isError: true,
      structuredContent: { diagnostic: "synthetic error" },
    })
    const invalid = yield* fixture.invoke("invalid-output")
    expect(invalid.result.type).toBe("error")
    expect(invalid.output?.structured).toHaveProperty("structuredContent.text", 123)
    const audit = (yield* fixture.audit)
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as { capability: string; result: string })
    expect(audit.filter((item) => item.capability.endsWith(".call")).map((item) => item.result)).toEqual([
      "allowed",
      "succeeded",
      "allowed",
      "failed",
      "allowed",
      "uncertain",
    ])
    expect((yield* fixture.calls).trim().split("\n")).toHaveLength(3)
  }),
)

it.instance("revocation while managed authorization yields is checked again immediately before send", () =>
  Effect.gen(function* () {
    const fixture = yield* setup()
    const authorized = Promise.withResolvers<void>()
    const resume = Promise.withResolvers<void>()
    fixture.authorization.wait = () => {
      authorized.resolve()
      return resume.promise
    }
    const call = yield* fixture.invoke().pipe(Effect.forkScoped)
    yield* awaitWithTimeout(
      Effect.promise(() => authorized.promise),
      "managed authorization did not finish",
    )
    yield* Effect.promise(() => fixture.managed.revokeLocalImage(imageID, 1))
    resume.resolve()
    expect((yield* Fiber.join(call)).result.type).toBe("error")
    expect(yield* fixture.calls).toBe("")
  }),
)

for (const change of ["tool-denied", "server-disabled", "identity-revoked"] as const) {
  it.instance(`${change} after materialization and during permission wait prevents every MCP operation`, () =>
    Effect.gen(function* () {
      const fixture = yield* setup()
      yield* fixture.session.rules([])
      const call = yield* fixture.invoke().pipe(Effect.forkScoped)
      const asked = yield* pollWithTimeout(
        fixture.permissions.list().pipe(Effect.map((items) => items[0])),
        "permission was not requested",
      )
      yield* Effect.promise(async () => {
        if (change === "identity-revoked") {
          await fixture.managed.revokeLocalImage(imageID, 1)
          return
        }
        if (change === "tool-denied") {
          await fixture.managed.saveConfig("managed", undefined, { network: "none", mounts: [], allowedTools: [] }, 1)
          return
        }
        await fixture.managed.activate("managed", false, (await fixture.managed.inspect("managed")).revision)
      })
      yield* fixture.permissions.reply({ requestID: asked.id, reply: "once" })
      expect((yield* Fiber.join(call)).result.type).toBe("error")
      expect((yield* fixture.invoke()).result.type).toBe("error")
      expect((yield* fixture.registry.materialize()).definitions).toHaveLength(0)
      expect(yield* fixture.calls).toBe("")
    }),
  )
}

for (const mode of ["interrupt", "idle", "progress"] as const) {
  it.instance(`V2 ${mode} finalizes once, audits uncertainty and reuses the real stdio client`, () =>
    Effect.gen(function* () {
      const fixture = yield* setup(mode === "interrupt" ? undefined : { idleMs: 150, totalMs: 600 })
      const client = (yield* fixture.mcp.snapshot())[0]?.client
      const call = yield* fixture.invoke(mode === "progress" ? "progress" : "idle").pipe(Effect.forkScoped)
      yield* pollWithTimeout(
        fixture.calls.pipe(Effect.map((value) => (value.includes("started") ? true : undefined))),
        "request was not sent",
      )
      if (mode === "interrupt") yield* awaitWithTimeout(Fiber.interrupt(call), "V2 interruption did not finish")
      if (mode !== "interrupt")
        expect((yield* awaitWithTimeout(Fiber.join(call), "deadline did not finish")).result.type).toBe("error")
      yield* pollWithTimeout(
        fixture.calls.pipe(Effect.map((value) => (value.includes("cancelled") ? true : undefined))),
        "server did not observe cancellation",
      )
      yield* pollWithTimeout(
        fixture.audit.pipe(Effect.map((value) => (value.includes('"result":"uncertain"') ? true : undefined))),
        "audit did not settle",
      )
      fixture.session.success(yield* fixture.invoke())
      expect((yield* fixture.mcp.snapshot())[0]?.client).toBe(client)
      const audit = (yield* fixture.audit)
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as { capability: string; result: string })
      expect(audit.filter((item) => item.capability.endsWith(".call") && item.result === "uncertain")).toHaveLength(1)
      const calls = yield* fixture.calls
      expect(calls.match(/started/g)).toHaveLength(1)
      expect(calls.match(/cancelled/g)).toHaveLength(1)
      expect(calls.match(/"event":"call"/g)).toHaveLength(1)
      if (mode === "progress") {
        const records = calls
          .trim()
          .split("\n")
          .map((line) => JSON.parse(line) as { event: string; time: number })
        expect(records.find((item) => item.event === "cancelled")!.time - records[0]!.time).toBeGreaterThanOrEqual(550)
      }
    }),
  )
}
