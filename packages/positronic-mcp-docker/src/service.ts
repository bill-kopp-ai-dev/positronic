import { Context, Effect, Layer } from "effect"
import { dirname, resolve } from "node:path"
import { makeGlobalNode } from "@opencode-ai/core/effect/app-node"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { Paths, Projects } from "@positronic/projects"
import { ContainerBroker } from "./broker"
import { activationPath, registryPath } from "./paths"
import { McpDockerError, type Activation, type ContainerInfo, type Manifest } from "./schema"
import { McpStore } from "./store"

export type LocalMcpConfig = {
  readonly type: "local"
  readonly command: readonly string[]
  readonly enabled: true
}

export interface Interface {
  /**
   * Lists the global, digest-pinned MCP manifest registry.
   *
   * @capability experimental.positronic.mcp.list
   * @invoker operator
   * @input none
   * @output readonly Manifest[]
   * @example const manifests = yield* mcpDocker.list()
   * @adr 0004
   */
  readonly list: () => Effect.Effect<readonly Manifest[], McpDockerError>
  /**
   * Finds one manifest and validates its pinned container runtime definition.
   *
   * @capability experimental.positronic.mcp.inspect
   * @invoker operator
   * @input { manifestID: string }
   * @output Manifest
   * @example const manifest = yield* mcpDocker.inspect("github")
   * @adr 0004
   */
  readonly inspect: (manifestID: string) => Effect.Effect<Manifest, McpDockerError>
  /**
   * Searches manifest capability hints without starting a container.
   *
   * @capability experimental.positronic.mcp.search_capabilities
   * @invoker operator
   * @input { query: string }
   * @output readonly Manifest[]
   * @example const manifests = yield* mcpDocker.searchCapabilities("repository")
   * @adr 0004
   */
  readonly searchCapabilities: (query: string) => Effect.Effect<readonly Manifest[], McpDockerError>
  /**
   * Activates a registered MCP for one Positronic project.
   *
   * @capability experimental.positronic.mcp.activate
   * @invoker operator
   * @input { projectKeyOrName: string, manifestID: string }
   * @output Activation
   * @example yield* mcpDocker.activate("demo", "github")
   * @adr 0004
   */
  readonly activate: (projectKeyOrName: string, manifestID: string) => Effect.Effect<Activation, McpDockerError, FSUtil.Service | Projects.Service>
  /**
   * Removes an MCP from one project's active context without deleting its manifest.
   *
   * @capability experimental.positronic.mcp.deactivate
   * @invoker operator
   * @input { projectKeyOrName: string, manifestID: string }
   * @output Activation
   * @example yield* mcpDocker.deactivate("demo", "github")
   * @adr 0004
   */
  readonly deactivate: (projectKeyOrName: string, manifestID: string) => Effect.Effect<Activation, McpDockerError, FSUtil.Service | Projects.Service>
  /**
   * Pulls a registered digest-pinned MCP image through the container broker.
   *
   * @capability experimental.positronic.docker.pull
   * @invoker operator
   * @input { manifestID: string }
   * @output { imageID: string }
   * @example yield* mcpDocker.pull("github")
   * @adr 0004
   */
  readonly pull: (manifestID: string) => Effect.Effect<{ imageID: string }, McpDockerError>
  /**
   * Starts a registered MCP container through the sole Docker CLI broker.
   *
   * @capability experimental.positronic.docker.up
   * @invoker operator
   * @input { manifestID: string }
   * @output ContainerInfo
   * @example const container = yield* mcpDocker.up("github")
   * @adr 0004
   */
  readonly up: (manifestID: string) => Effect.Effect<ContainerInfo, McpDockerError>
  /**
   * Stops and removes one broker-owned MCP container.
   *
   * @capability experimental.positronic.docker.down
   * @invoker operator
   * @input { containerID: string }
   * @output void
   * @example yield* mcpDocker.down("abc123")
   * @adr 0004
   */
  readonly down: (containerID: string) => Effect.Effect<void, McpDockerError>
  /**
   * Returns bounded logs from a broker-owned MCP container.
   *
   * @capability experimental.positronic.docker.logs
   * @invoker operator
   * @input { containerID: string, tail?: number }
   * @output string
   * @example const logs = yield* mcpDocker.logs("abc123", 100)
   * @adr 0004
   */
  readonly logs: (containerID: string, tail?: number) => Effect.Effect<string, McpDockerError>
  /**
   * Lists containers owned by the Positronic MCP broker.
   *
   * @capability experimental.positronic.docker.list
   * @invoker operator
   * @input none
   * @output readonly ContainerInfo[]
   * @example const containers = yield* mcpDocker.containers()
   * @adr 0004
   */
  readonly containers: () => Effect.Effect<readonly ContainerInfo[], McpDockerError>
  readonly activeConfigs: (projectPath: string) => Effect.Effect<Record<string, LocalMcpConfig>, McpDockerError>
}

