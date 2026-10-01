import { mkdir, open, readFile, rename, stat, writeFile, cp, rm, realpath, access, readdir } from "node:fs/promises"
import { constants } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { Schema } from "effect"
import { Paths } from "@positronic/projects"
import { activationPath, mcpAuditPath, registryPath } from "./paths"
import {
  Activation,
  InstalledServer,
  Manifest,
  McpDockerError,
  Registry,
  RegistryV2,
  ServerConfig,
  type ImageSource,
  type ManagedServerStatus,
  validateManifest,
} from "./schema"

const idPattern = /^[a-z0-9][a-z0-9_-]{0,62}$/
const imageIDPattern = /^sha256:[a-f0-9]{64}$/
const pinnedPattern = /^[^\s@]+@sha256:[a-f0-9]{64}$/
const toolPattern = /^[a-zA-Z0-9_.-]+$/

export type InstallInput = Pick<InstalledServer, "id" | "displayName" | "description" | "version" | "scope"> & {
  source: ImageSource
}

export class ManagedServers {
  constructor(
    private readonly paths: Paths.PositronicPaths,
    private readonly inspectImage: (image: string) => Promise<{ Id: string; RepoDigests?: readonly string[] }> = inspectDockerImage,
  ) {}

  async registry(): Promise<RegistryV2> {
    const file = registryPath(this.paths)
    const value = await readJson(file)
    if (value === undefined) return { schemaVersion: 2, servers: [] }
    const decoded = Schema.decodeUnknownOption(RegistryV2)(value)
    if (decoded._tag === "Some") {
      validateRegistry(decoded.value)
      return decoded.value
    }
    if (Schema.decodeUnknownOption(Registry)(value)._tag === "Some") {
      throw error("invalid-manifest", "MCP registry v1 requires migration before managed-server mutations", file)
    }
    throw error("invalid-manifest", "invalid MCP server registry", file)
  }

  async list(): Promise<InstalledServer[]> {
    return [...(await this.registry()).servers]
  }

  async inspect(id: string): Promise<InstalledServer> {
    return requireServer(await this.registry(), id)
  }

  async config(id: string, projectRoot?: string): Promise<ServerConfig | undefined> {
    const server = await this.inspect(id)
    const file = this.configPath(server, projectRoot)
    const value = await readJson(file)
    if (value === undefined) return undefined
    const decoded = Schema.decodeUnknownOption(ServerConfig)(value)
    if (decoded._tag === "None" || decoded.value.serverId !== id) throw error("invalid-profile", "invalid MCP server configuration", file)
    validateConfig(decoded.value)
    if (server.configurationId && decoded.value.configurationId !== server.configurationId) return undefined
    return decoded.value
  }

  async status(id: string, projectRoot?: string): Promise<ManagedServerStatus> {
    const server = await this.inspect(id)
    if (server.legacy && server.legacyEnabled !== false) return { status: "legacy-active" }
    if (!server.activated) return { status: "disabled" }
    if (server.scope === "local" && (!projectRoot || !(await Bun.file(join(resolve(projectRoot), ".positronic", "project.json")).exists()) ||
      !server.allowedProjects.some((project) => project.projectRoot === resolve(projectRoot) && project.projectKey === Paths.projectKeyForPath(projectRoot)))) return { status: "unassigned" }
    const config = await this.config(id, server.scope === "local" ? projectRoot : undefined).catch((cause) => {
      if (cause instanceof Error) return cause
      return new Error(String(cause))
    })
    if (config instanceof Error) return { status: "error", reason: config.message }
    if (!config) return { status: "pending-configuration" }
    try {
      await checkMounts(config)
      await this.checkImage(server.source)
    } catch (cause) {
      if (cause instanceof McpDockerError && cause.reason === "docker") return { status: "image-missing", reason: cause.message }
      return { status: "error", reason: cause instanceof Error ? cause.message : String(cause) }
    }
    if (!config.allowedTools.length) return { status: "pending-tools" }
    return { status: "ready" }
  }

