import { Context, Effect, Layer, Option, Schema } from "effect"
import { createHash } from "node:crypto"
import { dirname, resolve } from "node:path"
import { makeGlobalNode } from "@opencode-ai/core/effect/app-node"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { Paths, Projects } from "@positronic/projects"
import { ContainerBroker } from "./broker"
import { DockerMcpAdapter } from "./adapter"
import { activationPath, globalActivationPath, managedProfilePath, mcpAuditPath, profilePath, reconcileLockPath, registryPath } from "./paths"
import { projectProfile, type Projection } from "./projection"
import { DockerCatalogIdentity, DockerCatalogServer, DockerCatalogServerDetail, DockerCatalogServerListEntry, DockerCatalogServerSummary, DockerProfileDetail, DockerProfileState, DockerProfileSummary, McpDockerError, validateCatalogReference, type Activation, type ContainerInfo, type ManagedProfile, type Manifest } from "./schema"
import { McpStore } from "./store"
import { ManagedServers } from "./managed"

export type LocalMcpConfig = {
  readonly type: "local"
  readonly command: readonly string[]
  readonly enabled: true
}

export interface Interface {
  /**
   * Owns installed MCP servers, Global/Local configuration, project assignments,
   * tool gates and reversible migration from v1. New installs start disabled.
   * @capability experimental.positronic.mcp.server.manage
   * @invoker operator
   * @input InstallInput | server ID, revision, project and configuration commands
   * @output InstalledServer | ServerConfig | effective tool gate
   * @example const servers = yield* Effect.promise(() => mcpDocker.managedServers.list())
   * @adr 0004-ter
   */
  readonly managedServers: ManagedServers
  readonly managed: (projectPath: string) => Effect.Effect<ManagedProfile | undefined, McpDockerError>
  readonly catalogs: () => Effect.Effect<readonly DockerCatalogIdentity[], McpDockerError>
  readonly catalog: (reference: string) => Effect.Effect<DockerCatalogIdentity, McpDockerError>
  readonly servers: (reference: string) => Effect.Effect<readonly DockerCatalogServerSummary[], McpDockerError>
  readonly server: (reference: string, server: string) => Effect.Effect<DockerCatalogServerDetail, McpDockerError>
  readonly profiles: () => Effect.Effect<readonly DockerProfileSummary[], McpDockerError>
  readonly profile: (profile: string) => Effect.Effect<DockerProfileDetail, McpDockerError>
  /**
   * Lists catalogs installed in the Docker MCP plugin.
   * @capability experimental.positronic.mcp.catalog.list
   * @invoker operator
   * @input none
   * @output string
   * @example yield* mcpDocker.catalogList()
   * @adr 0004-bis
   */
  readonly catalogList: () => Effect.Effect<string, McpDockerError>
  /**
   * Shows one installed catalog without changing activation.
   * @capability experimental.positronic.mcp.catalog.show
   * @invoker operator
   * @input { reference: string }
   * @output string
   * @example yield* mcpDocker.catalogShow("ghcr.io/example/catalog:v1")
   * @adr 0004-bis
   */
  readonly catalogShow: (reference: string) => Effect.Effect<string, McpDockerError>
  /**
   * Checks that an installed catalog has the exact expected content digest.
   * @capability experimental.positronic.mcp.catalog.verify
   * @invoker operator, runtime
   * @input { reference: string, digest: string }
   * @output DockerCatalogIdentity
   * @example yield* mcpDocker.catalogVerify("ghcr.io/example/catalog:v1", "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")
   * @adr 0004-bis
   */
  readonly catalogVerify: (reference: string, digest: string) => Effect.Effect<DockerCatalogIdentity, McpDockerError>
  /**
   * Lists servers in an installed catalog.
   * @capability experimental.positronic.mcp.catalog.servers
   * @invoker operator
   * @input { reference: string }
   * @output string
   * @example yield* mcpDocker.catalogServers("ghcr.io/example/catalog:v1")
   * @adr 0004-bis
   */
  readonly catalogServers: (reference: string) => Effect.Effect<string, McpDockerError>
  /**
   * Inspects one server in an installed catalog.
   * @capability experimental.positronic.mcp.server.inspect
   * @invoker operator
   * @input { reference: string, server: string }
   * @output string
   * @example yield* mcpDocker.serverInspect("ghcr.io/example/catalog:v1", "search")
   * @adr 0004-bis
   */
  readonly serverInspect: (reference: string, server: string) => Effect.Effect<string, McpDockerError>
  /**
   * Lists Docker profiles; Positronic does not take ownership of these entries.
   * @capability experimental.positronic.mcp.profile.list
   * @invoker operator
   * @input none
   * @output string
   * @example yield* mcpDocker.profileList()
   * @adr 0004-bis
   */
  readonly profileList: () => Effect.Effect<string, McpDockerError>
  /**
   * Shows one Docker profile without modifying it.
   * @capability experimental.positronic.mcp.profile.show
   * @invoker operator
   * @input { profile: string }
   * @output string
   * @example yield* mcpDocker.profileShow("positronic-demo")
   * @adr 0004-bis
   */
  readonly profileShow: (profile: string) => Effect.Effect<string, McpDockerError>
  /**
   * Previews the composed Positronic profile without changing Docker state.
   * @capability experimental.positronic.mcp.profile.preview
   * @invoker operator
   * @input { projectPath: string }
   * @output Projection
   * @example yield* mcpDocker.profilePreview("/projects/demo")
   * @adr 0004-bis
   */
  readonly profilePreview: (projectPath: string) => Effect.Effect<Projection, McpDockerError>
  /**
   * Verifies the composed profile against installed catalog digests, local images and tool names.
   * @capability experimental.positronic.mcp.profile.validate
   * @invoker operator
   * @input { projectPath: string }
   * @output Projection
   * @example yield* mcpDocker.profileValidate("/projects/demo")
   * @adr 0004-bis
   */
  readonly profileValidate: (projectPath: string) => Effect.Effect<Projection, McpDockerError>
  /**
   * Creates and verifies an immutable Docker profile for a validated project specification.
   * @capability experimental.positronic.mcp.profile.reconcile
   * @invoker operator
   * @input { projectPath: string }
   * @output ManagedProfile
   * @example yield* mcpDocker.profileReconcile("/projects/demo")
   * @adr 0004-bis
   */
  readonly profileReconcile: (projectPath: string) => Effect.Effect<ManagedProfile, McpDockerError>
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

export const make = (paths: Paths.PositronicPaths, broker = new ContainerBroker(), adapter = new DockerMcpAdapter()): Interface => {
  const store = new McpStore()
  const managedServers = new ManagedServers(paths)
  const registry = () => Effect.gen(function* () {
    const file = registryPath(paths)
    const raw = yield* Effect.tryPromise({
      try: async () => (await Bun.file(file).exists()) ? Bun.file(file).json() : undefined,
      catch: (cause) => new McpDockerError({ reason: "io", message: message(cause), path: file }),
    })
    if (raw && typeof raw === "object" && "schemaVersion" in raw && raw.schemaVersion === 2) {
      const value = yield* Effect.tryPromise({
        try: () => managedServers.registry(),
        catch: (cause) => cause instanceof McpDockerError ? cause : new McpDockerError({ reason: "io", message: message(cause), path: file }),
      })
      return { schemaVersion: 1 as const, manifests: value.legacyManifests ?? [] }
    }
    return yield* store.readRegistry(file)
  })
  const decodeDocker = <A>(output: string, decode: (value: unknown) => Option.Option<A>, label: string): Effect.Effect<A, McpDockerError> =>
    Effect.gen(function* () {
      const value = yield* Effect.try({
        try: () => JSON.parse(output) as unknown,
        catch: () => new McpDockerError({ reason: "docker", message: `Docker MCP returned invalid ${label} JSON` }),
      })
      const decoded = decode(value)
      if (decoded._tag === "None") return yield* new McpDockerError({ reason: "docker", message: `Docker MCP returned an invalid ${label}` })
      return decoded.value
    })
  const dockerError = (cause: { message: string }) => new McpDockerError({ reason: "docker", message: cause.message })
  const catalogs = () => adapter.catalogListJson().pipe(
    Effect.mapError(dockerError),
    Effect.flatMap((output) => decodeDocker(output, Schema.decodeUnknownOption(Schema.Array(DockerCatalogIdentity)), "catalog list")),
  )
  const profiles = () => adapter.profileListJson().pipe(
    Effect.mapError(dockerError),
    Effect.flatMap((output) => decodeDocker(output, Schema.decodeUnknownOption(Schema.Array(DockerProfileSummary)), "profile list")),
  )
  const servers = Effect.fn("McpDocker.servers")(function* (reference: string) {
    const found = (yield* catalogs()).some((item) => item.ref === reference)
    if (!found) return yield* new McpDockerError({ reason: "not-found", message: "MCP catalog not found" })
    const output = yield* adapter.catalogServersJson(reference).pipe(Effect.mapError(dockerError))
    const entries = yield* decodeDocker(output, Schema.decodeUnknownOption(Schema.Array(DockerCatalogServerListEntry)), "catalog server list")
    return entries.map((entry) => typeof entry === "string"
      ? { name: entry }
      : "name" in entry
        ? entry
        : { name: entry.snapshot.server.name, image: entry.image, type: entry.type })
  })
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

  const verifyCatalog = Effect.fn("McpDocker.catalogVerify")(function* (reference: string, digest: string) {
    const invalid = validateCatalogReference(reference, digest)
    if (invalid) return yield* invalid
    const output = yield* adapter.catalogDigest(reference).pipe(Effect.mapError((cause) => new McpDockerError({ reason: "docker", message: cause.message })))
    const actualDigest = output.trim()
    if (!/^[a-f0-9]{64}$/.test(actualDigest)) {
      return yield* new McpDockerError({ reason: "docker", message: "Docker MCP returned an invalid catalog identity" })
    }
    if (`sha256:${actualDigest}` !== digest) {
      return yield* new McpDockerError({ reason: "invalid-profile", message: "installed catalog digest differs from the expected content digest" })
    }
    return { ref: reference, digest: actualDigest } satisfies DockerCatalogIdentity
  })

  const preview = Effect.fn("McpDocker.profilePreview")(function* (projectPath: string) {
    const root = yield* projectRoot(projectPath)
    const [global, local] = yield* Effect.all([
      store.readActivationV2(globalActivationPath(paths)),
      store.readActivationV2(activationPath(root)),
    ])
    const active = [...global.active, ...local.active]
    const definitions = yield* Effect.forEach(active, (entry) =>
      store.readProfile(profilePath(paths, entry.scope, entry.name, root)).pipe(
        Effect.flatMap((profile) => profile.name === entry.name
          ? Effect.succeed({ scope: entry.scope, profile })
          : Effect.fail(new McpDockerError({ reason: "invalid-profile", message: "MCP profile name differs from filename" }))),
      ),
    )
    const projected = projectProfile(root, global, local, definitions)
    if (projected instanceof McpDockerError) return yield* projected
    return projected
  })

  const validate = Effect.fn("McpDocker.profileValidate")(function* (projectPath: string) {
    const projected = yield* preview(projectPath)
    const catalogs = new Set<string>()
    const owners = new Set<string>()
    for (const server of projected.servers) {
      for (const tool of server.tools) {
        if (owners.has(tool) || tool === "code-mode" || tool.startsWith("mcp-")) {
          return yield* new McpDockerError({ reason: "invalid-profile", message: `tool ${tool} cannot be attributed to one server` })
        }
        owners.add(tool)
      }
      const key = `${server.catalog}@${server.catalogDigest}`
      if (!catalogs.has(key)) {
        yield* verifyCatalog(server.catalog, server.catalogDigest)
        catalogs.add(key)
      }
      const output = yield* adapter.catalogInspect(server.catalog, server.id).pipe(
        Effect.mapError((cause) => new McpDockerError({ reason: "docker", message: cause.message })),
      )
      const value = yield* Effect.try({
        try: () => JSON.parse(output),
        catch: () => new McpDockerError({ reason: "docker", message: "Docker MCP returned invalid server JSON" }),
      })
      const decoded = Schema.decodeUnknownOption(DockerCatalogServer)(value)
      if (decoded._tag === "None") {
        return yield* new McpDockerError({ reason: "invalid-profile", message: `server ${server.id} is not a pinned local image` })
      }
      const actual = decoded.value
      if (actual.snapshot.server.name !== server.id || actual.image !== server.image || actual.snapshot.server.image !== server.image) {
        return yield* new McpDockerError({ reason: "invalid-profile", message: `server ${server.id} identity or image differs from the profile specification` })
      }
      const available = new Set(actual.snapshot.server.tools.map((tool) => tool.name))
      if (server.tools.some((tool) => !available.has(tool))) {
        return yield* new McpDockerError({ reason: "invalid-profile", message: `server ${server.id} has an unknown tool in the profile specification` })
      }
    }
    return projected
  })

  const verifyDockerProfile = Effect.fn("McpDocker.verifyDockerProfile")(function* (profile: string, projected: Projection) {
    const output = yield* adapter.profileShowJson(profile).pipe(
      Effect.mapError((cause) => new McpDockerError({ reason: "docker", message: cause.message })),
    )
    const value = yield* Effect.try({
      try: () => JSON.parse(output),
      catch: () => new McpDockerError({ reason: "docker", message: "Docker MCP returned invalid profile JSON" }),
    })
    const decoded = Schema.decodeUnknownOption(DockerProfileState)(value)
    if (decoded._tag === "None" || decoded.value.id !== profile || decoded.value.name !== profile || decoded.value.servers.length !== projected.servers.length) {
      return yield* new McpDockerError({ reason: "invalid-profile", message: "Docker MCP profile differs from the Positronic specification" })
    }
    for (const expected of projected.servers) {
      const actual = decoded.value.servers.find((server) => server.snapshot.server.name === expected.id)
      if (!actual || actual.image !== expected.image || actual.snapshot.server.image !== expected.image || actual.catalogRef !== expected.catalog ||
        actual.tools === null || actual.tools.toSorted().join("\0") !== [...expected.tools].toSorted().join("\0")) {
        return yield* new McpDockerError({ reason: "invalid-profile", message: `Docker MCP profile server ${expected.id} differs from the Positronic specification` })
      }
    }
  })

  const reconcile = Effect.fn("McpDocker.profileReconcile")(function* (projectPath: string) {
    const root = yield* projectRoot(projectPath)
    if (!(yield* Effect.promise(() => Bun.file(`${root}/.positronic/project.json`).exists()))) {
      return yield* new McpDockerError({ reason: "not-found", message: "MCP reconciliation requires a Positronic project" })
    }
    return yield* store.withLock(reconcileLockPath(root), () => Effect.gen(function* () {
      const projected = yield* validate(root)
      if (projected.servers.length === 0) return yield* new McpDockerError({ reason: "invalid-profile", message: "cannot reconcile an empty MCP profile" })
      const contentHash = createHash("sha256").update(JSON.stringify(projected.servers)).digest("hex")
      const profile = `${projected.dockerProfile}-${contentHash.slice(0, 12)}`
      const markerPath = managedProfilePath(root)
      const previous = yield* store.readManagedProfile(markerPath)
      if (previous && (previous.projectPath !== root || !previous.profile.startsWith(`${projected.dockerProfile}-`))) {
        return yield* new McpDockerError({ reason: "invalid-profile", message: "Docker MCP profile marker belongs to another project" })
      }
      const audit = (result: string) => store.appendAudit(mcpAuditPath(paths), {
        ts: new Date().toISOString(), capability: "experimental.positronic.mcp.profile.reconcile", invoker: "operator",
        project: root, profile, decision: result === "denied" ? "deny" : "allow", result,
      })
      const listed = yield* adapter.profileListJson().pipe(Effect.mapError((cause) => new McpDockerError({ reason: "docker", message: cause.message })))
      const value = yield* Effect.try({
        try: () => JSON.parse(listed),
        catch: () => new McpDockerError({ reason: "docker", message: "Docker MCP returned invalid profile list JSON" }),
      })
      const entries = Schema.decodeUnknownOption(Schema.Array(Schema.Struct({ id: Schema.String })))(value)
      if (entries._tag === "None") return yield* new McpDockerError({ reason: "docker", message: "Docker MCP returned an invalid profile list" })
      const exists = entries.value.some((entry) => entry.id === profile)
      if (exists && (previous?.profile !== profile || previous.contentHash !== contentHash)) {
        yield* audit("denied")
        return yield* new McpDockerError({ reason: "invalid-profile", message: "Docker MCP profile name is already in use without a matching ownership marker" })
      }
      const marker = { schemaVersion: 1 as const, projectPath: root, profile, contentHash }
      if (exists) {
        yield* verifyDockerProfile(profile, projected)
        yield* audit("verified")
        return marker
      }
      yield* audit("started")
      let created = false
      const applied = Effect.gen(function* () {
        yield* adapter.profileCreate(profile).pipe(Effect.mapError((cause) => new McpDockerError({ reason: "docker", message: cause.message })))
        created = true
        for (const server of projected.servers) {
          yield* adapter.profileAdd(profile, `catalog://${server.catalog}/${server.id}`).pipe(Effect.mapError((cause) => new McpDockerError({ reason: "docker", message: cause.message })))
          yield* adapter.profileDisableAll(profile, server.id).pipe(Effect.mapError((cause) => new McpDockerError({ reason: "docker", message: cause.message })))
          for (const tool of server.tools) {
            yield* adapter.profileEnableTool(profile, server.id, tool).pipe(Effect.mapError((cause) => new McpDockerError({ reason: "docker", message: cause.message })))
          }
        }
        yield* verifyDockerProfile(profile, projected)
        const current = yield* validate(root)
        if (JSON.stringify(current) !== JSON.stringify(projected)) {
          return yield* new McpDockerError({ reason: "invalid-profile", message: "MCP profile specification changed during reconciliation" })
        }
        yield* store.writeManagedProfile(markerPath, marker)
      }).pipe(Effect.catch((error) => Effect.gen(function* () {
        const cleaned = created ? yield* adapter.profileDelete(profile).pipe(Effect.match({ onFailure: () => false, onSuccess: () => true })) : true
        yield* audit("failed").pipe(Effect.ignore)
        if (!cleaned) return yield* new McpDockerError({ reason: "docker", message: "Docker MCP reconciliation failed and the new profile could not be removed" })
        return yield* error
      }))).pipe(Effect.uninterruptible)
      yield* applied
      yield* audit("committed")
      return marker
    }))
  })

  return {
    managedServers,
    managed: (projectPath) => store.readManagedProfile(managedProfilePath(resolve(projectPath))),
    catalogs,
    catalog: Effect.fn("McpDocker.catalog")(function* (reference: string) {
      const found = (yield* catalogs()).find((item) => item.ref === reference)
      if (!found) return yield* new McpDockerError({ reason: "not-found", message: "MCP catalog not found" })
      return found
    }),
    servers,
    server: Effect.fn("McpDocker.server")(function* (reference: string, server: string) {
      const entries = yield* servers(reference)
      if (!entries.some((item) => item.name === server)) return yield* new McpDockerError({ reason: "not-found", message: "MCP server not found" })
      const detail = yield* adapter.catalogInspect(reference, server).pipe(Effect.mapError(dockerError))
      return yield* decodeDocker(detail, Schema.decodeUnknownOption(DockerCatalogServerDetail), "server")
    }),
    profiles,
    profile: Effect.fn("McpDocker.profile")(function* (profile: string) {
      if (!(yield* profiles()).some((item) => item.id === profile)) {
        return yield* new McpDockerError({ reason: "not-found", message: "MCP profile not found" })
      }
      const output = yield* adapter.profileShowJson(profile).pipe(Effect.mapError(dockerError))
      return yield* decodeDocker(output, Schema.decodeUnknownOption(DockerProfileDetail), "profile")
    }),
    catalogList: () => adapter.catalogList().pipe(Effect.mapError((cause) => new McpDockerError({ reason: "docker", message: cause.message }))),
    catalogShow: Effect.fn("McpDocker.catalogShow")(function* (reference: string) {
      const output = yield* adapter.catalogListJson().pipe(Effect.mapError((cause) => new McpDockerError({ reason: "docker", message: cause.message })))
      const value = yield* Effect.try({
        try: () => JSON.parse(output),
        catch: () => new McpDockerError({ reason: "docker", message: "Docker MCP returned invalid catalog list JSON" }),
      })
      const decoded = Schema.decodeUnknownOption(Schema.Array(DockerCatalogIdentity))(value)
      if (decoded._tag === "None") return yield* new McpDockerError({ reason: "docker", message: "Docker MCP returned an invalid catalog list" })
      const catalog = decoded.value.find((item) => item.ref === reference)
      if (!catalog) return yield* new McpDockerError({ reason: "not-found", message: `MCP catalog not found: ${reference}` })
      return JSON.stringify(catalog, null, 2)
    }),
    catalogVerify: verifyCatalog,
    catalogServers: (reference) => adapter.catalogServers(reference).pipe(Effect.mapError((cause) => new McpDockerError({ reason: "docker", message: cause.message }))),
    serverInspect: (reference, server) => adapter.catalogInspect(reference, server).pipe(Effect.mapError((cause) => new McpDockerError({ reason: "docker", message: cause.message }))),
    profileList: () => adapter.profileList().pipe(Effect.mapError((cause) => new McpDockerError({ reason: "docker", message: cause.message }))),
    profileShow: (profile) => adapter.profileShow(profile).pipe(Effect.mapError((cause) => new McpDockerError({ reason: "docker", message: cause.message }))),
    profilePreview: preview,
    profileValidate: validate,
    profileReconcile: reconcile,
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
      const raw = yield* Effect.tryPromise({
        try: async () => (await Bun.file(registryPath(paths)).exists()) ? Bun.file(registryPath(paths)).json() : undefined,
        catch: (cause) => new McpDockerError({ reason: "io", message: message(cause) }),
      })
      if (raw && typeof raw === "object" && "schemaVersion" in raw && raw.schemaVersion === 2) {
        const effective = yield* Effect.tryPromise({
          try: () => managedServers.effective(root),
          catch: (cause) => cause instanceof McpDockerError ? cause : new McpDockerError({ reason: "io", message: message(cause) }),
        })
        const legacy = yield* Effect.tryPromise({
          try: () => managedServers.legacyActive(root),
          catch: (cause) => cause instanceof McpDockerError ? cause : new McpDockerError({ reason: "io", message: message(cause) }),
        })
        return {
          ...Object.fromEntries(legacy.map((item) => [item.id, { type: "local" as const, command: ["docker", ...broker.command(item)], enabled: true as const }])),
          ...Object.fromEntries(Object.entries(effective).map(([id, item]) => [id, { type: "local" as const, command: item.command, enabled: true as const }])),
        }
      }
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
