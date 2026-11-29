import { mkdir, open, readFile, rename, stat, lstat, writeFile, cp, rm, realpath, access, chmod, readdir } from "node:fs/promises"
import { constants } from "node:fs"
import { dirname, isAbsolute, join, relative, resolve } from "node:path"
import { createHash } from "node:crypto"
import { Schema } from "effect"
import { RequestPolicy } from "./request-policy"
import { CapabilitiesLock } from "./capabilities-lock"
import { LocalImageAuthorization } from "./local-image-authorization"
import { ContainerResources } from "./container-resources"
import { Paths } from "@positronic/projects"
import { mcpAuditPath, registryPath } from "./paths"
import { Executions, homeIdentity, isManagedCommand } from "./execution"
import { dockerEnabled, request } from "./bridge"
import { fileLock } from "./file-lock"
import { diagnoseRegistry } from "./registry-diagnostic"
import {
  InstalledServer,
  McpDockerError,
  RegistryV2,
  ServerConfig,
  type ImageSource,
  type ManagedServerStatus,
} from "./schema"

const idPattern = /^[a-z0-9][a-z0-9_-]{0,62}$/
const imageIDPattern = /^sha256:[a-f0-9]{64}$/
const pinnedPattern = /^[^\s@]+@sha256:[a-f0-9]{64}$/
const toolPattern = /^[a-zA-Z0-9_.-]+$/

export type InstallInput = Pick<InstalledServer, "id" | "displayName" | "description" | "version" | "scope"> & {
  source: ImageSource
}

export type TransitionInput = {
  id: string
  targetScope: "global" | "local"
  expectedServerRevision: number
  projects: { projectKey: string; projectRoot: string }[]
  sourceProjectKey?: string
  mountDecisions?: Record<string, "reuse" | "omit">
  activateWhenReady: boolean
  saveDisabledDraft?: boolean
}

export type TransitionPreview = {
  proposal: TransitionInput
  previewToken: string
  before: { scope: "global" | "local"; projects: readonly { projectKey: string; projectRoot: string }[]; activated: boolean }
  after: { scope: "global" | "local"; projects: readonly { projectKey: string; projectRoot: string }[]; activated: boolean }
  sourceProfiles: { projectKey: string; config?: ServerConfig }[]
  destinationProfiles: { projectKey: string; config?: ServerConfig; availability: ManagedServerStatus["status"] }[]
  differences: { projectKey: string; network: boolean; tools: boolean; mounts: boolean; env: boolean; resources: boolean }[]
  warnings: string[]
  blockers: string[]
  imageId?: string
}

export type TransitionResult = { server: InstalledServer; backup: string; idempotencyKey: string }
export type RegistryRepair = "list" | "discard" | "rebuild"

export type LifecycleEvent = {
  attempt: string
  run?: string
  stage: "acquire" | "create" | "start" | "initialize" | "tools-list" | "close" | "resolve"
  code?: string
  stderr?: string
  stderrBytes?: number
  contexts?: readonly string[]
}

export function redactConfig(config: ServerConfig): ServerConfig {
  return { ...config, env: Object.fromEntries(Object.keys(config.env ?? {}).map((name) => [name, `\${${name}}`])) }
}

export function redactTransitionPreview(preview: TransitionPreview): TransitionPreview {
  return {
    ...preview,
    sourceProfiles: preview.sourceProfiles.map((item) => ({ ...item, config: item.config ? redactConfig(item.config) : undefined })),
    destinationProfiles: preview.destinationProfiles.map((item) => ({ ...item, config: item.config ? redactConfig(item.config) : undefined })),
  }
}

export async function projectRootForDirectory(directory: string): Promise<string | undefined> {
  let current = await realpath(directory).catch(() => undefined)
  while (current) {
    if (await Bun.file(join(current, ".positronic", "project.json")).exists()) return current
    const parent = dirname(current)
    if (parent === current) return undefined
    current = parent
  }
  return undefined
}

export class ManagedServers {
  private recovery?: ReturnType<Executions["recover"]>
  async execution(command: readonly string[], directory?: string) {
    const name = command.find((value) => value.startsWith("io.positronic.server-name="))?.slice("io.positronic.server-name=".length)
    const server = name ? (await this.registry().catch(() => undefined))?.servers.find((item) => item.id === name) : undefined
    const opened = await new Executions(this.paths.home).acquire(command, directory, { share: server?.scope === "global" })
    if (!opened.joined || !name) return opened
    try {
      await this.recordLifecycle(command, directory, "succeeded", {
        attempt: opened.holder,
        run: opened.run,
        stage: "acquire",
        code: "shared-execution",
        contexts: opened.contexts,
      })
    } catch (cause) {
      await opened.close()
      throw cause
    }
    return opened
  }

  ownsCommand(command: readonly string[]) {
    return isManagedCommand(this.paths.home, command)
  }

  recoverExecutions() {
    return new Executions(this.paths.home).recover()
  }

  async recordLifecycle(command: readonly string[], directory: string | undefined, result: "started" | "succeeded" | "failed", event: LifecycleEvent) {
    if (!this.ownsCommand(command)) throw new Error("Not a managed MCP command")
    const id = command.find((value) => value.startsWith("io.positronic.server-name="))?.slice("io.positronic.server-name=".length)
    if (!id || !idPattern.test(id)) throw new Error("Managed MCP server identity unavailable")
    await this.audit("lifecycle", id, result, directory, undefined, event)
  }

  async legacyServers(): Promise<string[]> {
    if (dockerEnabled()) return request<string[]>("legacy")
    const proc = Bun.spawn(["docker", "ps", "--all", "--filter", "label=percival.mcp-docker.managed-by", "--format", '{{.Label "percival.mcp-docker.server-id"}}'], {
      stdout: "pipe", stderr: "ignore", timeout: 5_000,
    })
    const [output, code] = await Promise.all([new Response(proc.stdout).text(), proc.exited])
    if (code !== 0) throw new Error("MCP legacy label inspection unavailable")
    return [...new Set(output.split(/\s+/).filter((id) => idPattern.test(id)))]
  }

  async localImages(): Promise<{ id: string; repository: string; tag: string }[]> {
    if (dockerEnabled()) return request("images")
    const child = Bun.spawn(["docker", "image", "ls", "--no-trunc", "--format", "{{json .}}"], { stdout: "pipe", stderr: "ignore", timeout: 10_000 })
    const [output, code] = await Promise.all([new Response(child.stdout).text(), child.exited])
    if (code !== 0) throw new Error("Docker image list failed")
    return output.split("\n").filter(Boolean).map((line) => {
      const image = Schema.decodeUnknownSync(Schema.Struct({ ID: Schema.String, Repository: Schema.String, Tag: Schema.String }))(JSON.parse(line))
      return { id: image.ID, repository: image.Repository, tag: image.Tag }
    })
  }

  constructor(
    private readonly paths: Paths.PositronicPaths,
    private readonly inspectImage: (image: string) => Promise<{ Id: string; RepoDigests?: readonly string[] }> = inspectDockerImage,
  ) {}

  async capabilitiesLock(): Promise<CapabilitiesLock.Lock> {
    const decoded = Schema.decodeUnknownOption(CapabilitiesLock.Lock)(await readJson(join(this.paths.home, "mcp", "capabilities.lock")))
    if (decoded._tag === "None") throw error("invalid-manifest", "Generate capabilities.lock from the approved index before acquisition or installation")
    if (new Set(decoded.value.apps.map((app) => app.id)).size !== decoded.value.apps.length) throw error("invalid-manifest", "Duplicate app in capabilities.lock")
    return decoded.value
  }