  async install(input: InstallInput): Promise<InstalledServer> {
    if (!idPattern.test(input.id)) throw error("invalid-manifest", "invalid server ID")
    await this.checkImage(input.source)
    return this.mutate("install", input.id, async (registry) => {
      if (registry.servers.some((server) => server.id === input.id) || registry.legacyManifests?.some((item) => item.id === input.id)) {
        throw error("invalid-manifest", "server ID already exists")
      }
      const server: InstalledServer = {
        ...input, transport: "stdio", activated: false, allowedProjects: [], revision: 1, configurationId: crypto.randomUUID(),
      }
      validateServer(server)
      return { registry: { ...registry, servers: [...registry.servers, server] }, result: server }
    })
  }

  async activate(id: string, activated: boolean, revision: number): Promise<InstalledServer> {
    return this.update(id, revision, "activation", (server) => ({ ...server, activated, ...(server.legacy ? { legacyEnabled: activated } : {}) }))
  }

  async scope(id: string, scope: "global" | "local", revision: number): Promise<InstalledServer> {
    return this.update(id, revision, "scope", (server) => server.scope === scope
      ? server
      : { ...server, scope, allowedProjects: [], configurationId: crypto.randomUUID() })
  }

  async image(id: string, source: ImageSource, revision: number): Promise<InstalledServer> {
    await this.checkImage(source)
    return this.update(id, revision, "image", (server) => ({ ...server, source, configurationId: crypto.randomUUID() }))
  }

  async metadata(id: string, input: Pick<InstalledServer, "displayName" | "description" | "version">, revision: number): Promise<InstalledServer> {
    return this.update(id, revision, "metadata", (server) => ({ ...server, ...input }))
  }

  async promote(id: string, revision: number): Promise<InstalledServer> {
    const server = await this.inspect(id)
    if (!server.legacy) return server
    if (server.scope === "global") {
      if (!(await this.config(id))) throw error("invalid-profile", "configure the global server before promotion")
    } else {
      if (!server.allowedProjects.length) throw error("invalid-profile", "assign a project before promotion")
      for (const project of server.allowedProjects) {
        if (!(await this.config(id, project.projectRoot))) throw error("invalid-profile", `configure project ${project.projectRoot} before promotion`)
      }
    }
    await this.checkImage(server.source)
    return this.update(id, revision, "promote", (previous) => ({ ...previous, legacy: false }))
  }

  async allowProject(id: string, project: { projectKey: string; projectRoot: string }, revision: number): Promise<InstalledServer> {
    return this.update(id, revision, "allow-project", (server) => {
      if (server.scope !== "local") throw error("invalid-profile", "only local servers accept project assignments")
      const allowedProjects = server.allowedProjects.filter((item) => item.projectKey !== project.projectKey)
      return { ...server, allowedProjects: [...allowedProjects, project] }
    })
  }

  async revokeProject(id: string, projectKey: string, revision: number): Promise<InstalledServer> {
    return this.update(id, revision, "revoke-project", (server) => ({
      ...server, allowedProjects: server.allowedProjects.filter((item) => item.projectKey !== projectKey),
    }))
  }

  async saveConfig(id: string, projectRoot: string | undefined, input: Omit<ServerConfig, "schemaVersion" | "serverId" | "revision">, revision: number): Promise<ServerConfig> {
    return this.locked(async () => {
      const server = requireServer(await this.registry(), id)
      const file = this.configPath(server, projectRoot)
      const previous = await this.config(id, projectRoot)
      if ((previous?.revision ?? 0) !== revision) throw error("invalid-profile", "MCP configuration revision conflict", file)
      const next: ServerConfig = { ...input, schemaVersion: 2, serverId: id, revision: revision + 1, configurationId: server.configurationId }
      validateConfig(next)
      await checkMounts(next)
      await this.audit("config", id, "started", projectRoot)
      await writeJson(file, next)
      await this.audit("config", id, "committed", projectRoot)
      return next
    })
  }

