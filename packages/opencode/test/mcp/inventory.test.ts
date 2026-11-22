import { describe, expect, test } from "bun:test"
import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { Paths } from "@positronic/projects"
import { McpInventory } from "../../src/mcp/inventory"

const home: McpInventory.Location = { identity: "a".repeat(64), label: "Home", kind: "home" }
const project: McpInventory.Location = {
  identity: "b".repeat(64),
  label: "Demo",
  kind: "project",
  projectKey: "psd_demo",
  projectRoot: "/projects/demo",
}

function installed(overrides: Partial<McpInventory.InstalledServer> = {}): McpInventory.InstalledServer {
  return {
    id: "notes",
    displayName: "Percival Notes",
    scope: "global",
    activated: true,
    allowedProjects: [],
    ...overrides,
  }
}

function open(overrides: Partial<McpInventory.OpenInstance> = {}): McpInventory.OpenInstance {
  return {
    serverId: "notes",
    status: "connected",
    managed: true,
    ownsExecution: true,
    run: "run-1",
    container: "c".repeat(64),
    ...overrides,
  }
}

describe("visibility", () => {
  test("an activated Global server is visible in a project Location", () => {
    const entries = McpInventory.project({ location: project, installed: [installed()], open: [] })
    expect(entries).toHaveLength(1)
    expect(entries[0]?.scope).toBe("global")
  })

  test("a deactivated server is not part of the inventory", () => {
    const entries = McpInventory.project({
      location: home,
      installed: [installed({ activated: false })],
      open: [],
    })
    expect(entries).toEqual([])
  })

  test("a Local server assigned to another project is not visible here", () => {
    const entries = McpInventory.project({
      location: project,
      installed: [
        installed({
          scope: "local",
          allowedProjects: [{ projectKey: "psd_other", projectRoot: "/projects/other" }],
        }),
      ],
      open: [],
    })
    expect(entries).toEqual([])
  })

  test("a Local server assigned to this project is visible here", () => {
    const entries = McpInventory.project({
      location: project,
      installed: [
        installed({
          scope: "local",
          allowedProjects: [{ projectKey: "psd_demo", projectRoot: "/projects/demo" }],
        }),
      ],
      open: [],
    })
    expect(entries).toHaveLength(1)
    expect(entries[0]?.scope).toBe("local")
  })

  test("a Local server is not visible in the HOME Location", () => {
    const entries = McpInventory.project({
      location: home,
      installed: [
        installed({
          scope: "local",
          allowedProjects: [{ projectKey: "psd_demo", projectRoot: "/projects/demo" }],
        }),
      ],
      open: [],
    })
    expect(entries).toEqual([])
  })
})

describe("known state", () => {
  test("an activated server without an observation is not observed, not connected", () => {
    const entries = McpInventory.project({ location: home, installed: [installed()], open: [] })
    expect(entries[0]?.state).toBe("not-observed")
    expect(entries[0]?.reason).toBe("not-started")
  })

  test("a running owned execution is connected", () => {
    const entries = McpInventory.project({ location: home, installed: [installed()], open: [open()] })
    expect(entries[0]?.state).toBe("connected")
    expect(entries[0]?.reason).toBeUndefined()
  })

  test("a managed server without the execution ownership is degraded", () => {
    const entries = McpInventory.project({
      location: home,
      installed: [installed()],
      open: [open({ ownsExecution: false })],
    })
    expect(entries[0]?.state).toBe("degraded")
    expect(entries[0]?.reason).toBe("identity-mismatch")
  })

  test("a closed transport is reported as a transport failure", () => {
    const entries = McpInventory.project({
      location: home,
      installed: [installed()],
      open: [open({ status: "failed", failure: "transport-closed" })],
    })
    expect(entries[0]?.state).toBe("degraded")
    expect(entries[0]?.reason).toBe("transport-closed")
  })

  test("a refused connection is reported as a connection failure", () => {
    const entries = McpInventory.project({
      location: home,
      installed: [installed()],
      open: [open({ status: "failed", failure: "connection-failed" })],
    })
    expect(entries[0]?.state).toBe("degraded")
    expect(entries[0]?.reason).toBe("connection-failed")
  })

  test("a server waiting for authorization keeps its known state", () => {
    const entries = McpInventory.project({
      location: home,
      installed: [installed()],
      open: [open({ status: "needs_auth" })],
    })
    expect(entries[0]?.state).toBe("degraded")
    expect(entries[0]?.reason).toBe("needs-auth")
  })
})