  async saveCapabilitiesLock(lock: CapabilitiesLock.Lock) {
    const decoded = Schema.decodeUnknownSync(CapabilitiesLock.Lock)(lock)
    return this.locked(async () => {
      await writeJson(join(this.paths.home, "mcp", "capabilities.lock"), decoded)
      await this.audit("lock", "index", "committed")
      return decoded
    })
  }

  async acquire(appId: string) {
    if (dockerEnabled()) return request<{ source: { type: "pinned-image"; reference: string }; snapshotSha256: string }>("pull", [appId])
    const lock = await this.capabilitiesLock()
    const app = lock.apps.find((app) => app.id === appId)
    if (!app) throw error("invalid-manifest", "MCP app is not authorized in capabilities.lock")
    await this.audit("acquire", app.id, "started")
    const proc = Bun.spawn(["docker", "pull", "--platform", app.platform, app.repositoryDigest], { stdout: "ignore", stderr: "ignore", timeout: 600_000 })
    if (await proc.exited !== 0) {
      await this.audit("acquire", app.id, "failed")
      throw error("docker", "MCP image acquisition failed")
    }
    await this.checkImage({ type: "pinned-image", reference: app.repositoryDigest })
    await this.audit("acquire", app.id, "committed")
    return { source: { type: "pinned-image" as const, reference: app.repositoryDigest }, snapshotSha256: lock.snapshotSha256 }
  }

  async localImageAuthorizations(): Promise<LocalImageAuthorization.Registry> {
    const value = await readJson(join(this.paths.home, "mcp", "local-image-authorizations.json"))
    if (value === undefined) return { schemaVersion: 1, revision: 0, images: [] }
    const decoded = Schema.decodeUnknownOption(LocalImageAuthorization.Registry)(value)
    if (decoded._tag === "None" || !Number.isSafeInteger(decoded.value.revision) ||
      new Set(decoded.value.images.map((image) => image.imageId)).size !== decoded.value.images.length) {
      throw error("invalid-manifest", "Invalid local image authorization registry")
    }
    return decoded.value
  }

  async authorizeLocalImage(imageId: string, revision: number) {
    return this.changeLocalImageAuthorization(imageId, revision, true)
  }

  async revokeLocalImage(imageId: string, revision: number) {
    return this.changeLocalImageAuthorization(imageId, revision, false)
  }

  private async changeLocalImageAuthorization(imageId: string, revision: number, authorized: boolean) {
    validateSource({ type: "local-image", imageId })
    return this.locked(async () => {
      const previous = await this.localImageAuthorizations()
      if (previous.revision !== revision) throw error("invalid-manifest", "Local image authorization revision conflict")
      // Revocation must remain possible after the image has been removed from Docker.
      if (authorized && (await this.inspectImage(imageId)).Id !== imageId) throw error("docker", "MCP image identity differs from authorization")
      if (previous.images.some((image) => image.imageId === imageId) === authorized) return previous
      const next: LocalImageAuthorization.Registry = {
        schemaVersion: 1, revision: previous.revision + 1,
        images: (authorized ? [...previous.images, { imageId, authorizedAt: new Date().toISOString() }]
          : previous.images.filter((image) => image.imageId !== imageId)).sort((a, b) => a.imageId.localeCompare(b.imageId)),
      }
      const action = authorized ? "authorize-local-image" : "revoke-local-image"
      await this.audit(action, imageId, "started")
      await writeJson(join(this.paths.home, "mcp", "local-image-authorizations.json"), next)
      await this.audit(action, imageId, "committed")
      return next
    })
  }

  private async checkAuthorization(source: ImageSource) {
    if (source.type === "local-image") {
      if (!(await this.localImageAuthorizations()).images.some((image) => image.imageId === source.imageId)) {
        await this.audit("image-authorization", source.imageId, "denied")
        throw error("invalid-manifest", "MCP local image is not authorized; use mcp server authorize-local with its full image ID and authorization revision")
      }
      return
    }
    const lock = await this.capabilitiesLock()
    if (!lock.apps.some((app) => app.repositoryDigest === source.reference)) throw error("invalid-manifest", "MCP image is not authorized in capabilities.lock")
  }

  async registry(): Promise<RegistryV2> {
    const file = registryPath(this.paths)
    const value = await readJson(file)
    if (value === undefined) return { schemaVersion: 2, servers: [] }
    if (value && typeof value === "object" && (
      "legacyManifests" in value ||
      ("servers" in value && Array.isArray(value.servers) && value.servers.some((server: unknown) =>
        server && typeof server === "object" && ("legacy" in server || "legacyEnabled" in server)))
    )) throw error("invalid-manifest", "obsolete MCP inventory fields", file)
    const diagnostics = diagnoseRegistry(value)
    if (diagnostics.length) {
      const diagnostic = diagnostics[0]!
      const subject = diagnostic.server ? `server \"${diagnostic.server}\" has invalid field \"${diagnostic.path.split(".").at(-1)}\" (${diagnostic.path})` : `field \"${diagnostic.path}\" ${diagnostic.reason}`
      throw error("invalid-manifest", `invalid MCP server registry: ${subject}`, file)
    }
    const decoded = Schema.decodeUnknownOption(RegistryV2)(value)
    if (decoded._tag === "None") throw error("invalid-manifest", "invalid MCP server registry", file)
    validateRegistry(decoded.value)
    return decoded.value
  }

  async repairRegistry(strategy: RegistryRepair = "list", confirmation?: string) {
    return this.locked(async () => {
      const file = registryPath(this.paths)
      const value = await readJson(file)
      const diagnostics = diagnoseRegistry(value)
      if (!diagnostics.length) return { repaired: false, diagnostics: [] as ReturnType<typeof diagnoseRegistry> }
      if (strategy === "list") return { repaired: false, diagnostics }
      if (confirmation !== "repair-registry") throw error("invalid-profile", "type repair-registry to confirm registry repair")
      const backup = join(this.paths.home, "mcp", "backups", `${new Date().toISOString().replaceAll(":", "-")}-registry-corrupt`)
      await mkdir(backup, { recursive: true, mode: 0o700 })
      await writeJson(join(backup, "registry.json"), value)
      const servers = value && typeof value === "object" && "servers" in value && Array.isArray(value.servers) ? value.servers : []
      const repaired = strategy === "discard"
        ? servers.filter((server) => Schema.decodeUnknownOption(InstalledServer)(server)._tag === "Some")
        : await this.rebuildRegistryFromBackups()
      const registry: RegistryV2 = { schemaVersion: 2, servers: repaired.map((server) => Schema.decodeUnknownSync(InstalledServer)(server)) }
      validateRegistry(registry)
      await this.audit("repair-registry", "registry", "started")
      await writeJson(file, registry)
      await this.audit("repair-registry", "registry", "committed", undefined, undefined, undefined)
      return { repaired: true, diagnostics, backup, registry }
    })
  }

  async list(): Promise<InstalledServer[]> {
    return [...(await this.registry()).servers]
  }

  async inspect(id: string): Promise<InstalledServer> {
    return requireServer(await this.registry(), id)
  }

