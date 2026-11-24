import { expect } from "bun:test"
import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { Paths } from "@positronic/projects"
import { McpDocker, Managed } from "@positronic/mcp-docker"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { CrossSpawnSpawner } from "@opencode-ai/core/cross-spawn-spawner"
import { ApplicationTools } from "@opencode-ai/core/tool/application-tools"
import { EventV2 } from "@opencode-ai/core/event"
import { Context, Effect, Layer } from "effect"
import { MCP } from "../../src/mcp"
import { TestInstance } from "../fixture/fixture"
import { testEffect } from "../lib/effect"

const it = testEffect(LayerNode.compile(LayerNode.group([EventV2.node, ApplicationTools.node, CrossSpawnSpawner.node])))
const imageID = `sha256:${"a".repeat(64)}`
type MemoryResult =
  | { status: "available"; bytes: number; source: "container-cgroup-v2" | "docker-engine-api" }
  | { status: "unavailable"; reason: string }

// Real registry, real broker state and real stdio MCP. Only the Engine is
// replaced, so the test can prove that reading the inventory never reaches it.
function setup(
  scope: "global" | "local" = "global",
  memory: MemoryResult | (() => Promise<MemoryResult>) = { status: "unavailable", reason: "fixture" },
) {
  return Effect.gen(function* () {
    const root = (yield* TestInstance).directory
    const projectRoot = join(root, "Projects", "demo")
    const directory = scope === "local" ? projectRoot : root
    const paths = Paths.resolvePositronicPaths({ HOME: root, POSITRONIC_HOME: `${root}/home` })
    const counters = { acquisitions: 0, observations: 0, memoryReads: 0 }
    class FixtureManagedServers extends Managed.ManagedServers {
      override ownsCommand() {
        return true
      }
      override async execution() {
        counters.acquisitions++
        return {
          run: crypto.randomUUID(),
          container: "a".repeat(64),
          holder: crypto.randomUUID(),
          joined: false,
          contexts: [],
          command: [
            process.execPath,
            `${import.meta.dir}/../fixture/mcp-v2-controlled-stdio.ts`,
            `${directory}/calls.jsonl`,
          ],
          observe: async () => {
            counters.observations++
            return "running" as const
          },
          memory: async () => {
            counters.memoryReads++
            return typeof memory === "function" ? memory() : memory
          },
          close: async () => {},
        }
      }
    }
    const managed = new FixtureManagedServers(paths, async () => ({ Id: imageID, RepoDigests: [] }))
    yield* Effect.promise(() => mkdir(join(directory, ".positronic"), { recursive: true }))
    yield* Effect.promise(() => Bun.write(join(directory, ".positronic", "project.json"), JSON.stringify({ displayName: "Demo" })))
    yield* Effect.promise(() => managed.authorizeLocalImage(imageID, 0))
    const installed = yield* Effect.promise(() =>
      managed.install({
        id: "managed",
        displayName: "Synthetic",
        description: "E2.1 fixture",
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
              projects: [{ projectKey: Paths.projectKeyForPath(projectRoot), projectRoot }],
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
        scope === "local" ? projectRoot : undefined,
        { network: "none", mounts: [], allowedTools: ["echo"] },
        0,
      ),
    )
    yield* Effect.promise(() => managed.activate("managed", true, assigned.revision))
    const events = yield* EventV2.Service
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
    // The broker materializes its own state when the instance starts.
    yield* mcp.tools()
    return { mcp, managed, counters, directory, projectRoot }
  })
}

it.instance("the inventory reads the registry and open state without acquiring or observing", () =>
  Effect.gen(function* () {
    const fixture = yield* setup()
    const baseline = { ...fixture.counters }
    const page = yield* fixture.mcp.managedInventory()
    expect(page.rows).toHaveLength(1)
    expect(page.rows[0]?.label).toBe("Synthetic")
    expect(page.rows[0]?.scope).toBe("global")
    expect(page.rows[0]?.state).toBe("connected")
    expect(page.total).toBe(1)
    expect(fixture.counters).toEqual({ ...baseline, memoryReads: baseline.memoryReads + 1 })
  }),
)

it.instance("reading the inventory again only resolves memory for observed executions", () =>
  Effect.gen(function* () {
    const fixture = yield* setup()
    const baseline = { ...fixture.counters }
    yield* fixture.mcp.managedInventory()
    yield* fixture.mcp.managedInventory()
    expect(fixture.counters).toEqual({ ...baseline, memoryReads: baseline.memoryReads + 2 })
    expect(fixture.counters.observations).toBe(0)
  }),
)

it.instance("keeps a connected row when Docker is unavailable without reacquiring it", () =>
  Effect.gen(function* () {
    const fixture = yield* setup("global", async () => { throw new Error("Engine unavailable") })
    const acquisitions = fixture.counters.acquisitions
    const page = yield* fixture.mcp.managedInventory()
    expect(page.rows[0]?.state).toBe("connected")
    expect(page.rows[0]?.memory).toMatchObject({ status: "unavailable", reason: "engine-unavailable" })
    expect(fixture.counters.memoryReads).toBe(1)
    expect(fixture.counters.acquisitions).toBe(acquisitions)
    expect(fixture.counters.observations).toBe(0)
  }),
)

it.instance("the published row exposes no path, container or run", () =>
  Effect.gen(function* () {
    const fixture = yield* setup()
    const page = yield* fixture.mcp.managedInventory()
    const serialized = JSON.stringify(page)
    expect(serialized).not.toContain(fixture.directory)
    expect(serialized).not.toContain("a".repeat(64))
    expect(page.rows[0]?.key).toMatch(/^[a-f0-9]{32}$/)
  }),
)

it.instance("a Local server of another project is not part of the page", () =>
  Effect.gen(function* () {
    const fixture = yield* setup("local")
    const page = yield* fixture.mcp.managedInventory()
    expect(page.rows).toEqual([])
    expect(page.total).toBe(0)
  }),
)

it.instance("the page reports the Location of the instance", () =>
  Effect.gen(function* () {
    const fixture = yield* setup()
    const page = yield* fixture.mcp.managedInventory()
    expect(page.location).toBe("Demo")
    expect(page.schemaVersion).toBe(1)
  }),
)

it.instance("the inventory pages by a stable order", () =>
  Effect.gen(function* () {
    const fixture = yield* setup()
    const first = yield* fixture.mcp.managedInventory({ limit: 1 })
    const second = yield* fixture.mcp.managedInventory({ offset: 1, limit: 1 })
    expect(first.rows).toHaveLength(1)
    expect(second.rows).toEqual([])
    expect(first.total).toBe(1)
  }),
)