describe("row identity", () => {
  test("the key is opaque and stable for the same server and Location", () => {
    const first = McpInventory.project({ location: home, installed: [installed()], open: [open()] })
    const second = McpInventory.project({ location: home, installed: [installed()], open: [open()] })
    expect(first[0]?.key).toBe(second[0]?.key)
    expect(first[0]?.key).toMatch(/^[a-f0-9]{32}$/)
    expect(first[0]?.key).not.toContain("notes")
    expect(first[0]?.key).not.toContain("c".repeat(64))
  })

  test("the same server in another Location has another key", () => {
    const here = McpInventory.project({ location: home, installed: [installed()], open: [] })
    const there = McpInventory.project({ location: project, installed: [installed()], open: [] })
    expect(here[0]?.key).not.toBe(there[0]?.key)
  })

  test("the published row carries no path, container or run", () => {
    const entries = McpInventory.project({ location: home, installed: [installed()], open: [open()] })
    const page = McpInventory.page({ location: home, entries })
    expect(page.rows).toHaveLength(1)
    const row = page.rows[0]
    expect(Object.keys(row).sort()).toEqual(["key", "label", "location", "scope", "state"])
    expect(JSON.stringify(row)).not.toContain("/projects")
    expect(JSON.stringify(row)).not.toContain("run-1")
    expect(JSON.stringify(row)).not.toContain("c".repeat(64))
  })

  test("the entry keeps the execution identity for the collector", () => {
    const entries = McpInventory.project({ location: home, installed: [installed()], open: [open()] })
    expect(entries[0]?.run).toBe("run-1")
    expect(entries[0]?.container).toBe("c".repeat(64))
  })
})

describe("pagination", () => {
  const servers = [
    installed({ id: "c", displayName: "Weather" }),
    installed({ id: "a", displayName: "Percival Notes" }),
    installed({ id: "b", displayName: "Remote Search" }),
  ]

  test("the order is stable and independent of the registry order", () => {
    const entries = McpInventory.project({ location: home, installed: servers, open: [] })
    expect(entries.map((entry) => entry.label)).toEqual(["Percival Notes", "Remote Search", "Weather"])
  })

  test("a page cuts the rows without moving them", () => {
    const entries = McpInventory.project({ location: home, installed: servers, open: [] })
    const first = McpInventory.page({ location: home, entries, limit: 2 })
    const second = McpInventory.page({ location: home, entries, offset: first.offset + first.rows.length, limit: 2 })
    expect(first.rows.map((row) => row.label)).toEqual(["Percival Notes", "Remote Search"])
    expect(second.rows.map((row) => row.label)).toEqual(["Weather"])
    expect(first.total).toBe(3)
    expect(second.total).toBe(3)
  })

  test("the page reports the Location and bounds the page size", () => {
    const entries = McpInventory.project({ location: project, installed: servers, open: [] })
    const page = McpInventory.page({ location: project, entries, limit: 1000 })
    expect(page.limit).toBe(64)
    expect(page.location).toBe("Demo")
    expect(page.schemaVersion).toBe(1)
  })

  test("an offset beyond the inventory returns no rows and keeps the total", () => {
    const entries = McpInventory.project({ location: home, installed: servers, open: [] })
    const page = McpInventory.page({ location: home, entries, offset: 99 })
    expect(page.rows).toEqual([])
    expect(page.total).toBe(3)
  })

  test("an unusable page request falls back to the default page", () => {
    const entries = McpInventory.project({ location: home, installed: servers, open: [] })
    const page = McpInventory.page({ location: home, entries, offset: Number.NaN, limit: Number.NaN })
    expect(page.offset).toBe(0)
    expect(page.limit).toBe(16)
  })
})

describe("location", () => {
  test("a directory without a capsule is the HOME Location", async () => {
    const directory = join(process.env["TMPDIR"] ?? "/tmp", `mcp-inventory-${crypto.randomUUID()}`)
    await mkdir(directory, { recursive: true })
    const location = await McpInventory.resolveLocation(directory)
    expect(location.kind).toBe("home")
    expect(location.label).toBe("Home")
    expect(location.identity).toMatch(/^[a-f0-9]{64}$/)
  })

  test("a project capsule names the Location without its path", async () => {
    const directory = join(process.env["TMPDIR"] ?? "/tmp", `mcp-inventory-${crypto.randomUUID()}`)
    await mkdir(join(directory, ".positronic"), { recursive: true })
    await Bun.write(join(directory, ".positronic", "project.json"), JSON.stringify({ displayName: "Demo" }))
    const location = await McpInventory.resolveLocation(directory)
    expect(location.kind).toBe("project")
    expect(location.label).toBe("Demo")
    expect(location.projectKey).toBe(Paths.projectKeyForPath(directory))
    expect(location.label).not.toContain(directory)
  })
})