  async config(id: string, projectRoot?: string): Promise<ServerConfig | undefined> {
    const server = await this.inspect(id)
    const root = server.scope === "local" && projectRoot ? await projectRootForDirectory(projectRoot) : projectRoot
    const file = this.configPath(server, root)
    const value = await readJson(file)
    if (value === undefined) return undefined
    const decoded = Schema.decodeUnknownOption(ServerConfig)(value)
    if (decoded._tag === "None" || decoded.value.serverId !== id) throw error("invalid-profile", "invalid MCP server configuration", file)
    validateConfig(decoded.value)
    if (server.configurationId && decoded.value.configurationId !== server.configurationId) return undefined
    return decoded.value
  }

  async retainedConfig(id: string, projectRoot: string): Promise<ServerConfig | undefined> {
    const server = await this.inspect(id)
    return this.readRetainedConfig(server, projectRoot)
  }

  private async readRetainedConfig(server: InstalledServer, projectRoot: string): Promise<ServerConfig | undefined> {
    if (server.scope !== "local" || server.allowedProjects.some((project) => project.projectRoot === projectRoot)) return undefined
    const root = await realpath(projectRoot).catch(() => undefined)
    const projectsRoot = await realpath(Paths.projectsRoot(this.paths)).catch(() => undefined)
    if (!root || !projectsRoot || root !== projectRoot || dirname(root) !== projectsRoot ||
      !(await Bun.file(join(root, ".positronic", "project.json")).exists())) return undefined
    const value = await readJson(join(root, ".positronic", "mcp", "servers", `${server.id}.json`)).catch(() => undefined)
    const decoded = Schema.decodeUnknownOption(ServerConfig)(value)
    if (decoded._tag === "None" || decoded.value.serverId !== server.id || decoded.value.configurationId !== server.configurationId) return undefined
    try { validateConfig(decoded.value) } catch { return undefined }
    return decoded.value
  }

  async retainedProjects(id: string): Promise<string[]> {
    const server = await this.inspect(id)
    if (server.scope !== "local") return []
    const root = Paths.projectsRoot(this.paths)
    const entries = await readdir(root, { withFileTypes: true }).catch(() => [])
    return (await Promise.all(entries.filter((entry) => entry.isDirectory()).map(async (entry) => {
      const projectRoot = join(root, entry.name)
      return await this.readRetainedConfig(server, projectRoot) ? projectRoot : undefined
    }))).filter((projectRoot): projectRoot is string => !!projectRoot)
  }

  async forgetRetainedConfig(id: string, projectRoot: string, revision: number): Promise<void> {
    return this.locked(async () => {
      const server = await this.inspect(id)
      if (server.revision !== revision) throw error("invalid-profile", "MCP server revision conflict")
      if (!await this.retainedConfig(id, projectRoot)) throw error("invalid-profile", "no saved setup for this unassigned project")
      await this.audit("config-forget", id, "started", projectRoot)
      await rm(join(projectRoot, ".positronic", "mcp", "servers", `${id}.json`))
      await this.audit("config-forget", id, "committed", projectRoot)
    }).catch(async (cause) => {
      await this.audit("config-forget", id, "failed", projectRoot)
      throw cause
    })
  }

