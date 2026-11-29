import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, writeFile, rm, stat, symlink, chmod } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createHash } from "node:crypto"
import { createServer } from "node:net"
import { Paths } from "@positronic/projects"
import { ManagedServers, redactConfig, redactTransitionPreview, type TransitionInput } from "../src/managed"
import { mcpAuditPath } from "../src/paths"
import { Schema } from "effect"
import { ServerConfig } from "../src/schema"

const imageId = `sha256:${"a".repeat(64)}`

async function setup(authorized = true) {
  const root = await mkdtemp(join(tmpdir(), "positronic-managed-mcp-"))
  const home = join(root, "home")
  const projects = join(root, "Projects")
  const first = join(projects, "one")
  const second = join(projects, "two")
  for (const project of [first, second]) {
    await mkdir(join(project, ".positronic"), { recursive: true })
    await writeFile(join(project, ".positronic", "project.json"), "{}")
  }
  const paths = Paths.resolvePositronicPaths({ HOME: root, POSITRONIC_HOME: home, POSITRONIC_PROJECTS: root })
  const managed = new ManagedServers(paths, async () => ({ Id: imageId, RepoDigests: [`example/notes@${imageId}`] }))
  if (authorized) await managed.authorizeLocalImage(imageId, 0)
  return { managed, home, first, second }
}

async function transition(managed: ManagedServers, input: TransitionInput) {
  const preview = await managed.previewTransition(input)
  expect(preview.blockers).toEqual([])
  return managed.applyTransition(preview.proposal, preview.previewToken, crypto.randomUUID(), input.targetScope === "global" ? input.id : undefined)
}