  async delete(id: string, revision: number, confirmation: string): Promise<{ backup: string }> {
    if (confirmation !== id) throw error("invalid-profile", "type the server ID to confirm deletion")
    return this.locked(async () => {
      const registry = await this.registry()
      const server = requireServer(registry, id)
      if (server.revision !== revision) throw error("invalid-profile", "MCP server revision conflict")
      const backup = join(this.paths.home, "mcp", "backups", `${new Date().toISOString().replaceAll(":", "-")}-${id}-${crypto.randomUUID().slice(0, 8)}`)
      await mkdir(backup, { recursive: true, mode: 0o700 })
      await writeJson(join(backup, "server.json"), server)
      const legacy = registry.legacyManifests?.find((item) => item.id === id)
      if (legacy) await writeJson(join(backup, "legacy.json"), legacy)
      const locations = [this.configPath({ ...server, scope: "global" }), ...server.allowedProjects.map((project) => this.configPath({ ...server, scope: "local" }, project.projectRoot))]
      for (const [index, file] of locations.entries()) {
        if (await Bun.file(file).exists()) await cp(file, join(backup, `config-${index}.json`))
      }
      await this.audit("delete", id, "started")
      await writeJson(registryPath(this.paths), {
        ...registry,
        servers: registry.servers.filter((item) => item.id !== id),
        legacyManifests: registry.legacyManifests?.filter((item) => item.id !== id),
      })
      for (const file of locations) if (await Bun.file(file).exists()) await rm(file)
      await this.audit("delete", id, "committed")
      return { backup }
    })
  }

  async restore(backup: string): Promise<InstalledServer> {
    const base = await realpath(join(this.paths.home, "mcp", "backups"))
    const location = await realpath(backup)
    if (!location.startsWith(base + "/")) throw error("invalid-profile", "MCP backup is outside the private backup directory")
    const value = await readJson(join(location, "server.json"))
    const decoded = Schema.decodeUnknownOption(InstalledServer)(value)
    if (decoded._tag === "None") throw error("invalid-profile", "invalid MCP server backup")
    const server = decoded.value
    validateServer(server)
    const legacyValue = await readJson(join(location, "legacy.json"))
    const legacy = legacyValue === undefined ? undefined : Schema.decodeUnknownOption(Manifest)(legacyValue)
    if (legacyValue !== undefined && (legacy?._tag !== "Some" || validateManifest(legacy.value))) throw error("invalid-manifest", "invalid legacy MCP manifest backup")
    await this.checkImage(server.source)
    return this.locked(async () => {
      const registry = await this.registry()
      if (registry.servers.some((item) => item.id === server.id)) throw error("invalid-profile", "MCP server ID already exists")
      if (legacy?._tag === "Some" && registry.legacyManifests?.some((item) => item.id === server.id)) throw error("invalid-profile", "legacy MCP manifest ID already exists")
      const locations = [this.configPath({ ...server, scope: "global" }), ...server.allowedProjects.map((project) => this.configPath({ ...server, scope: "local" }, project.projectRoot))]
      await this.audit("restore", server.id, "started")
      for (const [index, file] of locations.entries()) {
        const saved = await readJson(join(location, `config-${index}.json`))
        if (saved === undefined) continue
        const config = Schema.decodeUnknownOption(ServerConfig)(saved)
        if (config._tag === "None" || config.value.serverId !== server.id) throw error("invalid-profile", "invalid MCP configuration backup")
        validateConfig(config.value)
        await writeJson(file, config.value)
      }
      await writeJson(registryPath(this.paths), {
        ...registry,
        servers: [...registry.servers, server],
        legacyManifests: legacy?._tag === "Some" ? [...(registry.legacyManifests ?? []), legacy.value] : registry.legacyManifests,
      })
      await this.audit("restore", server.id, "committed")
      return server
    })
  }