  async status(id: string, projectRoot?: string, includeActivation = true): Promise<ManagedServerStatus> {
    const server = await this.inspect(id)
    if (await this.transitionPending(id)) return { status: "error", reason: "Scope transition needs recovery" }
    if (includeActivation && !server.activated) return { status: "disabled" }
    const root = server.scope === "local" && projectRoot ? await projectRootForDirectory(projectRoot) : undefined
    if (server.scope === "local" && (!root || !server.allowedProjects.some((project) =>
      project.projectRoot === root && project.projectKey === Paths.projectKeyForPath(root)))) return { status: "unassigned" }
    const config = await this.config(id, server.scope === "local" ? root : undefined).catch((cause) => {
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
    if (!hasCapabilities(config)) return { status: "pending-tools" }
    return { status: "ready" }
  }

  async install(input: InstallInput): Promise<InstalledServer> {
    if (!idPattern.test(input.id)) throw error("invalid-manifest", "invalid server ID")
    await this.checkImage(input.source)
    return this.mutate("install", input.id, async (registry) => {
      if (registry.servers.some((server) => server.id === input.id)) {
        throw error("invalid-manifest", "server ID already exists")
      }
      await this.checkImage(input.source)
      const server: InstalledServer = {
        ...input, transport: "stdio", activated: false, allowedProjects: [], revision: 1, configurationId: crypto.randomUUID(),
      }
      validateServer(server)
      return { registry: { ...registry, servers: [...registry.servers, server] }, result: server }
    })
  }

  async activate(id: string, activated: boolean, revision: number): Promise<InstalledServer> {
    return this.locked(async () => {
      if (await this.transitionPending(id)) throw error("invalid-profile", "MCP transition needs recovery")
      const registry = await this.registry()
      const previous = requireServer(registry, id)
      if (previous.revision !== revision) throw error("invalid-profile", "MCP server revision conflict")
      if (activated) await this.checkImage(previous.source)
      if (previous.activated === activated) return previous
      const next: InstalledServer = { ...previous, activated, revision: revision + 1 }
      validateServer(next)
      await this.audit("activation", id, "started")
      await this.writeRegistry({ ...registry, servers: registry.servers.map((item) => item.id === id ? next : item) }, registry)
      await this.audit("activation", id, "committed")
      return next
    }).catch(async (cause) => {
      await this.audit("activation", id, "failed")
      throw cause
    })
  }

  private transitionJournal(id: string): string {
    if (!idPattern.test(id)) throw error("invalid-profile", "invalid server ID")
    return join(this.paths.home, "mcp", "transitions", `${id}.json`)
  }

  private async transitionPending(id: string): Promise<boolean> {
    const journal = await readJson(this.transitionJournal(id)) as { state?: string } | undefined
    return journal?.state === "preparing" || journal?.state === "failed"
  }

  async previewTransition(input: TransitionInput): Promise<TransitionPreview> {
    const registry = await this.registry()
    const server = requireServer(registry, input.id)
    if (server.revision !== input.expectedServerRevision) throw error("invalid-profile", "MCP server revision conflict")
    if (await this.transitionPending(input.id)) throw error("invalid-profile", "MCP transition needs recovery")
    if (input.targetScope === "global" && input.projects.length) throw error("invalid-profile", "global scope cannot select projects")
    if (new Set(input.projects.map((project) => project.projectKey)).size !== input.projects.length) throw error("invalid-profile", "duplicate project selection")
    const projects = await Promise.all(input.projects.map(async (project) => {
      const root = await realpath(project.projectRoot).catch(() => { throw error("invalid-profile", "project path is unavailable") })
      const registryRoot = await realpath(Paths.projectsRoot(this.paths)).catch(() => { throw error("invalid-profile", "project registry is unavailable") })
      if (dirname(root) !== registryRoot || root !== project.projectRoot || Paths.projectKeyForPath(root) !== project.projectKey ||
        !(await Bun.file(join(root, ".positronic", "project.json")).exists())) throw error("invalid-profile", "project registration changed")
      return { projectKey: project.projectKey, projectRoot: root }
    }))
    const sourceProfiles = await Promise.all((server.scope === "global" ? [{ projectKey: "global" }] : server.allowedProjects).map(async (item) => ({
      projectKey: item.projectKey,
      config: await this.config(server.id, server.scope === "global" ? undefined : (item as { projectRoot: string }).projectRoot),
    })))
    const warnings: string[] = []
    const blockers: string[] = []
    for (const project of server.allowedProjects) {
      const root = await realpath(project.projectRoot).catch(() => undefined)
      if (root !== project.projectRoot || root && Paths.projectKeyForPath(root) !== project.projectKey ||
        !root || !(await Bun.file(join(root, ".positronic", "project.json")).exists())) {
        warnings.push(`Previously allowed project is unavailable: ${project.projectKey}`)
        if (input.sourceProjectKey === project.projectKey) blockers.push("Source project registration changed")
      }
    }
    if (server.scope === "local" && input.targetScope === "global" && sourceProfiles.filter((item) => item.config).length > 1 && !input.sourceProjectKey) blockers.push("Select a source project profile")
    const source = server.scope === "global"
      ? sourceProfiles[0]?.config
      : sourceProfiles.find((item) => item.projectKey === input.sourceProjectKey)?.config ??
        (sourceProfiles.filter((item) => item.config).length === 1 ? sourceProfiles.find((item) => item.config)?.config : undefined)
    if (input.sourceProjectKey && server.scope === "local" && !sourceProfiles.some((item) => item.projectKey === input.sourceProjectKey && item.config)) blockers.push("Source profile is unavailable")
    const differences = sourceProfiles.filter((item) => item.config && source && item.config !== source).map((item) => ({
      projectKey: item.projectKey,
      network: item.config!.network !== source!.network,
      tools: JSON.stringify(item.config!.allowedTools) !== JSON.stringify(source!.allowedTools),
      mounts: JSON.stringify(item.config!.mounts) !== JSON.stringify(source!.mounts),
      env: JSON.stringify(item.config!.env ?? {}) !== JSON.stringify(source!.env ?? {}),
      resources: JSON.stringify(item.config!.resources ?? {}) !== JSON.stringify(source!.resources ?? {}),
    }))
    const targets = input.targetScope === "global" ? [{ projectKey: "global" }] : projects
    const destinationProfiles: TransitionPreview["destinationProfiles"] = await Promise.all(targets.map(async (target) => {
      const existing = server.scope === "local" && input.targetScope === "local"
        ? sourceProfiles.find((item) => item.projectKey === target.projectKey)?.config : undefined
      const retained = server.scope === "local" && input.targetScope === "local" && !existing
        ? await this.retainedConfig(server.id, (target as { projectRoot: string }).projectRoot) : undefined
      const basis = existing ?? retained ?? source
      if (!basis) return { projectKey: target.projectKey, availability: "pending-configuration" as const }
      const decision = input.mountDecisions?.[target.projectKey]
      if (!existing && !retained && basis.mounts.length && !decision) blockers.push(`Choose mount handling for ${target.projectKey}`)
      const config: ServerConfig = {
        ...basis, mounts: existing || retained || decision === "reuse" ? basis.mounts : [],
        allowedTools: !existing && !retained && basis.mounts.length && decision === "omit" ? [] : [...basis.allowedTools],
      }
      if (retained) warnings.push(`Saved setup will be restored for ${target.projectKey}`)
      if (!existing && basis.mounts.length && decision === "reuse") warnings.push(`Shared mount source for ${target.projectKey}: ${basis.mounts.map((mount) => `${mount.source} → ${mount.target} (${mount.readonly ? "ro" : "rw"})`).join(", ")}`)
      let availability: ManagedServerStatus["status"] = hasCapabilities(config) ? "ready" : "pending-tools"
      try { await checkMounts(config) } catch { availability = "error" }
      return { projectKey: target.projectKey, config, availability }
    }))
    let imageId: string | undefined
    try { imageId = await this.checkImage(server.source) } catch { warnings.push("Image is unavailable or changed") }
    if (!imageId) for (const profile of destinationProfiles) if (profile.config && profile.availability !== "error") profile.availability = "image-missing"
    if (input.activateWhenReady && !imageId) blockers.push("Image is unavailable")
    if (input.activateWhenReady && !destinationProfiles.length) blockers.push("Select at least one local project")
    if (input.targetScope === "local" && !projects.length && !input.saveDisabledDraft) blockers.push("Explicitly choose Save disabled draft without projects")
    if (input.activateWhenReady && destinationProfiles.some((item) => item.availability !== "ready" && item.availability !== "pending-tools")) blockers.push("Every destination needs a valid profile, image and mounts")
    if (input.activateWhenReady && input.saveDisabledDraft) blockers.push("An activated transition cannot be saved as a disabled draft")
    if (!input.activateWhenReady && destinationProfiles.some((item) => item.availability !== "ready") && !input.saveDisabledDraft) blockers.push("Choose Save disabled draft for incomplete destinations")
    if (server.scope === input.targetScope && input.targetScope === "global") blockers.push("Server already has global scope")
    const sameLocalProjects = server.allowedProjects.length === projects.length && server.allowedProjects.every((current) =>
      projects.some((project) => project.projectKey === current.projectKey && project.projectRoot === current.projectRoot))
    if (server.scope === input.targetScope && input.targetScope === "local" && sameLocalProjects) blockers.push("Server already covers these local projects")
    // Keep the fingerprint tied to the public proposal. HTTP preview requests
    // also carry `projectKeys`, which is resolved into `projects` and omitted
    // from the response schema. Hashing that transport-only field makes every
    // subsequent apply look stale.
    const proposal: TransitionInput = {
      id: input.id,
      targetScope: input.targetScope,
      expectedServerRevision: input.expectedServerRevision,
      projects,
      ...(input.sourceProjectKey ? { sourceProjectKey: input.sourceProjectKey } : {}),
      ...(input.mountDecisions ? { mountDecisions: input.mountDecisions } : {}),
      activateWhenReady: input.activateWhenReady,
      ...(input.saveDisabledDraft !== undefined ? { saveDisabledDraft: input.saveDisabledDraft } : {}),
    }
    const destinationFiles = targets.map((target) => target.projectKey === "global"
      ? join(this.paths.home, "mcp", "servers", `${input.id}.json`)
      : join(projects.find((project) => project.projectKey === target.projectKey)!.projectRoot, ".positronic", "mcp", "servers", `${input.id}.json`))
    const destinationContents = await Promise.all(destinationFiles.map((file) => readJson(file)))
    const destinationParents = await Promise.all(destinationFiles.map(async (file) => Promise.all([dirname(file), dirname(dirname(file))].map(async (path) => {
      const info = await stat(path).catch(() => undefined)
      return info ? { path, directory: info.isDirectory() } : { path, missing: true }
    }))))
    const fingerprint = JSON.stringify({ proposal, server, sourceProfiles, destinationContents, destinationParents, imageId, registry })
    return {
      proposal,
      previewToken: createHash("sha256").update(fingerprint).digest("hex"),
      before: { scope: server.scope, projects: server.allowedProjects, activated: server.activated },
      after: { scope: input.targetScope, projects: input.targetScope === "local" ? projects : [], activated: input.activateWhenReady && blockers.length === 0 },
      sourceProfiles, destinationProfiles, differences, warnings, blockers, imageId,
    }
  }

  async applyTransition(input: TransitionInput, previewToken: string, idempotencyKey: string, confirmationId?: string): Promise<TransitionResult> {
    if (!/^[a-zA-Z0-9_-]{8,128}$/.test(idempotencyKey)) throw error("invalid-profile", "invalid idempotency key")
    return this.locked(async () => {
      const resultFile = join(this.paths.home, "mcp", "transitions", "results", `${idempotencyKey}.json`)
      const prior = await readJson(resultFile) as { token: string; result: TransitionResult } | undefined
      if (prior) {
        if (prior.token !== previewToken || prior.result.server.id !== input.id) throw error("invalid-profile", "idempotency key already used")
        return prior.result
      }
      const completed = await readJson(this.transitionJournal(input.id)) as { state?: string; token?: string; idempotencyKey?: string; result?: TransitionResult } | undefined
      if (completed?.state === "committed" && completed.idempotencyKey === idempotencyKey && completed.token === previewToken && completed.result) return completed.result
      const preview = await this.previewTransition(input)
      if (preview.previewToken !== previewToken) throw error("invalid-profile", "MCP transition preview conflict")
      if (preview.blockers.length) throw error("invalid-profile", preview.blockers.join("; "))
      if (preview.before.scope === "local" && input.targetScope === "global" && confirmationId !== input.id) throw error("invalid-profile", "type the server ID to confirm global reach")
      const registry = await this.registry()
      const previous = requireServer(registry, input.id)
      const next: InstalledServer = {
        ...previous, scope: input.targetScope, allowedProjects: input.targetScope === "local" ? preview.proposal.projects : [],
        activated: preview.after.activated, revision: previous.revision + 1,
        configurationId: previous.scope === input.targetScope ? previous.configurationId : crypto.randomUUID(),
      }
      validateServer(next)
      if (next.activated) await this.checkImage(next.source)
      const destinationFiles = preview.destinationProfiles.map((item) => ({
        path: item.projectKey === "global" ? join(this.paths.home, "mcp", "servers", `${input.id}.json`)
          : join(preview.proposal.projects.find((project) => project.projectKey === item.projectKey)!.projectRoot, ".positronic", "mcp", "servers", `${input.id}.json`),
        config: item.config,
      }))
      const sourceFiles = previous.scope === "global" ? [join(this.paths.home, "mcp", "servers", `${input.id}.json`)]
        : previous.allowedProjects.map((project) => join(project.projectRoot, ".positronic", "mcp", "servers", `${input.id}.json`))
      const files = [...new Set([registryPath(this.paths), ...sourceFiles, ...destinationFiles.map((item) => item.path)])]
      const backup = join(this.paths.home, "mcp", "backups", `${new Date().toISOString().replaceAll(":", "-")}-${input.id}-${crypto.randomUUID().slice(0, 8)}`)
      await mkdir(backup, { recursive: true, mode: 0o700 })
      const manifest = await Promise.all(files.map(async (file, index) => {
        const saved = await Bun.file(file).exists()
        if (saved) {
          await cp(file, join(backup, `${index}.json`))
          await chmod(join(backup, `${index}.json`), 0o600)
        }
        return { file, saved, index }
      }))
      await writeJson(join(backup, "manifest.json"), { schemaVersion: 1, serverId: input.id, previousRevision: previous.revision, nextRevision: next.revision, files: manifest })
      const journal = this.transitionJournal(input.id)
      await writeJson(journal, { schemaVersion: 1, state: "preparing", backup, idempotencyKey })
      await this.audit("transition", input.id, "started")
      let journalCommitted = false
      try {
        for (const item of destinationFiles) {
          if (!item.config) continue
          const config: ServerConfig = { ...item.config, schemaVersion: 2, serverId: input.id,
            configurationId: next.configurationId, revision: 1 }
          validateConfig(config)
          await writeJson(item.path, config)
        }
        await this.writeRegistry({ ...registry, servers: registry.servers.map((item) => item.id === input.id ? next : item) }, registry)
        // Revoking local access leaves its project setup dormant. The access gate
        // still uses allowedProjects, and reassigning the project can reuse it.
        if (previous.scope !== "local" || input.targetScope !== "local") {
          for (const file of sourceFiles) if (!destinationFiles.some((item) => item.path === file)) await rm(file, { force: true })
        }
        const result = { server: next, backup, idempotencyKey }
        await writeJson(journal, { schemaVersion: 1, state: "committed", backup, idempotencyKey, token: previewToken, result })
        journalCommitted = true
        await writeJson(resultFile, { token: previewToken, result })
        await this.audit("transition", input.id, "committed")
        return result
      } catch (cause) {
        if (journalCommitted) throw cause
        await this.restoreFiles(backup)
        await writeJson(journal, { schemaVersion: 1, state: "failed", backup, idempotencyKey })
        await this.audit("transition", input.id, "failed")
        throw cause
      }
    })
  }

  private async restoreFiles(backup: string): Promise<void> {
    const manifest = await readJson(join(backup, "manifest.json")) as { files?: { file: string; saved: boolean; index: number }[] } | undefined
    if (!manifest?.files) throw error("invalid-profile", "transition snapshot is missing or corrupted", backup)
    for (const item of manifest.files) {
      if (item.saved) await cp(join(backup, `${item.index}.json`), item.file)
      else if (await Bun.file(item.file).exists()) await rm(item.file, { force: true })
    }
  }

  async recoverTransition(id: string, backup: string, expectedRevision: number, confirmationId: string): Promise<InstalledServer> {
    if (confirmationId !== id) throw error("invalid-profile", "type the server ID to confirm recovery")
    return this.locked(async () => {
      const base = await realpath(join(this.paths.home, "mcp", "backups"))
      const location = await realpath(backup)
      if (!location.startsWith(base + "/")) throw error("invalid-profile", "backup is outside the private backup directory")
      const manifest = await readJson(join(location, "manifest.json")) as { serverId?: string; previousRevision?: number; nextRevision?: number } | undefined
      if (!manifest?.serverId || manifest.previousRevision === undefined || manifest.nextRevision === undefined) {
        throw error("invalid-profile", "transition snapshot is missing or corrupted", location)
      }
      const current = await this.inspect(id)
      if (manifest.serverId !== id || current.revision !== expectedRevision || ![manifest.previousRevision, manifest.nextRevision].includes(current.revision)) throw error("invalid-profile", "MCP server revision conflict")
      const saved = await readJson(join(location, "0.json")) as RegistryV2
      const previous = requireServer(saved, id)
      await this.checkImage(previous.source)
      for (const project of previous.allowedProjects) {
        const root = await realpath(project.projectRoot)
        const registryRoot = await realpath(Paths.projectsRoot(this.paths))
        if (dirname(root) !== registryRoot || root !== project.projectRoot || Paths.projectKeyForPath(root) !== project.projectKey || !(await Bun.file(join(root, ".positronic", "project.json")).exists())) throw error("invalid-profile", "project registration changed")
      }
      await this.restoreFiles(location)
      await writeJson(this.transitionJournal(id), { schemaVersion: 1, state: "committed", backup: location, recovered: true })
      await this.audit("transition", id, "recovered")
      return previous
    })
  }

  async image(id: string, source: ImageSource, revision: number): Promise<InstalledServer> {
    await this.checkImage(source)
    return this.update(id, revision, "image", (server) => ({ ...server, source, configurationId: crypto.randomUUID() }))
  }

  async metadata(id: string, input: Pick<InstalledServer, "displayName" | "description" | "version">, revision: number): Promise<InstalledServer> {
    return this.update(id, revision, "metadata", (server) => ({ ...server, ...input }))
  }

  async saveConfig(id: string, projectRoot: string | undefined, input: Omit<ServerConfig, "schemaVersion" | "serverId" | "revision">, revision: number): Promise<ServerConfig> {
    return this.locked(async () => {
      if (await this.transitionPending(id)) throw error("invalid-profile", "MCP transition needs recovery")
      const server = requireServer(await this.registry(), id)
      const file = this.configPath(server, projectRoot)
      const previous = await this.config(id, projectRoot)
      if ((previous?.revision ?? 0) !== revision) throw error("invalid-profile", "MCP configuration revision conflict", file)
      const env = { ...(input.env ?? previous?.env ?? {}) }
      if (input.env === undefined) {
        for (const mount of input.mounts) {
          if (mount.kind !== "secret" || !mount.name) continue
          delete env[mount.name]
          delete env[`${mount.name}_FILE`]
        }
      }
      const next: ServerConfig = { ...input, requestPolicy: input.requestPolicy ?? previous?.requestPolicy, permissions: input.permissions ?? previous?.permissions, resources: input.resources ?? previous?.resources, env, schemaVersion: 2, serverId: id, revision: revision + 1, configurationId: server.configurationId }
      validateConfig(next)
      await this.audit("config", id, "started", projectRoot)
      await checkMounts(next)
      await writeJson(file, next)
      await this.audit("config", id, "committed", projectRoot)
      return next
    }).catch(async (cause) => {
      await this.audit("config", id, "failed", projectRoot)
      throw cause
    })
  }

  async delete(id: string, revision: number, confirmation: string): Promise<{ backup: string }> {
    if (confirmation !== id) throw error("invalid-profile", "type the server ID to confirm deletion")
    return this.locked(async () => {
      if (await this.transitionPending(id)) throw error("invalid-profile", "MCP transition needs recovery")
      const registry = await this.registry()
      const server = requireServer(registry, id)
      if (server.revision !== revision) throw error("invalid-profile", "MCP server revision conflict")
      await this.audit("delete", id, "started")
      const backup = join(this.paths.home, "mcp", "backups", `${new Date().toISOString().replaceAll(":", "-")}-${id}-${crypto.randomUUID().slice(0, 8)}`)
      await mkdir(backup, { recursive: true, mode: 0o700 })
      await writeJson(join(backup, "server.json"), server)
      const retained = await this.retainedProjects(id)
      const locations = [this.configPath({ ...server, scope: "global" }), ...server.allowedProjects.map((project) => this.configPath({ ...server, scope: "local" }, project.projectRoot)),
        ...retained.map((root) => join(root, ".positronic", "mcp", "servers", `${id}.json`))]
      await writeJson(join(backup, "retained-projects.json"), retained)
      for (const [index, file] of locations.entries()) {
        if (await Bun.file(file).exists()) await cp(file, join(backup, `config-${index}.json`))
      }
      await this.writeRegistry({ ...registry, servers: registry.servers.filter((item) => item.id !== id) }, registry)
      for (const file of locations) if (await Bun.file(file).exists()) await rm(file)
      await this.audit("delete", id, "committed")
      return { backup }
    }).catch(async (cause) => {
      await this.audit("delete", id, "failed")
      throw cause
    })
  }

  async restore(backup: string): Promise<InstalledServer> {
    const base = await realpath(join(this.paths.home, "mcp", "backups"))
    const location = await realpath(backup)
    if (!location.startsWith(base + "/")) throw error("invalid-profile", "MCP backup is outside the private backup directory")
    const value = await readJson(join(location, "server.json"))
    if (value && typeof value === "object" && ("legacy" in value || "legacyEnabled" in value)) {
      throw error("invalid-profile", "obsolete MCP server backup")
    }
    const decoded = Schema.decodeUnknownOption(InstalledServer)(value)
    if (decoded._tag === "None") throw error("invalid-profile", "invalid MCP server backup")
    const server = decoded.value
    validateServer(server)
    await this.checkImage(server.source)
    return this.locked(async () => {
      if (await this.transitionPending(server.id)) throw error("invalid-profile", "MCP transition needs recovery")
      const registry = await this.registry()
      if (registry.servers.some((item) => item.id === server.id)) throw error("invalid-profile", "MCP server ID already exists")
      await this.checkImage(server.source)
      const retained = (await readJson(join(location, "retained-projects.json")) ?? []) as unknown
      if (!Array.isArray(retained) || new Set(retained).size !== retained.length ||
        retained.some((root) => typeof root !== "string" || server.allowedProjects.some((project) => project.projectRoot === root))) {
        throw error("invalid-profile", "invalid saved project setup list", location)
      }
      const retainedRoots = retained as string[]
      const projectsRoot = await realpath(Paths.projectsRoot(this.paths))
      for (const root of retainedRoots) {
        const actual = await realpath(root).catch(() => undefined)
        if (!actual || actual !== root || dirname(root) !== projectsRoot || !(await Bun.file(join(root, ".positronic", "project.json")).exists())) {
          throw error("invalid-profile", "saved project registration changed", root)
        }
      }
      const locations = [this.configPath({ ...server, scope: "global" }), ...server.allowedProjects.map((project) => this.configPath({ ...server, scope: "local" }, project.projectRoot)),
        ...retainedRoots.map((root) => join(root, ".positronic", "mcp", "servers", `${server.id}.json`))]
      await this.audit("restore", server.id, "started")
      for (const [index, file] of locations.entries()) {
        const saved = await readJson(join(location, `config-${index}.json`))
        if (saved === undefined) continue
        const config = Schema.decodeUnknownOption(ServerConfig)(saved)
        if (config._tag === "None" || config.value.serverId !== server.id) throw error("invalid-profile", "invalid MCP configuration backup")
        validateConfig(config.value)
        await writeJson(file, config.value)
      }
      await this.writeRegistry({ ...registry, servers: [...registry.servers, server] }, registry)
      await this.audit("restore", server.id, "committed")
      return server
    })
  }

  async effective(projectRoot: string): Promise<Record<string, { command: readonly string[]; tools: readonly string[]; requestPolicy?: RequestPolicy.Policy; refreshKey: string }>> {
    await (this.recovery ??= this.recoverExecutions().catch((cause) => {
      this.recovery = undefined
      throw cause
    }))
    const registry = await this.registry()
    const root = await projectRootForDirectory(projectRoot)
    const projectKey = root ? Paths.projectKeyForPath(root) : undefined
    const candidates = registry.servers.filter((server) => server.activated &&
      (server.scope === "global" || !!projectKey && server.allowedProjects.some((project) => project.projectRoot === root && project.projectKey === projectKey)))
    const entries = await Promise.allSettled(candidates.map(async (server) => {
      if (await this.transitionPending(server.id)) return undefined
      const config = await this.config(server.id, server.scope === "local" ? root : undefined)
      if (!config || !hasCapabilities(config)) return undefined
      await checkMounts(config)
      await this.checkImage(server.source)
      return [server.id, {
        command: this.command(server, config), tools: config.allowedTools, requestPolicy: config.requestPolicy,
        refreshKey: `${server.revision}:${server.configurationId ?? ""}:${config.revision}`,
      }] as const
    }))
    await Promise.all(entries.map((entry, index) => entry.status === "rejected"
      ? this.audit("lifecycle", candidates[index]!.id, "failed", projectRoot, undefined, {
        attempt: crypto.randomUUID(), stage: "resolve", code: "configuration-resolution-failed",
      }) : undefined))
    return Object.fromEntries(entries.flatMap((entry) => entry.status === "fulfilled" && entry.value ? [entry.value] : []))
  }

  async authorize(projectRoot: string, id: string, tool: string, kind: "tools" | keyof RequestPolicy.Permissions | "discovery" = "tools"): Promise<void> {
    const directory = resolve(projectRoot)
    const root = await projectRootForDirectory(directory)
    try {
      const server = (await this.registry()).servers.find((item) => item.id === id)
      if (!server || !server.activated) throw error("invalid-profile", "MCP server is not active")
      if (await this.transitionPending(id)) throw error("invalid-profile", "MCP transition needs recovery")
      if (server.scope === "local") {
        if (!root || !server.allowedProjects.some((project) => project.projectRoot === root && project.projectKey === Paths.projectKeyForPath(root))) {
          throw error("invalid-profile", "MCP server is not allowed in this project")
        }
      }
      const config = await this.config(id, server.scope === "local" ? root : undefined)
      if (!config || (kind === "tools" ? !config.allowedTools.includes(tool) :
        kind !== "discovery" && !RequestPolicy.allows(config.permissions, kind, tool))) {
        throw error("invalid-profile", "MCP capability is not allowed")
      }
      await checkMounts(config)
      await this.checkImage(server.source)
      await this.audit("call", id, "allowed", directory, kind === "tools" ? tool : `${kind}:${tool}`)
    } catch (cause) {
      await this.audit("call", id, "denied", directory, kind === "tools" ? tool : `${kind}:${tool}`)
      throw cause
    }
  }

  async recordCallResult(projectRoot: string, id: string, tool: string, result: "succeeded" | "failed" | "uncertain"): Promise<void> {
    await this.audit("call", id, result, resolve(projectRoot), tool)
  }

  command(server: InstalledServer, config: Pick<ServerConfig, "network" | "mounts" | "env" | "resources">): readonly string[] {
    if (!["none", "bridge"].includes(config.network)) throw error("invalid-profile", "MCP network must be none or bridge")
    const environment = Object.entries(config.env ?? {}).flatMap(([name, value]) => {
      if (value === `\${${name}}`) return ["--env", name]
      return ["--env", `${name}=${value}`]
    })
    const secretFileEnvironment = config.mounts.flatMap((mount) => mount.kind === "secret" && mount.name
      ? ["--env", `${mount.name}_FILE=${mount.target}`] : [])
    return [
      "docker", "run", "--pull=never", "--rm", "--init", "--interactive",
      "--cap-drop=ALL", "--security-opt=no-new-privileges:true",
      // Some approved images set HOME inside a root-owned application path.
      // Keep that image-local cache writable without granting the container
      // access to host state; configured bind mounts remain the persistence boundary.
      "--tmpfs", "/app/.local:rw,nosuid,nodev",
      ...ContainerResources.argumentsFor(config.resources),
      "--label", "io.positronic.managed=mcp", "--label", `io.positronic.home=${homeIdentity(this.paths.home)}`,
      "--label", `io.positronic.server-name=${server.id}`,
      "--label", `io.positronic.server=${createHash("sha256").update(`${this.paths.home}:${server.id}:${server.configurationId ?? ""}`).digest("hex")}`,
      "--network", config.network,
      ...config.mounts.flatMap((mount) => ["--mount", `type=bind,src=${mount.source},dst=${mount.target}${mount.readonly ? ",readonly" : ""}`]),
      ...secretFileEnvironment,
      ...environment,
      server.source.type === "local-image" ? server.source.imageId : server.source.reference,
    ]
  }

  async discoveryCommand(id: string, projectRoot?: string, draft?: Pick<ServerConfig, "network" | "mounts">): Promise<readonly string[]> {
    const server = await this.inspect(id)
    if (draft) {
      this.configPath(server, projectRoot)
      validateConfig({ schemaVersion: 2, serverId: id, revision: 1, ...draft, allowedTools: [] })
    }
    const saved = await this.config(id, projectRoot)
    const config = draft ? { ...draft, env: saved?.env, resources: saved?.resources, allowedTools: [] } : saved
    if (!config) throw error("invalid-profile", "configure the server before discovering tools")
    await checkMounts(config)
    await this.checkImage(server.source)
    return this.command(server, config)
  }

  async browsePath(directory: string): Promise<{ directory: string; entries: { path: string; kind: "directory" | "file" }[] }> {
    if (!isAbsolute(directory)) throw error("invalid-profile", "browse path must be absolute")
    const requested = resolve(directory)
    const root = (await stat(requested).catch(() => undefined))?.isFile() ? dirname(requested) : requested
    const entries = await readdir(root, { withFileTypes: true }).catch(() => {
      throw error("invalid-profile", `cannot browse path: ${root}`)
    })
    return {
      directory: root,
      entries: (await Promise.all(entries.map(async (entry) => {
        const path = join(root, entry.name)
        const info = await stat(path).catch(() => undefined)
        return info?.isDirectory() ? { path, kind: "directory" as const } : info?.isFile() ? { path, kind: "file" as const } : undefined
      }))).filter((entry): entry is { path: string; kind: "directory" | "file" } => !!entry)
        .sort((a, b) => a.kind === b.kind ? a.path.localeCompare(b.path) : a.kind === "directory" ? -1 : 1)
        .slice(0, 200),
    }
  }

  async checkImage(source: ImageSource): Promise<string> {
    validateSource(source)
    await this.checkAuthorization(source)
    const image = source.type === "local-image" ? source.imageId : source.reference
    const actual = await this.inspectImage(image)
    if ((source.type === "local-image" && actual.Id !== source.imageId) ||
      (source.type === "pinned-image" && !actual.RepoDigests?.includes(source.reference))) throw error("docker", "MCP image identity differs from inventory")
    return actual.Id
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
      if (action === "image") await this.checkImage(next.source)
      return {
        registry: { ...registry, servers: registry.servers.map((item) => item.id === id ? next : item) },
        result: next,
      }
    })
  }

