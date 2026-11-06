import { Context, Effect, Layer } from "effect"
import { resolve } from "node:path"
import { makeGlobalNode } from "@positronic/runtime/app-node"
import { Paths } from "@positronic/projects"
import { PblabsIndex, optionsFromEnv, type IndexOptions } from "./pblabs-index"
import { McpDockerError, type IndexApp, type IndexCatalog } from "./schema"
import type { RequestPolicy } from "./request-policy"
import type { CapabilitiesLock } from "./capabilities-lock"
import { ManagedServers, projectRootForDirectory } from "./managed"
import { VcsClient } from "./vcs-client"
import type { VcsSchema } from "./vcs-schema"

export type LocalMcpConfig = {
  readonly type: "local"
  readonly command: readonly string[]
  readonly enabled: true
  readonly requestPolicy?: RequestPolicy.Policy
  readonly refreshKey: string
}

export interface Interface {
  /**
   * Publishes an existing commit through host-only repository/ref grants; FF and exact remote CAS are mandatory.
   * Includes capabilities, remote observation, dry-run, durable status and read-only reconciliation.
   * Credentials remain on the host; project hooks run in a networkless credential-free snapshot.
   * @capability experimental.positronic.mcp.vcs.publish
   * @invoker agent, operator
   * @input VcsSchema.Publish | VcsSchema.Selection | durable job ID
   * @output Receipt | remote observation | validated dry-run | capability grants
   * @example yield* mcpDocker.vcsPublish({ version: 1, project: "example", repository: "example", ref: "refs/heads/main", expectedRemoteOid, targetOid, sessionID, requestId })
   * @adr 0054
   */
  readonly vcsPublish: (input: VcsSchema.Publish) => Effect.Effect<Awaited<ReturnType<typeof VcsClient.publish>>, McpDockerError>
  readonly vcsCapabilities: () => Effect.Effect<Awaited<ReturnType<typeof VcsClient.capabilities>>, McpDockerError>
  readonly vcsDryRun: (input: VcsSchema.Publish) => Effect.Effect<Awaited<ReturnType<typeof VcsClient.dryRun>>, McpDockerError>
  readonly vcsStatus: (id: string) => Effect.Effect<Awaited<ReturnType<typeof VcsClient.status>>, McpDockerError>
  readonly vcsObserve: (input: typeof VcsSchema.Selection.Type) => Effect.Effect<Awaited<ReturnType<typeof VcsClient.observe>>, McpDockerError>
  readonly vcsReconcile: (id: string) => Effect.Effect<Awaited<ReturnType<typeof VcsClient.reconcile>>, McpDockerError>
  /**
   * Owns installed MCP servers, Global/Local configuration, project assignments,
   * tool gates and lifecycle management. New installs start disabled.
   * @capability experimental.positronic.mcp.server.manage
   * @invoker operator
   * @input InstallInput | server ID, revision, project and configuration commands
   * @output InstalledServer | ServerConfig | effective tool gate
   * @example const servers = yield* Effect.promise(() => mcpDocker.managedServers.list())
   * @adr 0004-ter
   */
  readonly managedServers: ManagedServers
  /**
   * Lists the MCP apps published in the curated PBLabs index.
   *
   * The index is the only source of MCP app metadata. The Docker MCP Catalog
   * is not a dependency of this agent.
   * @capability experimental.positronic.mcp.index.list
   * @invoker operator
   * @input none
   * @output IndexApp[]
   * @example yield* mcpDocker.indexApps()
   * @adr 0052
   */
  readonly indexApps: () => Effect.Effect<readonly IndexApp[], McpDockerError>
  /**
   * Shows one MCP app published in the PBLabs index, with the exact OCI
   * reference and digest that identify the installable artifact.
   * @capability experimental.positronic.mcp.index.show
   * @invoker operator
   * @input { id: string }
   * @output IndexApp
   * @example yield* mcpDocker.indexApp("pblabs.percival-notes")
   * @adr 0052
   */
  readonly indexApp: (id: string) => Effect.Effect<IndexApp, McpDockerError>
  /**
   * Checks that an app matches a recorded metadata digest. This approves
   * metadata only; it never authorizes an image pull.
   * @capability experimental.positronic.mcp.index.verify
   * @invoker operator, runtime
   * @input { id: string, digest: string }
   * @output IndexApp
   * @example yield* mcpDocker.indexVerify("pblabs.percival-notes", "…")
   * @adr 0052
   */
  readonly indexVerify: (id: string, digest: string) => Effect.Effect<IndexApp, McpDockerError>
  /**
   * Returns the pinned snapshot of the index, for operator inspection.
   * @capability experimental.positronic.mcp.index.snapshot
   * @invoker operator
   * @input none
   * @output IndexCatalog
   * @example yield* mcpDocker.indexSnapshot()
   * @adr 0052
   */
  readonly indexSnapshot: () => Effect.Effect<IndexCatalog, McpDockerError>
  /**
   * Persists secret-free acquisition identities from the pinned approved index, without pulling images.
   * @capability experimental.positronic.mcp.index.lock
   * @invoker operator
   * @input none
   * @output CapabilitiesLock
   * @example yield* mcpDocker.indexLock()
   * @adr 0053
   */
  readonly indexLock: () => Effect.Effect<CapabilitiesLock.Lock, McpDockerError>
  readonly activeConfigs: (projectPath: string) => Effect.Effect<Record<string, LocalMcpConfig>, McpDockerError>
}