describe("managed MCP servers", () => {
  test("local images require explicit persisted authorization by full ID and CAS", async () => {
    const { managed, home } = await setup(false)
    const input = { id: "notes", displayName: "Notes", description: "", version: "1", scope: "global" as const,
      source: { type: "local-image" as const, imageId } }
    expect(await managed.localImageAuthorizations()).toEqual({ schemaVersion: 1, revision: 0, images: [] })
    await expect(managed.install(input)).rejects.toThrow("not authorized")
    for (const id of ["notes:latest", "sha256:aaaa", `sha256:${"A".repeat(64)}`]) {
      await expect(managed.authorizeLocalImage(id, 0)).rejects.toThrow()
    }
    await expect(managed.authorizeLocalImage(`sha256:${"b".repeat(64)}`, 0)).rejects.toThrow("identity differs")
    const approved = await managed.authorizeLocalImage(imageId, 0)
    expect(approved.revision).toBe(1)
    expect(approved.images.map((image) => image.imageId)).toEqual([imageId])
    await expect(managed.authorizeLocalImage(imageId, 0)).rejects.toThrow("revision conflict")
    expect((await managed.authorizeLocalImage(imageId, 1)).revision).toBe(1)
    const reload = new ManagedServers(Paths.resolvePositronicPaths({ HOME: home, POSITRONIC_HOME: home }))
    expect(await reload.localImageAuthorizations()).toEqual(approved)
    expect((await stat(join(home, "mcp", "local-image-authorizations.json"))).mode & 0o777).toBe(0o600)
    expect(await Bun.file(join(home, "mcp", "capabilities.lock")).exists()).toBe(false)
    const server = await managed.install(input)
    await managed.saveConfig(server.id, undefined, { network: "none", mounts: [], allowedTools: ["read"] }, 0)
    const active = await managed.activate(server.id, true, server.revision)
    const revoked = await managed.revokeLocalImage(imageId, 1)
    expect(revoked.revision).toBe(2)
    await expect(managed.checkImage(server.source)).rejects.toThrow("not authorized")
    await expect(managed.discoveryCommand(server.id)).rejects.toThrow("not authorized")
    await expect(managed.authorize(home, server.id, "read")).rejects.toThrow("not authorized")
    expect(await managed.effective(home)).toEqual({})
    await expect(managed.image(server.id, server.source, active.revision)).rejects.toThrow("not authorized")
    const inactive = await managed.activate(server.id, false, active.revision)
    await expect(managed.activate(server.id, true, inactive.revision)).rejects.toThrow("not authorized")
    const backup = await managed.delete(server.id, inactive.revision, server.id)
    await expect(managed.restore(backup.backup)).rejects.toThrow("not authorized")
    await managed.authorizeLocalImage(imageId, 2)
    expect((await managed.restore(backup.backup)).id).toBe(server.id)
    const audit = await readFile(mcpAuditPath(Paths.resolvePositronicPaths({ HOME: home, POSITRONIC_HOME: home })), "utf8")
    expect(audit).toContain("authorize-local-image")
    expect(audit).toContain("revoke-local-image")
    expect(audit).toContain('"result":"denied"')
  })

  test("authorization corruption fails closed and revocation does not need an available image", async () => {
    const { managed, home } = await setup()
    const offline = new ManagedServers(Paths.resolvePositronicPaths({ HOME: home, POSITRONIC_HOME: home }), async () => { throw new Error("unavailable") })
    expect((await offline.revokeLocalImage(imageId, 1)).images).toEqual([])
    const file = join(home, "mcp", "local-image-authorizations.json")
    for (const value of [{}, { schemaVersion: 1, revision: 2, images: [
      { imageId, authorizedAt: "now" }, { imageId, authorizedAt: "now" },
    ] }]) {
      await writeFile(file, JSON.stringify(value))
      await expect(managed.checkImage({ type: "local-image", imageId })).rejects.toThrow("Invalid local image authorization registry")
      await expect(managed.authorizeLocalImage(imageId, 2)).rejects.toThrow("Invalid local image authorization registry")
    }
  })

  test("hardens runtime and discovery commands and rejects host network profiles", async () => {
    const { managed, home } = await setup()
    const server = await managed.install({ id: "offline", displayName: "Offline", description: "", version: "1", scope: "global", source: { type: "local-image", imageId } })
    const command = await managed.discoveryCommand(server.id, undefined, { network: "none", mounts: [] })
    expect(command).toContain("--cap-drop=ALL")
    expect(command).toContain("--security-opt=no-new-privileges:true")
    expect(command).toContain("/app/.local:rw,nosuid,nodev")
    expect(command.slice(command.indexOf("--network"), command.indexOf("--network") + 2)).toEqual(["--network", "none"])
    expect(Schema.decodeUnknownOption(ServerConfig)({ schemaVersion: 2, serverId: server.id, revision: 1,
      network: "host", mounts: [], allowedTools: [] })._tag).toBe("None")
    for (const mounts of [
      [{ source: `${home},readonly`, target: "/data", readonly: false }],
      [{ source: home, target: "/data,readonly", readonly: false }],
      [{ source: `${home}\nnext`, target: "/data", readonly: false }],
    ]) {
      await expect(managed.saveConfig(server.id, undefined, { network: "none", mounts, allowedTools: [] }, 0))
        .rejects.toThrow("invalid MCP server configuration")
    }
    const socket = join(home, "engine.sock")
    const listener = createServer()
    await new Promise<void>((resolve, reject) => listener.listen(socket, resolve).once("error", reject))
    try {
      await expect(managed.saveConfig(server.id, undefined, {
        network: "none", mounts: [{ source: socket, target: "/var/run/docker.sock" }], allowedTools: [],
      }, 0)).rejects.toThrow("must not expose a host socket")
    } finally {
      await new Promise<void>((resolve, reject) => listener.close((cause) => cause ? reject(cause) : resolve()))
    }
    await rm(home, { recursive: true, force: true })
  })

  test("container resource profiles apply to runtime and draft discovery and survive setup edits", async () => {
    const { managed } = await setup()
    const server = await managed.install({ id: "bounded", displayName: "Bounded", description: "", version: "1", scope: "global", source: { type: "local-image", imageId } })
    const resources = { memoryMiB: 256, cpus: 0.5, cpuShares: 256, pidsLimit: 64, readOnly: true }
    const config = await managed.saveConfig(server.id, undefined, { network: "none", mounts: [], allowedTools: ["read"], resources }, 0)
    const expected = ["--memory", "256m", "--memory-swap", "256m", "--cpus", "0.5", "--cpu-shares", "256", "--pids-limit", "64", "--read-only"]
    for (const command of [managed.command(server, config), await managed.discoveryCommand(server.id, undefined, { network: "none", mounts: [] })]) {
      expect(command.slice(command.indexOf("--memory"), command.indexOf("--memory") + expected.length)).toEqual(expected)
    }
    const updated = await managed.saveConfig(server.id, undefined, { network: "bridge", mounts: [], allowedTools: ["read"] }, config.revision)
    expect(updated.resources).toEqual(resources)
    for (const resources of [{ memoryMiB: -1 }, { cpus: 0 }, { cpuShares: 1 }, { pidsLimit: 1.5 }]) {
      await expect(managed.saveConfig(server.id, undefined, { network: "none", mounts: [], allowedTools: [], resources }, updated.revision)).rejects.toThrow("invalid MCP server configuration")
    }
    const cleared = await managed.saveConfig(server.id, undefined, { network: "none", mounts: [], allowedTools: [], resources: {} }, updated.revision)
    expect(managed.command(server, cleared)).not.toContain("--memory")
    expect(managed.command(server, cleared)).not.toContain("--read-only")
  })

  test("resources and prompts use the same scope and revocation gates as tools", async () => {
    const { managed, first, second } = await setup()
    const server = await managed.install({ id: "resources", displayName: "Resources", description: "", version: "1", scope: "local", source: { type: "local-image", imageId } })
    const assigned = (await transition(managed, { id: server.id, targetScope: "local", expectedServerRevision: server.revision, projects: [{ projectKey: Paths.projectKeyForPath(first), projectRoot: first }], activateWhenReady: false, saveDisabledDraft: true })).server
    await managed.saveConfig(server.id, first, { network: "none", mounts: [], allowedTools: [],
      permissions: { resources: ["data://allowed"], prompts: ["summarize"], resourceTemplates: [] } }, 0)
    const active = await managed.activate(server.id, true, assigned.revision)
    await managed.authorize(first, server.id, "data://allowed", "resources")
    await managed.authorize(first, server.id, "summarize", "prompts")
    await expect(managed.authorize(first, server.id, "data://denied", "resources")).rejects.toThrow("not allowed")
    await expect(managed.authorize(second, server.id, "summarize", "prompts")).rejects.toThrow("not allowed in this project")
    await managed.activate(server.id, false, active.revision)
    await expect(managed.authorize(first, server.id, "data://allowed", "resources")).rejects.toThrow("not active")
  })

  test("public config and transition projections expose env names without values", async () => {
    const { managed } = await setup()
    const server = await managed.install({ id: "notes", displayName: "Notes", description: "", version: "1", scope: "global", source: { type: "local-image", imageId } })
    const secret = "synthetic-mcp-secret-canary"
    const config = await managed.saveConfig(server.id, undefined, {
      network: "none", mounts: [], allowedTools: ["read"], env: { API_TOKEN: secret, PUBLIC_VALUE: "visible-value" },
    }, 0)
    const exposed = redactConfig(config)
    expect(exposed.env).toEqual({ API_TOKEN: "${API_TOKEN}", PUBLIC_VALUE: "${PUBLIC_VALUE}" })
    expect(JSON.stringify(exposed)).not.toContain(secret)
    expect(JSON.stringify(exposed)).not.toContain("visible-value")
    expect((await managed.config(server.id))?.env).toEqual({ API_TOKEN: secret, PUBLIC_VALUE: "visible-value" })

    const preview = redactTransitionPreview(await managed.previewTransition({
      id: server.id, targetScope: "global", expectedServerRevision: config.revision, projects: [], activateWhenReady: false,
    }))
    expect(preview.sourceProfiles[0]?.config?.env).toEqual({ API_TOKEN: "${API_TOKEN}", PUBLIC_VALUE: "${PUBLIC_VALUE}" })
    expect(preview.destinationProfiles[0]?.config?.env).toEqual({ API_TOKEN: "${API_TOKEN}", PUBLIC_VALUE: "${PUBLIC_VALUE}" })
    expect(JSON.stringify(preview)).not.toContain(secret)
    expect(JSON.stringify(preview)).not.toContain("visible-value")
  })

  test("projects read-only secret-file references without reading or exposing file contents", async () => {
    const { managed, home } = await setup()
    const source = join(home, "agentmail_api_key")
    const syntheticContent = "synthetic-only-agentmail-key"
    const server = await managed.install({ id: "agentmail", displayName: "AgentMail", description: "", version: "0.4.0", scope: "global", source: { type: "local-image", imageId } })
    await writeFile(source, syntheticContent, { mode: 0o600 })
    const prior = await managed.saveConfig(server.id, undefined, {
      network: "bridge", mounts: [], allowedTools: ["mail_get_status"],
      env: { AGENTMAIL_API_KEY: "synthetic-legacy-literal", AGENTMAIL_TIMEOUT: "5" },
    }, 0)
    const config = await managed.saveConfig(server.id, undefined, {
      network: "bridge",
      mounts: [{ source, target: "/app/.secrets/agentmail_api_key", readonly: true, kind: "secret", name: "AGENTMAIL_API_KEY" }],
      allowedTools: ["mail_get_status"],
    }, prior.revision)

    const publicConfig = redactConfig(config)
    expect(publicConfig.mounts[0]?.source).toBe(source)
    expect(JSON.stringify(publicConfig)).not.toContain(syntheticContent)
    expect(JSON.stringify(publicConfig)).not.toContain("synthetic-legacy-literal")
    expect(config.env).toEqual({ AGENTMAIL_TIMEOUT: "5" })
    const command = await managed.discoveryCommand(server.id)
    expect(command).toContain(`type=bind,src=${source},dst=/app/.secrets/agentmail_api_key,readonly`)
    expect(command).toContain("AGENTMAIL_API_KEY_FILE=/app/.secrets/agentmail_api_key")
    expect(command).not.toContain(syntheticContent)
    expect(command).not.toContain("AGENTMAIL_API_KEY=")
  })

  test("rejects symlinked, writable, and literal-environment secret-file mappings", async () => {
    const { managed, home } = await setup()
    const source = join(home, "agentmail_api_key")
    const link = join(home, "agentmail_api_key_link")
    const server = await managed.install({ id: "agentmail", displayName: "AgentMail", description: "", version: "0.4.0", scope: "global", source: { type: "local-image", imageId } })
    await writeFile(source, "synthetic-only", { mode: 0o600 })
    await symlink(source, link)
    const secretMount = { target: "/app/.secrets/agentmail_api_key", readonly: true, kind: "secret" as const, name: "AGENTMAIL_API_KEY" }

    await expect(managed.saveConfig(server.id, undefined, {
      network: "bridge", mounts: [{ ...secretMount, source: link }], allowedTools: ["mail_get_status"],
    }, 0)).rejects.toThrow("regular non-symlink file")
    await expect(managed.saveConfig(server.id, undefined, {
      network: "bridge", mounts: [{ ...secretMount, source, readonly: false }], allowedTools: ["mail_get_status"],
    }, 0)).rejects.toThrow("invalid MCP server configuration")
    await expect(managed.saveConfig(server.id, undefined, {
      network: "bridge", mounts: [{ ...secretMount, source }], allowedTools: ["mail_get_status"], env: { AGENTMAIL_API_KEY: "literal-secret" },
    }, 0)).rejects.toThrow("invalid MCP server configuration")
    await expect(managed.saveConfig(server.id, undefined, {
      network: "bridge", mounts: [{ ...secretMount, source: `${source},readonly=false` }], allowedTools: ["mail_get_status"],
    }, 0)).rejects.toThrow("invalid MCP server configuration")
  })

  test("discovers from an unsaved draft without changing the saved profile", async () => {
    const { managed, home, first, second } = await setup()
    const server = await managed.install({ id: "notes", displayName: "Notes", description: "", version: "1", scope: "local", source: { type: "local-image", imageId } })
    await transition(managed, { id: server.id, targetScope: "local", expectedServerRevision: server.revision,
      projects: [{ projectKey: Paths.projectKeyForPath(first), projectRoot: first }], activateWhenReady: false, saveDisabledDraft: true })
    const command = await managed.discoveryCommand("notes", first, { network: "bridge", mounts: [{ source: first, target: "/vault", readonly: true }] })
    expect(command).toContain("bridge")
    expect(command).toContain("io.positronic.server-name=notes")
    expect(command).toContain(`io.positronic.server=${createHash("sha256").update(`${home}:${server.id}:${server.configurationId}`).digest("hex")}`)
    expect(command).toContain(`type=bind,src=${first},dst=/vault,readonly`)
    expect(await managed.config("notes", first)).toBeUndefined()
    expect(managed.discoveryCommand("notes", second, { network: "none", mounts: [] })).rejects.toThrow("not assigned")
    expect(managed.discoveryCommand("notes", first, { network: "none", mounts: [{ source: "/missing", target: "/vault", readonly: true }] })).rejects.toThrow("does not exist")
  })

  test("passes configured environment and inherits explicitly referenced host variables", async () => {
    const { managed } = await setup()
    const server = await managed.install({ id: "osm", displayName: "OSM", description: "", version: "1", scope: "global", source: { type: "local-image", imageId } })
    await managed.saveConfig(server.id, undefined, {
      network: "bridge", mounts: [], allowedTools: [],
      env: { USER_AGENT: "positronic-test/1.0", FROM_HEADER: "mcp-test@example.invalid", API_KEY: "${API_KEY}" },
    }, 0)
    const command = await managed.discoveryCommand(server.id, undefined, { network: "bridge", mounts: [] })
    expect(command).toContain("USER_AGENT=positronic-test/1.0")
    expect(command).toContain("FROM_HEADER=mcp-test@example.invalid")
    expect(command).toContain("--env")
    expect(command).toContain("API_KEY")
    expect(command).not.toContain("API_KEY=${API_KEY}")
  })

  test("preserves configured environment when a client omits the optional field", async () => {
    const { managed } = await setup()
    const server = await managed.install({ id: "osm", displayName: "OSM", description: "", version: "1", scope: "global", source: { type: "local-image", imageId } })
    const configured = await managed.saveConfig(server.id, undefined, {
      network: "bridge", mounts: [], allowedTools: [], env: { USER_AGENT: "positronic-test/1.0" },
    }, 0)
    const updated = await managed.saveConfig(server.id, undefined, {
      network: "bridge", mounts: [], allowedTools: ["osm_get_health"],
    }, configured.revision)
    expect(updated.env).toEqual({ USER_AGENT: "positronic-test/1.0" })
  })

  test("browses host paths without reading file contents", async () => {
    const { managed, first } = await setup()
    await writeFile(join(first, "note.txt"), "private data")
    const result = await managed.browsePath(first)
    expect(result.directory).toBe(first)
    expect(result.entries).toContainEqual({ path: join(first, "note.txt"), kind: "file" })
    expect((await managed.browsePath(join(first, "note.txt"))).directory).toBe(first)
    expect(JSON.stringify(result)).not.toContain("private data")
    expect(managed.browsePath("relative/path")).rejects.toThrow("absolute")
  })

  test("installs disabled, gates global and local tools, and revokes immediately", async () => {
    const { managed, first, second } = await setup()
    const local = await managed.install({ id: "notes", displayName: "Notes", description: "", version: "1", scope: "local", source: { type: "local-image", imageId } })
    expect(local.activated).toBe(false)
    expect((await managed.status(local.id, first)).status).toBe("disabled")
    expect(await managed.effective(first)).toEqual({})
    const allowed = (await transition(managed, { id: "notes", targetScope: "local", expectedServerRevision: local.revision,
      projects: [{ projectKey: Paths.projectKeyForPath(first), projectRoot: first }], activateWhenReady: false, saveDisabledDraft: true })).server
    const configured = await managed.saveConfig("notes", first, { network: "none", mounts: [], allowedTools: ["read"] }, 0)
    expect(configured.revision).toBe(1)
    const active = await managed.activate("notes", true, allowed.revision)
    expect((await managed.status("notes", first)).status).toBe("ready")
    expect((await managed.status("notes", second)).status).toBe("unassigned")
    expect(Object.keys(await managed.effective(first))).toEqual(["notes"])
    expect(await managed.effective(second)).toEqual({})
    await managed.authorize(first, "notes", "read")
    expect(managed.authorize(first, "notes", "write")).rejects.toThrow("not allowed")
    expect(managed.authorize(second, "notes", "read")).rejects.toThrow("not allowed")
    await transition(managed, { id: "notes", targetScope: "local", expectedServerRevision: active.revision,
      projects: [], activateWhenReady: false, saveDisabledDraft: true })
    expect(managed.authorize(first, "notes", "read")).rejects.toThrow("not active")

    const global = await managed.install({ id: "search", displayName: "Search", description: "", version: "1", scope: "global", source: { type: "local-image", imageId } })
    await managed.saveConfig(global.id, undefined, { network: "bridge", mounts: [], allowedTools: ["query"] }, 0)
    await managed.activate(global.id, true, global.revision)
    expect(Object.keys(await managed.effective(first))).toEqual(["search"])
    expect(Object.keys(await managed.effective(second))).toEqual(["search"])
  })

  test("resolves local access from a registered project's nested directory", async () => {
    const { managed, first, second } = await setup()
    const server = await managed.install({ id: "notes", displayName: "Notes", description: "", version: "1", scope: "local", source: { type: "local-image", imageId } })
    const assigned = (await transition(managed, { id: server.id, targetScope: "local", expectedServerRevision: server.revision,
      projects: [{ projectKey: Paths.projectKeyForPath(first), projectRoot: first }], activateWhenReady: false, saveDisabledDraft: true })).server
    await managed.saveConfig(server.id, first, { network: "none", mounts: [], allowedTools: ["read"] }, 0)
    await managed.activate(server.id, true, assigned.revision)
    const nested = join(first, "source", "opencode")
    await mkdir(nested, { recursive: true })
    expect((await managed.status(server.id, nested)).status).toBe("ready")
    expect((await managed.config(server.id, nested))?.allowedTools).toEqual(["read"])
    expect(Object.keys(await managed.effective(nested))).toEqual(["notes"])
    await managed.authorize(nested, server.id, "read")

    const other = join(second, "source")
    await mkdir(other, { recursive: true })
    expect((await managed.status(server.id, other)).status).toBe("unassigned")
    expect(await managed.effective(other)).toEqual({})
    expect(managed.authorize(other, server.id, "read")).rejects.toThrow("not allowed")
    const escape = join(first, "linked-out")
    await symlink(second, escape, "dir")
    expect((await managed.status(server.id, escape)).status).toBe("unassigned")
    expect(managed.authorize(escape, server.id, "read")).rejects.toThrow("not allowed")
  })

  test("keeps a revoked project's setup for reassignment until explicitly forgotten", async () => {
    const { managed, first } = await setup()
    const installed = await managed.install({ id: "notes", displayName: "Notes", description: "", version: "1", scope: "local", source: { type: "local-image", imageId } })
    const project = { projectKey: Paths.projectKeyForPath(first), projectRoot: first }
    const assigned = (await transition(managed, { id: "notes", targetScope: "local", expectedServerRevision: installed.revision,
      projects: [project], activateWhenReady: false, saveDisabledDraft: true })).server
    await managed.saveConfig("notes", first, { network: "none", mounts: [{ source: first, target: "/vault", readonly: false }], allowedTools: ["notes_read"] }, 0)
    expect((await managed.status("notes", first)).status).toBe("disabled")
    expect((await managed.status("notes", first, false)).status).toBe("ready")
    const active = await managed.activate("notes", true, assigned.revision)
    const revoked = (await transition(managed, { id: "notes", targetScope: "local", expectedServerRevision: active.revision,
      projects: [], activateWhenReady: false, saveDisabledDraft: true })).server
    expect((await managed.status("notes", first)).status).toBe("disabled")
    expect(await managed.retainedConfig("notes", first)).toMatchObject({ allowedTools: ["notes_read"], mounts: [{ source: first, target: "/vault", readonly: false }] })
    const restored = (await transition(managed, { id: "notes", targetScope: "local", expectedServerRevision: revoked.revision,
      projects: [project], activateWhenReady: true })).server
    expect((await managed.status("notes", first)).status).toBe("ready")
    expect((await managed.config("notes", first))?.allowedTools).toEqual(["notes_read"])
    const revokedAgain = (await transition(managed, { id: "notes", targetScope: "local", expectedServerRevision: restored.revision,
      projects: [], activateWhenReady: false, saveDisabledDraft: true })).server
    await managed.forgetRetainedConfig("notes", first, revokedAgain.revision)
    expect(await managed.retainedConfig("notes", first)).toBeUndefined()
    const assignedWithoutSetup = (await transition(managed, { id: "notes", targetScope: "local", expectedServerRevision: revokedAgain.revision,
      projects: [project], activateWhenReady: false, saveDisabledDraft: true })).server
    await managed.activate("notes", true, assignedWithoutSetup.revision)
    expect((await managed.status("notes", first)).status).toBe("pending-configuration")
  })

  test("server deletion backs up dormant project setups and restore returns them", async () => {
    const { managed, first } = await setup()
    const installed = await managed.install({ id: "notes", displayName: "Notes", description: "", version: "1", scope: "local", source: { type: "local-image", imageId } })
    const project = { projectKey: Paths.projectKeyForPath(first), projectRoot: first }
    const assigned = (await transition(managed, { id: "notes", targetScope: "local", expectedServerRevision: installed.revision,
      projects: [project], activateWhenReady: false, saveDisabledDraft: true })).server
    await managed.saveConfig("notes", first, { network: "none", mounts: [], allowedTools: ["notes_read"] }, 0)
    const revoked = (await transition(managed, { id: "notes", targetScope: "local", expectedServerRevision: assigned.revision,
      projects: [], activateWhenReady: false, saveDisabledDraft: true })).server
    expect(await managed.retainedProjects("notes")).toEqual([first])
    const deleted = await managed.delete("notes", revoked.revision, "notes")
    expect(await Bun.file(join(first, ".positronic", "mcp", "servers", "notes.json")).exists()).toBe(false)
    await managed.restore(deleted.backup)
    expect((await managed.retainedConfig("notes", first))?.allowedTools).toEqual(["notes_read"])
  })

  test("rejects v1 inventory instead of executing old manifests", async () => {
    const { managed, home } = await setup()
    await mkdir(join(home, "mcp"), { recursive: true })
    await writeFile(join(home, "mcp", "registry.json"), JSON.stringify({ schemaVersion: 1, manifests: [{
      id: "notes", version: "1", displayName: "Notes", description: "", runtime: { type: "container", image: `example/notes@${imageId}` }, transport: "stdio", scope: "project",
    }] }))
    expect(managed.registry()).rejects.toThrow("invalid MCP server registry")
    expect(managed.list()).rejects.toThrow("invalid MCP server registry")
  })

  test("rejects obsolete compatibility fields in a v2 inventory", async () => {
    const { managed, home } = await setup()
    await mkdir(join(home, "mcp"), { recursive: true })
    await writeFile(join(home, "mcp", "registry.json"), JSON.stringify({ schemaVersion: 2, servers: [], legacyManifests: [] }))
    expect(managed.registry()).rejects.toThrow("obsolete MCP inventory fields")
    await writeFile(join(home, "mcp", "registry.json"), JSON.stringify({ schemaVersion: 2, servers: [{ legacy: true }] }))
    expect(managed.registry()).rejects.toThrow("obsolete MCP inventory fields")
  })

  test("deletion backs up configuration without touching the image", async () => {
    const { managed } = await setup()
    const server = await managed.install({ id: "notes", displayName: "Notes", description: "", version: "1", scope: "global", source: { type: "local-image", imageId } })
    await managed.saveConfig("notes", undefined, { network: "none", mounts: [], allowedTools: [] }, 0)
    expect(managed.delete("notes", server.revision, "wrong")).rejects.toThrow("confirm")
    const deleted = await managed.delete("notes", server.revision, "notes")
    expect(await Bun.file(join(deleted.backup, "server.json")).exists()).toBe(true)
    expect(await managed.list()).toEqual([])
    const restored = await managed.restore(deleted.backup)
    expect(restored.id).toBe("notes")
    expect((await managed.config("notes"))?.allowedTools).toEqual([])
  })

  test("requires a fresh configuration after scope, image, or installation changes", async () => {
    const { managed, first } = await setup()
    const server = await managed.install({ id: "notes", displayName: "Notes", description: "", version: "1", scope: "global", source: { type: "local-image", imageId } })
    await managed.saveConfig("notes", undefined, { network: "none", mounts: [], allowedTools: ["read"] }, 0)
    const active = await managed.activate("notes", true, server.revision)
    expect(Object.keys(await managed.effective(first))).toEqual(["notes"])

    const local = (await transition(managed, { id: "notes", targetScope: "local", expectedServerRevision: active.revision,
      projects: [{ projectKey: Paths.projectKeyForPath(first), projectRoot: first }], activateWhenReady: true })).server
    expect(Object.keys(await managed.effective(first))).toEqual(["notes"])

    const global = (await transition(managed, { id: "notes", targetScope: "global", expectedServerRevision: local.revision,
      projects: [], activateWhenReady: true })).server
    expect((await managed.config("notes"))?.allowedTools).toEqual(["read"])
    const updated = await managed.image("notes", { type: "local-image", imageId }, global.revision)
    expect(await managed.config("notes")).toBeUndefined()
    expect(await managed.effective(first)).toEqual({})

    await managed.delete("notes", updated.revision, "notes")
    const reinstalled = await managed.install({ id: "notes", displayName: "Notes", description: "", version: "2", scope: "global", source: { type: "local-image", imageId } })
    await managed.activate("notes", true, reinstalled.revision)
    expect(await managed.effective(first)).toEqual({})
  })

  test("loads healthy servers when another installed image is unavailable", async () => {
    const { managed, home, first } = await setup()
    for (const id of ["notes", "search"]) {
      const server = await managed.install({ id, displayName: id, description: "", version: "1", scope: "global", source: { type: "local-image", imageId } })
      await managed.saveConfig(id, undefined, { network: "none", mounts: [], allowedTools: ["read"] }, 0)
      await managed.activate(id, true, server.revision)
    }
    const selective = new ManagedServers(Paths.resolvePositronicPaths({ HOME: home, POSITRONIC_HOME: home, POSITRONIC_PROJECTS: home }), async () => ({ Id: imageId }))
    const registry = await selective.registry()
    await writeFile(join(home, "mcp", "registry.json"), JSON.stringify({
      ...registry,
      servers: registry.servers.map((server) => server.id === "notes" ? { ...server, source: { type: "local-image", imageId: `sha256:${"b".repeat(64)}` } } : server),
    }))
    expect(Object.keys(await selective.effective(first))).toEqual(["search"])
    expect((await selective.status("notes", first)).status).toBe("error")
    expect(selective.authorize(first, "notes", "read")).rejects.toThrow("not authorized")
    expect((await readFile(mcpAuditPath(Paths.resolvePositronicPaths({ HOME: home, POSITRONIC_HOME: home, POSITRONIC_PROJECTS: home })), "utf8"))
      .split("\n").filter(Boolean).map((line) => JSON.parse(line) as { id: string; result: string })
      .some((entry) => entry.id === "notes" && entry.result === "denied")).toBe(true)
  })

  test("preserves legacy inventory locks for coordinated cutover and rejects a changed image identity", async () => {
    const { managed, home } = await setup()
    await mkdir(join(home, "mcp"), { recursive: true })
    await writeFile(join(home, "mcp", "registry.lock"), JSON.stringify({ pid: 99999999, at: 1 }))
    await expect(managed.install({ id: "notes", displayName: "Notes", description: "", version: "1", scope: "global", source: { type: "local-image", imageId } })).rejects.toThrow("coordinated cutover")
    expect(JSON.parse(await readFile(join(home, "mcp", "registry.lock"), "utf8")).pid).toBe(99999999)
    const wrong = new ManagedServers(Paths.resolvePositronicPaths({ HOME: home, POSITRONIC_HOME: home, POSITRONIC_PROJECTS: home }), async () => ({ Id: `sha256:${"b".repeat(64)}` }))
    expect(wrong.checkImage({ type: "local-image", imageId })).rejects.toThrow("differs")
  })

  test("reports malformed v2 inventory as corruption rather than a v1 migration", async () => {
    const { managed, home } = await setup()
    await mkdir(join(home, "mcp"), { recursive: true })
    await writeFile(join(home, "mcp", "registry.json"), JSON.stringify({ schemaVersion: 2, servers: [{ id: "broken" }] }))
    expect(managed.registry()).rejects.toThrow("invalid MCP server registry")
  })

  test("names the broken server field in a corrupt inventory", async () => {
    const { managed, home } = await setup()
    await mkdir(join(home, "mcp"), { recursive: true })
    await writeFile(join(home, "mcp", "registry.json"), JSON.stringify({ schemaVersion: 2, servers: [{
      id: "weather", displayName: "Weather", description: "", version: false, transport: "stdio", activated: false,
      scope: "global", allowedProjects: [], revision: 1, source: { type: "local-image", imageId },
    }] }))
    await expect(managed.registry()).rejects.toThrow('server "weather" has invalid field "version" (servers[0].version)')
  })

  test("lists and discards corrupt registry entries with a backup and audit receipt", async () => {
    const { managed, home } = await setup()
    await mkdir(join(home, "mcp"), { recursive: true })
    await writeFile(join(home, "mcp", "registry.json"), JSON.stringify({ schemaVersion: 2, servers: [{ id: "weather", version: false }] }))
    expect((await managed.repairRegistry()).repaired).toBe(false)
    await expect(managed.repairRegistry("discard")).rejects.toThrow("type repair-registry")
    const result = await managed.repairRegistry("discard", "repair-registry")
    expect(result.repaired).toBe(true)
    expect(await managed.list()).toEqual([])
    expect(await Bun.file(join(result.backup!, "registry.json")).exists()).toBe(true)
    expect(await readFile(mcpAuditPath(Paths.resolvePositronicPaths({ HOME: home, POSITRONIC_HOME: home })), "utf8")).toContain("repair-registry")
  })

  test("writes a recoverable registry snapshot before mutation", async () => {
    const { managed, home } = await setup()
    await managed.install({ id: "notes", displayName: "Notes", description: "", version: "1", scope: "global", source: { type: "local-image", imageId } })
    const backups = await (await import("node:fs/promises")).readdir(join(home, "mcp", "backups"))
    expect(backups.some((entry) => entry.includes("registry-snapshot"))).toBe(true)
  })

  test("scope change archives obsolete configuration files and supports recovery", async () => {
    const { managed, first, home } = await setup()
    const global = await managed.install({ id: "notes", displayName: "Notes", description: "", version: "1", scope: "global", source: { type: "local-image", imageId } })
    await managed.saveConfig("notes", undefined, { network: "none", mounts: [], allowedTools: ["read"] }, 0)
    const globalConfig = join(home, "mcp", "servers", "notes.json")
    expect(await Bun.file(globalConfig).exists()).toBe(true)
    const localResult = await transition(managed, { id: "notes", targetScope: "local", expectedServerRevision: global.revision,
      projects: [{ projectKey: Paths.projectKeyForPath(first), projectRoot: first }], activateWhenReady: false })
    const local = localResult.server
    expect(await Bun.file(globalConfig).exists()).toBe(false)
    const localConfig = join(first, ".positronic", "mcp", "servers", "notes.json")
    expect(await Bun.file(localConfig).exists()).toBe(true)
    const globalAgain = await transition(managed, { id: "notes", targetScope: "global", expectedServerRevision: local.revision,
      projects: [], activateWhenReady: false })
    expect(await Bun.file(localConfig).exists()).toBe(false)
    expect(await Bun.file(globalConfig).exists()).toBe(true)
    const restored = await managed.recoverTransition("notes", globalAgain.backup, globalAgain.server.revision, "notes")
    expect(restored.scope).toBe("local")
    expect(await Bun.file(localConfig).exists()).toBe(true)
  })

  test("saveConfig logs an audit entry when a mount is missing", async () => {
    const { managed, home, first } = await setup()
    const server = await managed.install({ id: "notes", displayName: "Notes", description: "", version: "1", scope: "local", source: { type: "local-image", imageId } })
    await transition(managed, { id: "notes", targetScope: "local", expectedServerRevision: server.revision,
      projects: [{ projectKey: Paths.projectKeyForPath(first), projectRoot: first }], activateWhenReady: false, saveDisabledDraft: true })
    const auditPath = mcpAuditPath(Paths.resolvePositronicPaths({ HOME: home, POSITRONIC_HOME: home, POSITRONIC_PROJECTS: home }))
    const before = await readFile(auditPath, "utf8").then((value) => value.split("\n").filter(Boolean).length).catch(() => 0)
    expect(managed.saveConfig("notes", first, {
      network: "none",
      mounts: [{ source: "/this/does/not/exist", target: "/data", readonly: true }],
      allowedTools: ["read"],
    }, 0)).rejects.toThrow("does not exist")
    const audit = (await readFile(auditPath, "utf8"))
      .split("\n").filter(Boolean).map((line) => JSON.parse(line) as { id: string; result: string }).slice(before)
    expect(audit.some((entry) => entry.id === "notes" && entry.result === "started")).toBe(true)
    expect(audit.some((entry) => entry.id === "notes" && entry.result === "failed")).toBe(true)
    expect(audit.some((entry) => entry.id === "notes" && entry.result === "committed")).toBe(false)
  })

  test("delete logs the audit 'started' entry even when the backup fails", async () => {
    const { managed, home } = await setup()
    const server = await managed.install({ id: "notes", displayName: "Notes", description: "", version: "1", scope: "global", source: { type: "local-image", imageId } })
    await mkdir(join(home, "mcp", "backups"), { recursive: true, mode: 0o500 })
    await chmod(join(home, "mcp", "backups"), 0o500)
    expect(managed.delete("notes", server.revision, "notes")).rejects.toThrow()
    const audit = (await readFile(mcpAuditPath(Paths.resolvePositronicPaths({ HOME: home, POSITRONIC_HOME: home, POSITRONIC_PROJECTS: home })), "utf8"))
      .split("\n").filter(Boolean).map((line) => JSON.parse(line) as { id: string; result: string })
    expect(audit.some((entry) => entry.id === "notes" && entry.result === "started")).toBe(true)
    expect(audit.some((entry) => entry.id === "notes" && entry.result === "failed")).toBe(true)
    await mkdir(join(home, "mcp", "backups"), { recursive: true, mode: 0o700 })
  })

  test("activate is a no-op when the desired state matches the registry", async () => {
    const { managed } = await setup()
    const server = await managed.install({ id: "notes", displayName: "Notes", description: "", version: "1", scope: "global", source: { type: "local-image", imageId } })
    expect(server.activated).toBe(false)
    const unchanged = await managed.activate("notes", false, server.revision)
    expect(unchanged.revision).toBe(server.revision)
    expect(unchanged.activated).toBe(false)
    const activated = await managed.activate("notes", true, server.revision)
    expect(activated.revision).toBe(server.revision + 1)
    expect(activated.activated).toBe(true)
    const stillActive = await managed.activate("notes", true, activated.revision)
    expect(stillActive.revision).toBe(activated.revision)
  })

  test("activate logs a 'failed' audit entry when the revision is stale", async () => {
    const { managed, home } = await setup()
    const server = await managed.install({ id: "notes", displayName: "Notes", description: "", version: "1", scope: "global", source: { type: "local-image", imageId } })
    const auditPath = mcpAuditPath(Paths.resolvePositronicPaths({ HOME: home, POSITRONIC_HOME: home, POSITRONIC_PROJECTS: home }))
    const before = await readFile(auditPath, "utf8").then((value) => value.split("\n").filter(Boolean).length).catch(() => 0)
    expect(managed.activate("notes", true, server.revision + 99)).rejects.toThrow("revision conflict")
    const audit = (await readFile(auditPath, "utf8"))
      .split("\n").filter(Boolean).map((line) => JSON.parse(line) as { id: string; result: string }).slice(before)
    expect(audit.some((entry) => entry.id === "notes" && entry.result === "failed")).toBe(true)
  })

  test("effective resolves a server after the project file is rewritten (projectKey stable)", async () => {
    const { managed, first } = await setup()
    const server = await managed.install({ id: "notes", displayName: "Notes", description: "", version: "1", scope: "local", source: { type: "local-image", imageId } })
    await mkdir(join(first, ".positronic"), { recursive: true })
    await writeFile(join(first, ".positronic", "project.json"), JSON.stringify({ key: Paths.projectKeyForPath(first) }))
    const allowed = (await transition(managed, { id: "notes", targetScope: "local", expectedServerRevision: server.revision,
      projects: [{ projectKey: Paths.projectKeyForPath(first), projectRoot: first }], activateWhenReady: false, saveDisabledDraft: true })).server
    await managed.saveConfig("notes", first, { network: "none", mounts: [], allowedTools: ["read"] }, 0)
    const activated = await managed.activate("notes", true, allowed.revision)
    expect(Object.keys(await managed.effective(first))).toEqual(["notes"])
    await writeFile(join(first, ".positronic", "project.json"), JSON.stringify({ key: Paths.projectKeyForPath(first) }))
    expect(Object.keys(await managed.effective(first))).toEqual(["notes"])
    void activated
  })

  test("requires a source profile, mount decision, typed global confirmation, and records divergent profiles", async () => {
    const { managed, first, second } = await setup()
    const server = await managed.install({ id: "notes", displayName: "Notes", description: "", version: "1", scope: "local", source: { type: "local-image", imageId } })
    const assigned = await transition(managed, { id: "notes", targetScope: "local", expectedServerRevision: server.revision,
      projects: [first, second].map((root) => ({ projectKey: Paths.projectKeyForPath(root), projectRoot: root })),
      activateWhenReady: false, saveDisabledDraft: true })
    await managed.saveConfig("notes", first, { network: "none", mounts: [{ source: first, target: "/data", readonly: true }], allowedTools: ["read"] }, 0)
    await managed.saveConfig("notes", second, { network: "bridge", mounts: [], allowedTools: ["write"], resources: { memoryMiB: 256 } }, 0)
    const base = { id: "notes", targetScope: "global" as const, expectedServerRevision: assigned.server.revision,
      projects: [], activateWhenReady: true }
    expect((await managed.previewTransition(base)).blockers).toContain("Select a source project profile")
    const withSource = { ...base, sourceProjectKey: Paths.projectKeyForPath(first) }
    expect((await managed.previewTransition(withSource)).blockers).toContain("Choose mount handling for global")
    const preview = await managed.previewTransition({ ...withSource, mountDecisions: { global: "reuse" } })
    expect(preview.differences.find((item) => item.projectKey === Paths.projectKeyForPath(second))).toEqual({
      projectKey: Paths.projectKeyForPath(second), network: true, tools: true, mounts: true, env: false, resources: true,
    })
    expect(preview.warnings.join(" ")).toContain(first)
    expect(managed.applyTransition(preview.proposal, preview.previewToken, crypto.randomUUID())).rejects.toThrow("confirm")
    const result = await managed.applyTransition(preview.proposal, preview.previewToken, crypto.randomUUID(), "notes")
    expect(result.server.scope).toBe("global")
    expect(result.server.activated).toBe(true)
    expect((await managed.config("notes"))?.mounts[0]?.source).toBe(first)
    expect(Object.keys(await managed.effective(second))).toEqual(["notes"])
  })

  test("rejects stale previews and repeats one idempotent result", async () => {
    const { managed, first } = await setup()
    const server = await managed.install({ id: "notes", displayName: "Notes", description: "", version: "1", scope: "global", source: { type: "local-image", imageId } })
    await managed.saveConfig("notes", undefined, { network: "none", mounts: [], allowedTools: ["read"] }, 0)
    const proposal = { id: "notes", targetScope: "local" as const, expectedServerRevision: server.revision,
      projects: [{ projectKey: Paths.projectKeyForPath(first), projectRoot: first }], activateWhenReady: true }
    const old = await managed.previewTransition(proposal)
    await managed.saveConfig("notes", undefined, { network: "bridge", mounts: [], allowedTools: ["read"] }, 1)
    expect(managed.applyTransition(old.proposal, old.previewToken, crypto.randomUUID())).rejects.toThrow("preview conflict")
    const fresh = await managed.previewTransition(proposal)
    const key = crypto.randomUUID()
    const firstResult = await managed.applyTransition(fresh.proposal, fresh.previewToken, key)
    const repeated = await managed.applyTransition(fresh.proposal, fresh.previewToken, key)
    expect(repeated).toEqual(firstResult)
    expect((await managed.inspect("notes")).revision).toBe(server.revision + 1)
  })

  test("applies HTTP-shaped previews without hashing transport-only project keys", async () => {
    const { managed, first } = await setup()
    const server = await managed.install({ id: "notes", displayName: "Notes", description: "", version: "1", scope: "global", source: { type: "local-image", imageId } })
    await managed.saveConfig("notes", undefined, { network: "bridge", mounts: [{ source: first, target: "/secrets", readonly: true }], allowedTools: ["mail_read"] }, 0)
    const project = { projectKey: Paths.projectKeyForPath(first), projectRoot: first }
    const local = (await transition(managed, { id: "notes", targetScope: "local", expectedServerRevision: server.revision,
      projects: [project], activateWhenReady: true, mountDecisions: { [project.projectKey]: "reuse" } })).server
    const choices = {
      id: "notes", targetScope: "global" as const, expectedServerRevision: local.revision,
      projects: [], projectKeys: [], activateWhenReady: true, mountDecisions: { global: "reuse" as const },
    } as TransitionInput
    const preview = await managed.previewTransition(choices)
    expect(preview.proposal).not.toHaveProperty("projectKeys")
    const applied = await managed.applyTransition(preview.proposal, preview.previewToken, crypto.randomUUID(), "notes")
    expect(applied.server.scope).toBe("global")
    expect((await managed.config("notes"))?.mounts[0]?.source).toBe(first)
  })

  test("an unfinished journal denies tools and recovery restores the previous scope", async () => {
    const { managed, home, first } = await setup()
    const server = await managed.install({ id: "notes", displayName: "Notes", description: "", version: "1", scope: "global", source: { type: "local-image", imageId } })
    await managed.saveConfig("notes", undefined, { network: "none", mounts: [], allowedTools: ["read"] }, 0)
    const active = await managed.activate("notes", true, server.revision)
    const result = await transition(managed, { id: "notes", targetScope: "local", expectedServerRevision: active.revision,
      projects: [{ projectKey: Paths.projectKeyForPath(first), projectRoot: first }], activateWhenReady: true })
    const journal = join(home, "mcp", "transitions", "notes.json")
    await writeFile(journal, JSON.stringify({ schemaVersion: 1, state: "preparing", backup: result.backup }))
    expect(await managed.effective(first)).toEqual({})
    expect(managed.authorize(first, "notes", "read")).rejects.toThrow("recovery")
    expect(managed.activate("notes", false, result.server.revision)).rejects.toThrow("recovery")
    expect((await managed.status("notes", first)).status).toBe("error")
    const recovered = await managed.recoverTransition("notes", result.backup, result.server.revision, "notes")
    expect(recovered.scope).toBe("global")
    expect(Object.keys(await managed.effective(first))).toEqual(["notes"])
  })

  test("failed second-project staging restores the old registry and never publishes partial access", async () => {
    const { managed, home, first, second } = await setup()
    const server = await managed.install({ id: "notes", displayName: "Notes", description: "", version: "1", scope: "global", source: { type: "local-image", imageId } })
    await managed.saveConfig("notes", undefined, { network: "none", mounts: [], allowedTools: ["read"] }, 0)
    const active = await managed.activate("notes", true, server.revision)
    const preview = await managed.previewTransition({ id: "notes", targetScope: "local", expectedServerRevision: active.revision,
      projects: [first, second].map((projectRoot) => ({ projectKey: Paths.projectKeyForPath(projectRoot), projectRoot })), activateWhenReady: true })
    await writeFile(join(second, ".positronic", "mcp"), "blocks destination directory")
    expect(managed.applyTransition(preview.proposal, preview.previewToken, crypto.randomUUID())).rejects.toThrow("preview conflict")
    // Refresh the preview after the filesystem change, then force staging to fail.
    const fresh = await managed.previewTransition(preview.proposal)
    expect(managed.applyTransition(fresh.proposal, fresh.previewToken, crypto.randomUUID())).rejects.toThrow()
    expect((await managed.inspect("notes")).scope).toBe("global")
    expect(await Bun.file(join(first, ".positronic", "mcp", "servers", "notes.json")).exists()).toBe(false)
    expect(await managed.effective(first)).toEqual({})
    const journal = JSON.parse(await readFile(join(home, "mcp", "transitions", "notes.json"), "utf8")) as { backup: string; state: string }
    expect(journal.state).toBe("failed")
    expect((await stat(journal.backup)).mode & 0o777).toBe(0o700)
    expect((await stat(join(journal.backup, "manifest.json"))).mode & 0o777).toBe(0o600)
    await managed.recoverTransition("notes", journal.backup, active.revision, "notes")
    expect(Object.keys(await managed.effective(first))).toEqual(["notes"])
  })

  test("rejects transitions that already match the current scope or local project set", async () => {
    const { managed, first, second } = await setup()
    const server = await managed.install({ id: "notes", displayName: "Notes", description: "", version: "1", scope: "global", source: { type: "local-image", imageId } })
    const alreadyGlobal = (await managed.previewTransition({ id: "notes", targetScope: "global", expectedServerRevision: server.revision,
      projects: [], activateWhenReady: true })).blockers
    expect(alreadyGlobal).toContain("Server already has global scope")
    const move = (await transition(managed, { id: "notes", targetScope: "local", expectedServerRevision: server.revision,
      projects: [first, second].map((projectRoot) => ({ projectKey: Paths.projectKeyForPath(projectRoot), projectRoot })),
      activateWhenReady: false, saveDisabledDraft: true })).server
    const sameSet = (await managed.previewTransition({ id: "notes", targetScope: "local", expectedServerRevision: move.revision,
      projects: [second, first].map((projectRoot) => ({ projectKey: Paths.projectKeyForPath(projectRoot), projectRoot })),
      activateWhenReady: false, saveDisabledDraft: true })).blockers
    expect(sameSet).toContain("Server already covers these local projects")
  })

  test("restoreFiles surfaces a clear error when the snapshot manifest is corrupted", async () => {
    const { managed, home, first } = await setup()
    const server = await managed.install({ id: "notes", displayName: "Notes", description: "", version: "1", scope: "global", source: { type: "local-image", imageId } })
    await managed.saveConfig("notes", undefined, { network: "none", mounts: [], allowedTools: ["read"] }, 0)
    const active = await managed.activate("notes", true, server.revision)
    const result = await transition(managed, { id: "notes", targetScope: "local", expectedServerRevision: active.revision,
      projects: [{ projectKey: Paths.projectKeyForPath(first), projectRoot: first }], activateWhenReady: true })
    const journal = JSON.parse(await readFile(join(home, "mcp", "transitions", "notes.json"), "utf8")) as { backup: string }
    await rm(join(journal.backup, "manifest.json"))
    expect(managed.recoverTransition("notes", journal.backup, result.server.revision, "notes")).rejects.toThrow("transition snapshot is missing or corrupted")
  })

  test("metadata refuses a value the registry schema would reject and keeps the registry readable", async () => {
    // The CLI once handed the manager `false` for `--version` because yargs
    // reserves that key; the write corrupted the registry and every managed
    // server became unreadable. The manager must reject it before writing.
    const { managed } = await setup()
    const server = await managed.install({ id: "notes", displayName: "Notes", description: "", version: "1", scope: "global", source: { type: "local-image", imageId } })
    await expect(managed.metadata(server.id, { displayName: "Notes", description: "", version: false as unknown as string }, server.revision)).rejects.toThrow("invalid MCP server metadata")
    await expect(managed.metadata(server.id, { displayName: "Notes", description: "", version: "" }, server.revision)).rejects.toThrow("invalid MCP server metadata")
    const listed = await managed.list()
    expect(listed.find((item) => item.id === "notes")?.version).toBe("1")
    const updated = await managed.metadata(server.id, { displayName: "Notes MCP", description: "", version: "0.10.0" }, server.revision)
    expect(updated.version).toBe("0.10.0")
    expect((await managed.list()).find((item) => item.id === "notes")?.version).toBe("0.10.0")
  })
})