  private async mutate<A>(action: string, id: string, change: (registry: RegistryV2) => Promise<{ registry: RegistryV2; result: A }>): Promise<A> {
    return this.locked(async () => {
      if (await this.transitionPending(id)) throw error("invalid-profile", "MCP transition needs recovery")
      const output = await change(await this.registry())
      validateRegistry(output.registry)
      await this.audit(action, id, "started")
      await this.writeRegistry(output.registry, await this.registry())
      await this.audit(action, id, "committed")
      return output.result
    })
  }

  private async audit(action: string, id: string, result: string, project?: string, tool?: string, lifecycle?: LifecycleEvent): Promise<void> {
    const file = mcpAuditPath(this.paths)
    await mkdir(dirname(file), { recursive: true, mode: 0o700 })
    const handle = await open(file, "a", 0o600)
    try {
      await handle.writeFile(JSON.stringify({ ts: new Date().toISOString(), capability: `experimental.positronic.mcp.server.${action}`, id, result, project, tool, ...lifecycle }) + "\n")
      await handle.sync()
    } finally { await handle.close() }
  }

  private async writeRegistry(registry: RegistryV2, previous: RegistryV2): Promise<void> {
    const backups = join(this.paths.home, "mcp", "backups")
    const snapshot = join(backups, `${new Date().toISOString().replaceAll(":", "-")}-registry-snapshot-${crypto.randomUUID().slice(0, 8)}`)
    await mkdir(snapshot, { recursive: true, mode: 0o700 })
    await writeJson(join(snapshot, "registry.json"), previous)
    const snapshots = (await readdir(backups, { withFileTypes: true })).filter((entry) => entry.isDirectory() && entry.name.includes("-registry-snapshot-")).sort((a, b) => a.name.localeCompare(b.name))
    await Promise.all(snapshots.slice(0, -10).map((entry) => rm(join(backups, entry.name), { recursive: true, force: true })))
    await writeJson(registryPath(this.paths), registry)
  }