  async effective(projectRoot: string): Promise<Record<string, { command: readonly string[]; tools: readonly string[] }>> {
    const registry = await this.registry()
    const root = resolve(projectRoot)
    const projectKey = (await Bun.file(join(root, ".positronic", "project.json")).exists())
      ? Paths.projectKeyForPath(root)
      : undefined
    const candidates = registry.servers.filter((server) => server.activated && !server.legacy &&
      (server.scope === "global" || !!projectKey && server.allowedProjects.some((project) => project.projectKey === projectKey && project.projectRoot === root)))
    const entries = await Promise.allSettled(candidates.map(async (server) => {
      const config = await this.config(server.id, server.scope === "local" ? root : undefined)
      if (!config?.allowedTools.length) return undefined
      await checkMounts(config)
      await this.checkImage(server.source)
      return [server.id, { command: this.command(server, config), tools: config.allowedTools }] as const
    }))
    return Object.fromEntries(entries.flatMap((entry) => entry.status === "fulfilled" && entry.value ? [entry.value] : []))
  }

  async authorize(projectRoot: string, id: string, tool: string): Promise<void> {
    const root = resolve(projectRoot)
    try {
      const server = (await this.registry()).servers.find((item) => item.id === id)
      if (!server || !server.activated) throw error("invalid-profile", "MCP server is not active")
      if (server.scope === "local") {
        const key = Paths.projectKeyForPath(root)
        if (!(await Bun.file(join(root, ".positronic", "project.json")).exists()) || !server.allowedProjects.some((project) => project.projectKey === key && project.projectRoot === root)) {
          throw error("invalid-profile", "MCP server is not allowed in this project")
        }
      }
      const config = await this.config(id, server.scope === "local" ? root : undefined)
      if (!config?.allowedTools.includes(tool)) throw error("invalid-profile", "MCP tool is not allowed")
      await checkMounts(config)
      await this.checkImage(server.source)
      await this.audit("call", id, "allowed", root, tool)
    } catch (cause) {
      await this.audit("call", id, "denied", root, tool)
      throw cause
    }
  }

  async recordCallResult(projectRoot: string, id: string, tool: string, result: "succeeded" | "failed"): Promise<void> {
    await this.audit("call", id, result, resolve(projectRoot), tool)
  }

  command(server: InstalledServer, config: ServerConfig): readonly string[] {
    return [
      "docker", "run", "--pull=never", "--rm", "--init", "--interactive",
      "--network", config.network,
      ...config.mounts.flatMap((mount) => ["--mount", `type=bind,src=${mount.source},dst=${mount.target}${mount.readonly ? ",readonly" : ""}`]),
      server.source.type === "local-image" ? server.source.imageId : server.source.reference,
    ]
  }

  async discoveryCommand(id: string, projectRoot?: string): Promise<readonly string[]> {
    const server = await this.inspect(id)
    const config = await this.config(id, projectRoot)
    if (!config) throw error("invalid-profile", "configure the server before discovering tools")
    await checkMounts(config)
    await this.checkImage(server.source)
    return this.command(server, config)
  }

  async checkImage(source: ImageSource): Promise<string> {
    validateSource(source)
    const image = source.type === "local-image" ? source.imageId : source.reference
    const actual = await this.inspectImage(image)
    if ((source.type === "local-image" && actual.Id !== source.imageId) ||
      (source.type === "pinned-image" && !actual.RepoDigests?.includes(source.reference))) throw error("docker", "MCP image identity differs from inventory")
    return actual.Id
  }

