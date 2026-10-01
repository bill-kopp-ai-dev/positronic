import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Paths } from "@positronic/projects"
import { ManagedServers } from "../src/managed"
import { mcpAuditPath } from "../src/paths"

const imageId = `sha256:${"a".repeat(64)}`

async function setup() {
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
  return { managed, home, first, second }
}

describe("managed MCP servers", () => {
  test("installs disabled, gates global and local tools, and revokes immediately", async () => {
    const { managed, first, second } = await setup()
    const local = await managed.install({ id: "notes", displayName: "Notes", description: "", version: "1", scope: "local", source: { type: "local-image", imageId } })
    expect(local.activated).toBe(false)
    expect((await managed.status(local.id, first)).status).toBe("disabled")
    expect(await managed.effective(first)).toEqual({})
    const allowed = await managed.allowProject("notes", { projectKey: Paths.projectKeyForPath(first), projectRoot: first }, local.revision)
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
    await managed.revokeProject("notes", Paths.projectKeyForPath(first), active.revision)
    expect(managed.authorize(first, "notes", "read")).rejects.toThrow("not allowed")

    const global = await managed.install({ id: "search", displayName: "Search", description: "", version: "1", scope: "global", source: { type: "local-image", imageId } })
    await managed.saveConfig(global.id, undefined, { network: "bridge", mounts: [], allowedTools: ["query"] }, 0)
    await managed.activate(global.id, true, global.revision)
    expect(Object.keys(await managed.effective(first))).toEqual(["search"])
    expect(Object.keys(await managed.effective(second))).toEqual(["search"])
  })

  test("migrates v1 with backup and keeps legacy execution until explicit promotion", async () => {
    const { managed, home, first } = await setup()
    await mkdir(join(home, "mcp"), { recursive: true })
    await writeFile(join(home, "mcp", "registry.json"), JSON.stringify({ schemaVersion: 1, manifests: [{
      id: "notes", version: "1", displayName: "Notes", description: "", runtime: { type: "container", image: `example/notes@${imageId}` }, transport: "stdio", scope: "project",
    }] }))
    await writeFile(join(first, ".positronic", "mcp.json"), JSON.stringify({ schemaVersion: 1, active: ["notes"] }))
    expect((await managed.migrate(true)).servers).toEqual(["notes"])
    const migrated = await managed.migrate(false)
    expect(migrated.backup).toContain("registry-v1")
    expect(await Bun.file(join(migrated.backup!, "projects", Paths.projectKeyForPath(first), "mcp.json")).exists()).toBe(true)
    expect((await managed.rollbackMigration(migrated.backup!)).restored).toEqual(["notes"])
    expect((await Bun.file(join(home, "mcp", "registry.json")).json()).schemaVersion).toBe(1)
    await managed.migrate(false)
    expect((await managed.legacyActive(first)).map((item) => item.id)).toEqual(["notes"])
    const old = await managed.inspect("notes")
    const stopped = await managed.activate("notes", false, old.revision)
    expect(await managed.legacyActive(first)).toEqual([])
    const allowed = await managed.allowProject("notes", { projectKey: Paths.projectKeyForPath(first), projectRoot: first }, stopped.revision)
    await managed.saveConfig("notes", first, { network: "none", mounts: [], allowedTools: ["read"] }, 0)
    const active = await managed.activate("notes", true, allowed.revision)
    expect((await managed.legacyActive(first)).length).toBe(1)
    const promoted = await managed.promote("notes", active.revision)
    expect(promoted.legacy).toBe(false)
    expect(await managed.legacyActive(first)).toEqual([])
    expect(Object.keys(await managed.effective(first))).toEqual(["notes"])
    const deleted = await managed.delete("notes", promoted.revision, "notes")
    expect((await managed.registry()).legacyManifests).toEqual([])
    await managed.restore(deleted.backup)
    expect((await managed.registry()).legacyManifests?.map((item) => item.id)).toEqual(["notes"])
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

    const local = await managed.scope("notes", "local", active.revision)
    const assigned = await managed.allowProject("notes", { projectKey: Paths.projectKeyForPath(first), projectRoot: first }, local.revision)
    await managed.saveConfig("notes", first, { network: "none", mounts: [], allowedTools: ["read"] }, 0)
    expect(Object.keys(await managed.effective(first))).toEqual(["notes"])

    const global = await managed.scope("notes", "global", assigned.revision)
    expect(await managed.config("notes")).toBeUndefined()
    expect(await managed.effective(first)).toEqual({})
    await managed.saveConfig("notes", undefined, { network: "none", mounts: [], allowedTools: ["read"] }, 0)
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
    expect((await selective.status("notes", first)).status).toBe("image-missing")
    expect(selective.authorize(first, "notes", "read")).rejects.toThrow("differs")
    expect((await readFile(mcpAuditPath(Paths.resolvePositronicPaths({ HOME: home, POSITRONIC_HOME: home, POSITRONIC_PROJECTS: home })), "utf8"))
      .split("\n").filter(Boolean).map((line) => JSON.parse(line) as { id: string; result: string })
      .some((entry) => entry.id === "notes" && entry.result === "denied")).toBe(true)
  })

  test("recovers an orphaned inventory lock and rejects a changed image identity", async () => {
    const { managed, home } = await setup()
    await mkdir(join(home, "mcp"), { recursive: true })
    await writeFile(join(home, "mcp", "registry.lock"), JSON.stringify({ pid: 99999999, at: 1 }))
    const installed = await managed.install({ id: "notes", displayName: "Notes", description: "", version: "1", scope: "global", source: { type: "local-image", imageId } })
    expect(installed.id).toBe("notes")
    const wrong = new ManagedServers(Paths.resolvePositronicPaths({ HOME: home, POSITRONIC_HOME: home, POSITRONIC_PROJECTS: home }), async () => ({ Id: `sha256:${"b".repeat(64)}` }))
    expect(wrong.checkImage({ type: "local-image", imageId })).rejects.toThrow("differs")
  })

  test("reports malformed v2 inventory as corruption rather than a v1 migration", async () => {
    const { managed, home } = await setup()
    await mkdir(join(home, "mcp"), { recursive: true })
    await writeFile(join(home, "mcp", "registry.json"), JSON.stringify({ schemaVersion: 2, servers: [{ id: "broken" }] }))
    expect(managed.registry()).rejects.toThrow("invalid MCP server registry")
  })
})