  private async rebuildRegistryFromBackups(): Promise<unknown[]> {
    const backups = join(this.paths.home, "mcp", "backups")
    const entries = await readdir(backups, { withFileTypes: true }).catch(() => [])
    const servers = await Promise.all(entries.filter((entry) => entry.isDirectory()).map(async (entry) => readJson(join(backups, entry.name, "server.json"))))
    return servers.filter((server): server is InstalledServer => Schema.decodeUnknownOption(InstalledServer)(server)._tag === "Some")
  }

  private async locked<A>(run: () => Promise<A>): Promise<A> {
    // Legacy writers do not honor flock. A legacy lock requires coordinated
    // quiescence at cutover; never infer its death from a PID in this namespace.
    const legacy = join(this.paths.home, "mcp", "registry.lock")
    const owner = await lstat(legacy).catch((cause: NodeJS.ErrnoException) => {
      if (cause.code === "ENOENT") return undefined
      throw cause
    })
    if (owner) throw error("io", "Legacy MCP writer requires coordinated cutover", legacy)
    const lock = await fileLock(join(this.paths.home, "mcp", "registry.flock"))
    try {
      if (await Bun.file(legacy).exists()) throw error("io", "Legacy MCP writer requires coordinated cutover", legacy)
      return await run()
    } finally { await lock.close() }
  }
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
  // Descriptive fields are part of the registry schema. Writing a value the
  // schema rejects would only fail on the next read and take every managed
  // server down with it, so they are validated before the write.
  if (typeof server.displayName !== "string") throw error("invalid-manifest", "invalid MCP server metadata: displayName must be a string")
  if (typeof server.description !== "string") throw error("invalid-manifest", "invalid MCP server metadata: description must be a string")
  if (typeof server.version !== "string" || !server.version.trim()) throw error("invalid-manifest", "invalid MCP server metadata: version must be a non-empty string")
  validateSource(server.source)
  if (server.scope === "global" && server.allowedProjects.length) throw error("invalid-manifest", "global MCP server cannot have project assignments")
  if (new Set(server.allowedProjects.map((project) => project.projectKey)).size !== server.allowedProjects.length ||
    server.allowedProjects.some((project) => !project.projectRoot.startsWith("/") || !project.projectKey)) throw error("invalid-manifest", "invalid MCP project assignments")
}