  async migrate(dryRun = true): Promise<{ servers: string[]; backup?: string }> {
    return this.locked(async () => {
      const file = registryPath(this.paths)
      const value = await readJson(file)
      if (value === undefined) return { servers: [] }
      if (Schema.decodeUnknownOption(RegistryV2)(value)._tag === "Some") return { servers: [] }
      const legacy = Schema.decodeUnknownOption(Registry)(value)
      if (legacy._tag === "None") throw error("invalid-manifest", "invalid legacy MCP registry", file)
      for (const manifest of legacy.value.manifests) {
        const invalid = validateManifest(manifest)
        if (invalid) throw invalid
      }
      const servers = legacy.value.manifests.map((manifest): InstalledServer => ({
        id: manifest.id, displayName: manifest.displayName, description: manifest.description,
        version: manifest.version, source: { type: "pinned-image", reference: manifest.runtime.image },
        transport: "stdio", activated: false, scope: manifest.scope === "global" ? "global" : "local",
        allowedProjects: [], revision: 1, configurationId: crypto.randomUUID(), legacy: true, legacyEnabled: true, capabilities: manifest.capabilities,
      }))
      if (dryRun) return { servers: servers.map((server) => server.id) }
      const backup = join(this.paths.home, "mcp", "backups", `registry-v1-${new Date().toISOString().replaceAll(":", "-")}-${crypto.randomUUID().slice(0, 8)}`)
      await mkdir(backup, { recursive: true, mode: 0o700 })
      await cp(file, join(backup, "registry.json"))
      const projectRoot = Paths.projectsRoot(this.paths)
      const projectEntries = await readdir(projectRoot, { withFileTypes: true }).catch(() => [])
      const projects: { projectKey: string; projectRoot: string }[] = []
      for (const entry of projectEntries) {
        if (!entry.isDirectory()) continue
        const root = join(projectRoot, entry.name)
        if (!(await Bun.file(join(root, ".positronic", "project.json")).exists())) continue
        const activation = activationPath(root)
        if (!(await Bun.file(activation).exists())) continue
        const projectKey = Paths.projectKeyForPath(root)
        await mkdir(join(backup, "projects", projectKey), { recursive: true, mode: 0o700 })
        await cp(activation, join(backup, "projects", projectKey, "mcp.json"))
        projects.push({ projectKey, projectRoot: root })
      }
      await writeJson(join(backup, "projects.json"), projects)
      await this.audit("migrate", "registry", "started")
      await writeJson(file, { schemaVersion: 2, servers, legacyManifests: legacy.value.manifests } satisfies RegistryV2)
      await this.audit("migrate", "registry", "committed")
      return { servers: servers.map((server) => server.id), backup }
    })
  }

  async rollbackMigration(backup: string): Promise<{ restored: string[] }> {
    const base = await realpath(join(this.paths.home, "mcp", "backups"))
    const location = await realpath(backup)
    if (!location.startsWith(base + "/")) throw error("invalid-profile", "MCP backup is outside the private backup directory")
    const old = Schema.decodeUnknownOption(Registry)(await readJson(join(location, "registry.json")))
    if (old._tag === "None") throw error("invalid-manifest", "invalid MCP v1 registry backup")
    const list = Schema.decodeUnknownOption(Schema.Array(Schema.Struct({ projectKey: Schema.String, projectRoot: Schema.String })))(await readJson(join(location, "projects.json")))
    if (list._tag === "None") throw error("invalid-profile", "invalid MCP project activation backup")
    return this.locked(async () => {
      const current = await this.registry()
      if (current.servers.some((server) => !server.legacy) ||
        current.servers.map((server) => server.id).toSorted().join("\0") !== old.value.manifests.map((manifest) => manifest.id).toSorted().join("\0")) {
        throw error("invalid-profile", "rollback refused after a server was promoted or added")
      }
      await this.audit("migration-rollback", "registry", "started")
      for (const project of list.value) {
        if (Paths.projectKeyForPath(project.projectRoot) !== project.projectKey ||
          !(await Bun.file(join(project.projectRoot, ".positronic", "project.json")).exists())) throw error("invalid-profile", "project identity changed since MCP backup")
        const saved = await readJson(join(location, "projects", project.projectKey, "mcp.json"))
        const activation = Schema.decodeUnknownOption(Activation)(saved)
        if (activation._tag === "None") throw error("invalid-activation", "invalid MCP activation backup")
        await writeJson(activationPath(project.projectRoot), activation.value)
      }
      await writeJson(registryPath(this.paths), old.value)
      await this.audit("migration-rollback", "registry", "committed")
      return { restored: old.value.manifests.map((manifest) => manifest.id) }
    })
  }

  async legacyActive(root: string): Promise<Manifest[]> {
    const registry = await this.registry()
    if (!registry.legacyManifests?.length) return []
    const raw = await readJson(activationPath(root))
    const activation = Schema.decodeUnknownOption(Activation)(raw ?? { schemaVersion: 1, active: [] })
    if (activation._tag === "None") throw error("invalid-activation", "invalid legacy MCP activation")
    if (activation.value.profiles && Object.keys(activation.value.profiles).length) throw error("invalid-activation", "legacy MCP secret profiles require a resolver")
    return registry.legacyManifests.filter((manifest) => activation.value.active.includes(manifest.id) &&
      registry.servers.some((server) => server.id === manifest.id && server.legacy && server.legacyEnabled !== false))
  }