export class Service extends Context.Service<Service, Interface>()("@positronic/McpDocker") {}

export const make = (paths: Paths.PositronicPaths, broker = new ContainerBroker()): Interface => {
  const store = new McpStore()
  const registry = () => store.readRegistry(registryPath(paths))
  const manifest = (manifestID: string) => registry().pipe(Effect.flatMap((value) => store.find(value, manifestID)))
  const projectPath = (projectKeyOrName: string) =>
    Effect.gen(function* () {
      const projects = yield* Projects.Service
      const project = yield* projects.info(projectKeyOrName).pipe(
        Effect.mapError((cause) => new McpDockerError({ reason: "not-found", message: message(cause) })),
      )
      return project.projectRoot
    })
  const projectRoot = (directory: string) =>
    Effect.tryPromise({
      try: async () => {
        let current = resolve(directory)
        while (true) {
          if (await Bun.file(`${current}/.positronic/project.json`).exists()) return current
          const parent = dirname(current)
          if (parent === current) return resolve(directory)
          current = parent
        }
      },
      catch: (cause) => new McpDockerError({ reason: "io", message: message(cause) }),
    })

  return {
    list: Effect.fn("McpDocker.list")(function* () {
      return (yield* registry()).manifests
    }),
    inspect: manifest,
    searchCapabilities: Effect.fn("McpDocker.searchCapabilities")(function* (query: string) {
      const normalized = query.trim().toLowerCase()
      if (!normalized) return (yield* registry()).manifests
      return (yield* registry()).manifests.filter((item) => item.capabilities?.some((hint) => hint.toLowerCase().includes(normalized)))
    }),
    activate: Effect.fn("McpDocker.activate")(function* (projectKeyOrName: string, manifestID: string) {
      yield* manifest(manifestID)
      return yield* store.activate(activationPath(yield* projectPath(projectKeyOrName)), manifestID)
    }),
    deactivate: Effect.fn("McpDocker.deactivate")(function* (projectKeyOrName: string, manifestID: string) {
      yield* manifest(manifestID)
      return yield* store.deactivate(activationPath(yield* projectPath(projectKeyOrName)), manifestID)
    }),
    pull: Effect.fn("McpDocker.pull")(function* (manifestID: string) {
      return yield* broker.pull(yield* manifest(manifestID))
    }),
    up: Effect.fn("McpDocker.up")(function* (manifestID: string) {
      return yield* broker.up(yield* manifest(manifestID))
    }),
    down: broker.down.bind(broker),
    logs: broker.logs.bind(broker),
    containers: broker.list.bind(broker),
    activeConfigs: Effect.fn("McpDocker.activeConfigs")(function* (projectPath: string) {
      const root = yield* projectRoot(projectPath)
      const [available, activation] = yield* Effect.all([registry(), store.readActivation(activationPath(root))])
      const active = yield* Effect.forEach(activation.active, (id) => store.find(available, id))
      return Object.fromEntries(active.map((item) => [item.id, { type: "local" as const, command: ["docker", ...broker.command(item)], enabled: true as const }]))
    }),
  }
}

export const makeLayer = (paths: Paths.PositronicPaths): Layer.Layer<Service, never, FSUtil.Service | Projects.Service> =>
  Layer.succeed(Service, make(paths))

export const layer = makeLayer(Paths.resolvePositronicPaths())

export const node = makeGlobalNode({
  service: Service,
  layer: layer as Layer.Layer<Service, never, never>,
  deps: [FSUtil.node, Projects.node],
})

function message(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

export * from "./broker"
export * from "./paths"
export * from "./schema"
export * from "./store"