function validateRegistry(registry: RegistryV2): void {
  if (new Set(registry.servers.map((server) => server.id)).size !== registry.servers.length) throw error("invalid-manifest", "duplicate MCP server ID")
  registry.servers.forEach(validateServer)
}

function hasCapabilities(config: ServerConfig) {
  return config.allowedTools.length > 0 || ["resources", "prompts"].some((kind) =>
    config.permissions?.[kind as "resources" | "prompts"] === undefined ||
    config.permissions[kind as "resources" | "prompts"]!.length > 0)
}

function validateConfig(config: ServerConfig): void {
  if (Schema.decodeUnknownOption(ServerConfig)(config)._tag === "None") throw error("invalid-profile", "invalid MCP server configuration")
  const secretMounts = config.mounts.filter((mount) => mount.kind === "secret")
  if (!["none", "bridge"].includes(config.network) || !Number.isSafeInteger(config.revision) || config.revision < 1 ||
    (config.configurationId !== undefined && !/^[a-f0-9-]{36}$/.test(config.configurationId)) ||
    new Set(config.allowedTools).size !== config.allowedTools.length || config.allowedTools.some((tool) => !toolPattern.test(tool)) ||
    config.mounts.some((mount) => !mount.source.startsWith("/") || !mount.target.startsWith("/") ||
      mount.source.split("/").includes("..") || mount.target.split("/").includes("..") ||
      /[,\0\r\n]/.test(mount.source) || /[,\0\r\n]/.test(mount.target)) ||
    config.mounts.some((mount) => (mount.kind === "secret") !== (mount.name !== undefined) ||
      mount.kind === "secret" && (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(mount.name!) || !mount.readonly ||
        mount.target !== `/app/.secrets/${mount.name!.toLowerCase()}` ||
        /[,\0\r\n]/.test(mount.source) ||
        Object.hasOwn(config.env ?? {}, mount.name!) || Object.hasOwn(config.env ?? {}, `${mount.name}_FILE`))) ||
    new Set(secretMounts.map((mount) => mount.name)).size !== secretMounts.length ||
    Object.entries(config.env ?? {}).some(([name, value]) => !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || value.includes("\0") ||
      value.startsWith("${") && value !== `\${${name}}`)) {
    throw error("invalid-profile", "invalid MCP server configuration")
  }
}