  private configPath(server: InstalledServer, projectRoot?: string): string {
    if (!idPattern.test(server.id)) throw error("invalid-profile", "invalid server ID")
    if (server.scope === "global") return join(this.paths.home, "mcp", "servers", `${server.id}.json`)
    if (!projectRoot || !server.allowedProjects.some((item) => item.projectRoot === resolve(projectRoot))) {
      throw error("invalid-profile", "project is not assigned to this local MCP server")
    }
    return join(resolve(projectRoot), ".positronic", "mcp", "servers", `${server.id}.json`)
  }

  private async update(id: string, revision: number, action: string, change: (server: InstalledServer) => InstalledServer): Promise<InstalledServer> {
    return this.mutate(action, id, async (registry) => {
      const previous = requireServer(registry, id)
      if (previous.revision !== revision) throw error("invalid-profile", "MCP server revision conflict")
      const next = { ...change(previous), revision: revision + 1 }
      validateServer(next)
      return {
        registry: { ...registry, servers: registry.servers.map((item) => item.id === id ? next : item) },
        result: next,
      }
    })
  }

  private async mutate<A>(action: string, id: string, change: (registry: RegistryV2) => Promise<{ registry: RegistryV2; result: A }>): Promise<A> {
    return this.locked(async () => {
      const output = await change(await this.registry())
      validateRegistry(output.registry)
      await this.audit(action, id, "started")
      await writeJson(registryPath(this.paths), output.registry)
      await this.audit(action, id, "committed")
      return output.result
    })
  }

  private async audit(action: string, id: string, result: string, project?: string, tool?: string): Promise<void> {
    const file = mcpAuditPath(this.paths)
    await mkdir(dirname(file), { recursive: true, mode: 0o700 })
    const handle = await open(file, "a", 0o600)
    try {
      await handle.writeFile(JSON.stringify({ ts: new Date().toISOString(), capability: `experimental.positronic.mcp.server.${action}`, id, result, project, tool }) + "\n")
      await handle.sync()
    } finally { await handle.close() }
  }

  private async locked<A>(run: () => Promise<A>): Promise<A> {
    const file = join(this.paths.home, "mcp", "registry.lock")
    await mkdir(dirname(file), { recursive: true, mode: 0o700 })
    for (let attempt = 0; attempt < 100; attempt++) {
      const handle = await open(file, "wx", 0o600).catch((cause: NodeJS.ErrnoException) => {
        if (cause.code === "EEXIST") return undefined
        throw cause
      })
      if (handle) {
        try {
          await handle.writeFile(JSON.stringify({ pid: process.pid, at: Date.now() }))
          await handle.close()
          return await run()
        } finally {
          await handle.close().catch(() => {})
          await rm(file, { force: true })
        }
      }
      const owner = await readJson(file).catch(() => undefined) as { pid?: number; at?: number } | undefined
      if (owner?.pid && owner.pid !== process.pid && !alive(owner.pid)) {
        await rm(file, { force: true })
        continue
      }
      if (!owner?.pid && (Date.now() - (await stat(file)).mtimeMs) > 1_000) {
        await rm(file, { force: true })
        continue
      }
      await Bun.sleep(25)
    }
    throw error("io", "MCP inventory is busy", file)
  }
}

function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true } catch (cause) { return (cause as NodeJS.ErrnoException).code === "EPERM" }
}

function error(reason: McpDockerError["reason"], message: string, path?: string): McpDockerError {
  return new McpDockerError({ reason, message, path })
}

function requireServer(registry: RegistryV2, id: string): InstalledServer {
  const server = registry.servers.find((item) => item.id === id)
  if (!server) throw error("not-found", `MCP server not found: ${id}`)
  return server
}