export class Service extends Context.Service<Service, Interface>()("@positronic/McpDocker") {}

export const make = (paths: Paths.PositronicPaths, options: IndexOptions = optionsFromEnv()): Interface => {
  const managedServers = new ManagedServers(paths)
  const index = new PblabsIndex(options)
  return {
    vcsPublish: (input) => vcsCall(() => VcsClient.publish(input)),
    vcsCapabilities: () => vcsCall(VcsClient.capabilities),
    vcsDryRun: (input) => vcsCall(() => VcsClient.dryRun(input)),
    vcsStatus: (id) => vcsCall(() => VcsClient.status(id)),
    vcsObserve: (input) => vcsCall(() => VcsClient.observe(input)),
    vcsReconcile: (id) => vcsCall(() => VcsClient.reconcile(id)),
    managedServers,
    indexApps: () => index.apps(),
    indexApp: (id) => index.app(id),
    indexVerify: (id, digest) => index.verify(id, digest),
    indexSnapshot: () => index.snapshot(),
    indexLock: () => index.lock().pipe(Effect.flatMap((lock) => Effect.tryPromise({
      try: () => managedServers.saveCapabilitiesLock(lock),
      catch: (cause) => cause instanceof McpDockerError ? cause : new McpDockerError({ reason: "io", message: "Cannot save capabilities.lock" }),
    }))),
    activeConfigs: Effect.fn("McpDocker.activeConfigs")(function* (projectPath: string) {
      const root = yield* Effect.tryPromise({
        try: async () => (await projectRootForDirectory(projectPath)) ?? resolve(projectPath),
        catch: (cause) => new McpDockerError({ reason: "io", message: message(cause) }),
      })
      const effective = yield* Effect.tryPromise({
        try: () => managedServers.effective(root),
        catch: (cause) => cause instanceof McpDockerError ? cause : new McpDockerError({ reason: "io", message: message(cause) }),
      })
      return Object.fromEntries(Object.entries(effective).map(([id, item]) => [id, {
        type: "local" as const, command: item.command, enabled: true as const, requestPolicy: item.requestPolicy, refreshKey: item.refreshKey,
      }]))
    }),
  }
}

const vcsCall = <A>(run: () => Promise<A>) => Effect.tryPromise({
  try: run,
  catch: (cause) => new McpDockerError({ reason: "io", message: message(cause) }),
})

export const makeLayer = (paths: Paths.PositronicPaths): Layer.Layer<Service> =>
  Layer.succeed(Service, make(paths))

export const layer = makeLayer(Paths.resolvePositronicPaths())

export const node = makeGlobalNode({
  service: Service,
  layer: layer as Layer.Layer<Service, never, never>,
  deps: [],
})

function message(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

export * from "./paths"
export * from "./schema"