async function checkMounts(config: Pick<ServerConfig, "mounts">): Promise<void> {
  for (const mount of config.mounts) {
    const info = await stat(mount.source).catch(() => undefined)
    if (!info) throw error("invalid-profile", `mount source does not exist: ${mount.source}`)
    if (info.isSocket()) throw error("invalid-profile", "MCP mounts must not expose a host socket")
    const source = await realpath(mount.source).catch(() => mount.source)
    const configuredSocket = process.env.DOCKER_HOST?.startsWith("unix://")
      ? process.env.DOCKER_HOST.slice("unix://".length)
      : undefined
    const engineSockets = await Promise.all(
      ["/var/run/docker.sock", "/run/docker.sock", ...(configuredSocket ? [configuredSocket] : [])]
        .map((socket) => realpath(socket).catch(() => socket)),
    )
    if (engineSockets.some((socket) => {
      const path = relative(source, socket)
      return path === "" || path === "docker.sock" || !!path && !path.startsWith("..") && !isAbsolute(path)
    })) throw error("invalid-profile", "MCP mounts must not expose the Docker Engine socket")
    if (mount.kind === "secret") {
      const link = await lstat(mount.source).catch(() => undefined)
      if (!mount.readonly || !link?.isFile() || link.isSymbolicLink()) {
        throw error("invalid-profile", "secret-file mount must reference a read-only regular non-symlink file")
      }
    }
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
  if (dockerEnabled()) return request<{ Id: string; RepoDigests?: readonly string[] }>("image", [image])
  const proc = Bun.spawn(["docker", "image", "inspect", image, "--format", "{{json .}}"], { stdout: "pipe", stderr: "pipe" })
  const [stdout, stderr, status] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited])
  if (status !== 0) throw error("docker", stderr.trim() || "MCP image is not present")
  const parsed = Schema.decodeUnknownOption(Schema.Struct({ Id: Schema.String, RepoDigests: Schema.optional(Schema.Array(Schema.String)) }))(JSON.parse(stdout))
  if (parsed._tag === "None") throw error("docker", "Docker returned invalid image metadata")
  return parsed.value
}