function validateSource(source: ImageSource): void {
  if (source.type === "local-image" && imageIDPattern.test(source.imageId)) return
  if (source.type === "pinned-image" && pinnedPattern.test(source.reference)) return
  throw error("invalid-manifest", "MCP image must use a full local ID or pinned OCI reference")
}

function validateServer(server: InstalledServer): void {
  if (!idPattern.test(server.id) || !Number.isSafeInteger(server.revision) || server.revision < 1 ||
    (server.configurationId !== undefined && !/^[a-f0-9-]{36}$/.test(server.configurationId))) throw error("invalid-manifest", "invalid MCP server identity or revision")
  validateSource(server.source)
  if (server.scope === "global" && server.allowedProjects.length) throw error("invalid-manifest", "global MCP server cannot have project assignments")
  if (new Set(server.allowedProjects.map((project) => project.projectKey)).size !== server.allowedProjects.length ||
    server.allowedProjects.some((project) => !project.projectRoot.startsWith("/") || !project.projectKey)) throw error("invalid-manifest", "invalid MCP project assignments")
}

function validateRegistry(registry: RegistryV2): void {
  if (new Set(registry.servers.map((server) => server.id)).size !== registry.servers.length) throw error("invalid-manifest", "duplicate MCP server ID")
  registry.servers.forEach(validateServer)
  if (registry.legacyManifests) {
    if (new Set(registry.legacyManifests.map((manifest) => manifest.id)).size !== registry.legacyManifests.length) throw error("invalid-manifest", "duplicate legacy MCP manifest ID")
    for (const manifest of registry.legacyManifests) {
      const invalid = validateManifest(manifest)
      if (invalid) throw invalid
    }
    if (registry.servers.some((server) => server.legacy && !registry.legacyManifests?.some((manifest) => manifest.id === server.id))) throw error("invalid-manifest", "legacy MCP server has no v1 manifest")
  }
}

function validateConfig(config: ServerConfig): void {
  if (!Number.isSafeInteger(config.revision) || config.revision < 1 ||
    (config.configurationId !== undefined && !/^[a-f0-9-]{36}$/.test(config.configurationId)) ||
    new Set(config.allowedTools).size !== config.allowedTools.length || config.allowedTools.some((tool) => !toolPattern.test(tool)) ||
    config.mounts.some((mount) => !mount.source.startsWith("/") || !mount.target.startsWith("/") || mount.source.split("/").includes("..") || mount.target.split("/").includes(".."))) {
    throw error("invalid-profile", "invalid MCP server configuration")
  }
}

async function checkMounts(config: ServerConfig): Promise<void> {
  for (const mount of config.mounts) {
    await stat(mount.source).catch(() => { throw error("invalid-profile", `mount source does not exist: ${mount.source}`) })
    await access(mount.source, mount.readonly ? constants.R_OK : constants.R_OK | constants.W_OK).catch(() => {
      throw error("invalid-profile", `mount source is not accessible: ${mount.source}`)
    })
  }
}

async function readJson(file: string): Promise<unknown> {
  if (!(await Bun.file(file).exists())) return undefined
  return JSON.parse(await readFile(file, "utf8")) as unknown
}

async function writeJson(file: string, value: unknown): Promise<void> {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 })
  const temporary = join(dirname(file), `.${crypto.randomUUID()}.tmp`)
  await writeFile(temporary, JSON.stringify(value, null, 2) + "\n", { mode: 0o600 })
  await rename(temporary, file)
}

async function inspectDockerImage(image: string): Promise<{ Id: string; RepoDigests?: readonly string[] }> {
  const proc = Bun.spawn(["docker", "image", "inspect", image, "--format", "{{json .}}"], { stdout: "pipe", stderr: "pipe" })
  const [stdout, stderr, status] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited])
  if (status !== 0) throw error("docker", stderr.trim() || "MCP image is not present")
  const parsed = Schema.decodeUnknownOption(Schema.Struct({ Id: Schema.String, RepoDigests: Schema.optional(Schema.Array(Schema.String)) }))(JSON.parse(stdout))
  if (parsed._tag === "None") throw error("docker", "Docker returned invalid image metadata")
  return parsed.value
}
