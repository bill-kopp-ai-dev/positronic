import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, rename, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, Layer } from "effect"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { Paths, Projects } from "@positronic/projects"
import { ContainerBroker } from "../src/broker"
import { DockerMcpAdapter } from "../src/adapter"
import { make } from "../src/service"

const digest = "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
const fsLayer: Layer.Layer<FSUtil.Service, never, never> = LayerNode.compile(FSUtil.node)

async function setup() {
  const root = await mkdtemp(join(tmpdir(), "positronic-mcp-docker-"))
  const home = join(root, "home")
  const projects = join(root, "projects")
  await mkdir(join(projects, "Projects", "demo", ".positronic"), { recursive: true })
  await writeFile(join(projects, "Projects", "demo", ".positronic", "project.json"), JSON.stringify({ schemaVersion: 1, displayName: "Demo", createdAt: 1 }))
  await writeFile(join(projects, "Projects", "demo", ".positronic", "policy.json"), JSON.stringify({ schemaVersion: 1, default: "allow" }))
  await mkdir(join(home, "mcp"), { recursive: true })
  await writeFile(
    join(home, "mcp", "registry.json"),
    JSON.stringify({
      schemaVersion: 1,
      manifests: [
        {
          id: "github",
          version: "1.0.0",
          displayName: "GitHub",
          description: "GitHub MCP",
          runtime: { type: "container", image: `example/github@${digest}` },
          transport: "stdio",
          scope: "global",
          capabilities: ["repository.search"],
        },
      ],
    }),
  )
  return { home, projects, paths: Paths.resolvePositronicPaths({ HOME: root, POSITRONIC_HOME: home, POSITRONIC_PROJECTS: projects }) }
}

describe("mcp docker", () => {
  test("decodes read-only Docker JSON into structured catalog, server and profile data", async () => {
    const { paths } = await setup()
    const reference = "registry.example.com:5000/team/catalog@sha256:" + "a".repeat(64)
    const calls: string[][] = []
    const adapter = new DockerMcpAdapter({ run: async (args) => {
      calls.push([...args])
      if (args.includes("inspect")) return JSON.stringify({ type: "image", image: `example/search@${digest}`, snapshot: { server: { name: "search", image: `example/search@${digest}`, tools: [{ name: "query" }] } } })
      if (args.includes("server") && args.includes("ls")) return JSON.stringify([{ name: "search", image: `example/search@${digest}` }])
      if (args.includes("profile") && args.includes("show")) return JSON.stringify({ id: "research", name: "Research", servers: [] })
      if (args.includes("profile")) return JSON.stringify([{ id: "research", name: "Research" }])
      return JSON.stringify([{ ref: reference, digest: "a".repeat(64), title: "Catalog" }])
    } })
    const service = make(paths, new ContainerBroker(), adapter)
    expect(await Effect.runPromise(service.catalog(reference))).toMatchObject({ ref: reference, title: "Catalog" })
    expect(await Effect.runPromise(service.servers(reference))).toMatchObject([{ name: "search" }])
    expect(await Effect.runPromise(service.server(reference, "search"))).toMatchObject({ snapshot: { server: { name: "search" } } })
    expect(await Effect.runPromise(service.profiles())).toMatchObject([{ id: "research" }])
    expect(await Effect.runPromise(service.profile("research"))).toMatchObject({ name: "Research", servers: [] })
    expect(calls.some((args) => args.join(" ").includes("catalog server ls") && args.includes("json"))).toBe(true)
    await expect(Effect.runPromise(service.catalog("missing"))).rejects.toMatchObject({ reason: "not-found" })
    await expect(Effect.runPromise(service.profile("missing"))).rejects.toMatchObject({ reason: "not-found" })
  })

  test("rejects malformed Docker JSON and keeps missing-plugin failures recoverable", async () => {
    const { paths } = await setup()
    const broken = make(paths, new ContainerBroker(), new DockerMcpAdapter({ run: async () => "not json" }))
    await expect(Effect.runPromise(broken.catalogs())).rejects.toMatchObject({ reason: "docker" })
    const absent = make(paths, new ContainerBroker(), new DockerMcpAdapter({ run: async () => { throw new Error("unknown command: docker mcp") } }))
    const error = await Effect.runPromise(absent.profiles().pipe(Effect.flip))
    expect(error.reason).toBe("docker")
    expect(error.message).not.toContain("unknown command")
  })
  test("read-only inspection supports non-image catalog servers without relaxing validation", async () => {
    const { paths } = await setup()
    const reference = "ghcr.io/example/catalog:v1"
    const adapter = new DockerMcpAdapter({ run: async (args) => {
      if (args.includes("inspect")) return JSON.stringify({
        type: "registry",
        source: "https://registry.example.com/server",
        snapshot: { server: { name: "remote" } },
      })
      if (args.includes("server")) return JSON.stringify([{ name: "remote", type: "registry" }])
      return JSON.stringify([{ ref: reference, digest: "a".repeat(64) }])
    } })
    const service = make(paths, new ContainerBroker(), adapter)
    expect(await Effect.runPromise(service.server(reference, "remote"))).toMatchObject({
      type: "registry",
      source: "https://registry.example.com/server",
      snapshot: { server: { name: "remote" } },
    })
  })
  test("verifies the exact digest returned by Docker MCP before trusting a catalog", async () => {
    const { paths } = await setup()
    const calls: string[][] = []
    const adapter = new DockerMcpAdapter({ run: async (args) => {
      calls.push([...args])
      return `${"a".repeat(64)}\n`
    } })
    const service = make(paths, new ContainerBroker(), adapter)
    expect(await Effect.runPromise(service.catalogVerify("ghcr.io/example/catalog:v1", digest))).toMatchObject({ ref: "ghcr.io/example/catalog:v1" })
    expect(calls).toEqual([["mcp", "catalog", "show", "ghcr.io/example/catalog:v1", "--format", "json", "--yq", ".digest"]])
    await expect(Effect.runPromise(service.catalogVerify("ghcr.io/example/catalog:v1", `sha256:${"b".repeat(64)}`))).rejects.toMatchObject({ reason: "invalid-profile" })
    await expect(Effect.runPromise(service.catalogVerify("ghcr.io/example/catalog:latest", digest))).rejects.toMatchObject({ reason: "invalid-profile" })
    expect(calls).toHaveLength(2)
  })

  test("shows compact installed catalog metadata without reading a large server list", async () => {
    const { paths } = await setup()
    const calls: string[][] = []
    const adapter = new DockerMcpAdapter({ run: async (args) => {
      calls.push([...args])
      return JSON.stringify([{ ref: "ghcr.io/example/catalog:v1", digest: "a".repeat(64), title: "Example" }])
    } })
    const service = make(paths, new ContainerBroker(), adapter)
    expect(JSON.parse(await Effect.runPromise(service.catalogShow("ghcr.io/example/catalog:v1")))).toMatchObject({ title: "Example" })
    expect(calls).toEqual([["mcp", "catalog", "list", "--format", "json"]])
  })

  test("reconciles a project profile with an explicit tool allowlist and durable audit", async () => {
    const { home, paths } = await setup()
    const root = join(paths.projects, "Projects", "demo")
    const catalog = "ghcr.io/example/catalog:v1"
    const image = `ghcr.io/example/search@${digest}`
    await mkdir(join(root, ".positronic", "mcp", "profiles"), { recursive: true })
    await writeFile(join(root, ".positronic", "mcp.json"), JSON.stringify({ schemaVersion: 2, active: [{ scope: "local", name: "research" }] }))
    await writeFile(join(root, ".positronic", "mcp", "profiles", "research.json"), JSON.stringify({
      schemaVersion: 2, name: "research", servers: [{ id: "search", catalog, catalogDigest: digest, image, tools: ["query"] }],
    }))
    const calls: string[][] = []
    let failEnable = false
    let driftOnCreate = false
    let installedCatalogDigest = "a".repeat(64)
    const profiles = new Map<string, { id: string; name: string; servers: Array<{ type: "image"; image: string; catalogRef: string; tools: string[] | null; snapshot: { server: { name: string; image: string } } }> }>()
    const adapter = new DockerMcpAdapter({ run: async (args) => {
      calls.push([...args])
      if (args[1] === "catalog" && args[2] === "show") return installedCatalogDigest
      if (args[1] === "catalog" && args[2] === "server") return JSON.stringify({ type: "image", image, snapshot: { server: { name: "search", image, tools: [{ name: "query" }, { name: "lookup" }] } } })
      if (args[1] === "profile" && args[2] === "list") return JSON.stringify([...profiles.values()])
      if (args[1] === "profile" && args[2] === "create") {
        if (driftOnCreate) installedCatalogDigest = "b".repeat(64)
        const id = args.at(-1)!
        profiles.set(id, { id, name: id, servers: [] })
        return "created"
      }
      if (args[1] === "profile" && args[2] === "server") {
        profiles.get(args[4]!)!.servers.push({ type: "image", image, catalogRef: catalog, tools: null, snapshot: { server: { name: "search", image } } })
        return "added"
      }
      if (args[1] === "profile" && args[2] === "tools") {
        const server = profiles.get(args[3]!)!.servers[0]!
        if (args[4] === "--disable-all") server.tools = []
        if (args[4] === "--enable") {
          if (failEnable) throw new Error("private Docker failure")
          server.tools!.push(args[5]!.split(".")[1]!)
        }
        return "updated"
      }
      if (args[1] === "profile" && args[2] === "show") return JSON.stringify(profiles.get(args[3]!))
      if (args[1] === "profile" && args[2] === "remove") { profiles.delete(args[3]!); return "removed" }
      throw new Error("unexpected Docker MCP command")
    } })
    const service = make(paths, new ContainerBroker(), adapter)
    const marker = await Effect.runPromise(service.profileReconcile(root))
    expect(marker.profile.startsWith("positronic-")).toBe(true)
    expect(profiles.get(marker.profile)?.servers[0]?.tools).toEqual(["query"])
    expect(JSON.parse(await readFile(join(root, ".positronic", "mcp", "gateway.json"), "utf8"))).toEqual(marker)
    const audit = (await readFile(join(home, "logs", "audit.jsonl"), "utf8")).trim().split("\n").map((line) => JSON.parse(line))
    expect(audit.map((entry) => entry.result)).toEqual(["started", "committed"])
    const before = calls.length
    expect(await Effect.runPromise(service.profileReconcile(root))).toEqual(marker)
    expect(calls.slice(before).some((args) => ["create", "add", "tools"].includes(args[2]!))).toBe(false)
    await writeFile(join(root, ".positronic", "mcp", "profiles", "research.json"), JSON.stringify({
      schemaVersion: 2, name: "research", servers: [{ id: "search", catalog, catalogDigest: digest, image, tools: ["lookup"] }],
    }))
    failEnable = true
    await expect(Effect.runPromise(service.profileReconcile(root))).rejects.toMatchObject({ reason: "docker" })
    expect(profiles.size).toBe(1)
    expect(JSON.parse(await readFile(join(root, ".positronic", "mcp", "gateway.json"), "utf8"))).toEqual(marker)
    expect((await readFile(join(home, "logs", "audit.jsonl"), "utf8")).trim().split("\n").map((line) => JSON.parse(line).result)).toEqual(["started", "committed", "verified", "started", "failed"])
    failEnable = false
    driftOnCreate = true
    await expect(Effect.runPromise(service.profileReconcile(root))).rejects.toMatchObject({ reason: "invalid-profile" })
    expect(profiles.size).toBe(1)
    expect(JSON.parse(await readFile(join(root, ".positronic", "mcp", "gateway.json"), "utf8"))).toEqual(marker)
    expect((await readFile(join(home, "logs", "audit.jsonl"), "utf8")).trim().split("\n").map((line) => JSON.parse(line).result)).toEqual(["started", "committed", "verified", "started", "failed", "started", "failed"])
    driftOnCreate = false
    installedCatalogDigest = "a".repeat(64)
    await writeFile(join(root, ".positronic", "mcp", "profiles", "research.json"), JSON.stringify({
      schemaVersion: 2, name: "research", servers: [{ id: "search", catalog, catalogDigest: digest, image, tools: ["query", "lookup"] }],
    }))
    await rename(join(home, "logs", "audit.jsonl"), join(home, "logs", "audit.previous.jsonl"))
    await mkdir(join(home, "logs", "audit.jsonl"))
    const beforeAuditFailure = calls.length
    await expect(Effect.runPromise(service.profileReconcile(root))).rejects.toMatchObject({ reason: "io" })
    expect(calls.slice(beforeAuditFailure).some((args) => args[2] === "create")).toBe(false)
  })

  test("rejects a profile when the installed server image or tool differs", async () => {
    const { paths } = await setup()
    const root = join(paths.projects, "Projects", "demo")
    const catalog = "ghcr.io/example/catalog:v1"
    const image = `ghcr.io/example/search@${digest}`
    await mkdir(join(root, ".positronic", "mcp", "profiles"), { recursive: true })
    await writeFile(join(root, ".positronic", "mcp.json"), JSON.stringify({ schemaVersion: 2, active: [{ scope: "local", name: "research" }] }))
    await writeFile(join(root, ".positronic", "mcp", "profiles", "research.json"), JSON.stringify({
      schemaVersion: 2, name: "research", servers: [{ id: "search", catalog, catalogDigest: digest, image, tools: ["query"] }],
    }))
    const adapter = new DockerMcpAdapter({ run: async (args) => args[2] === "show"
      ? "a".repeat(64)
      : JSON.stringify({ type: "image", image, snapshot: { server: { name: "search", image, tools: [{ name: "query" }] } } }),
    })
    const service = make(paths, new ContainerBroker(), adapter)
    expect((await Effect.runPromise(service.profileValidate(root))).servers).toHaveLength(1)
    await writeFile(join(root, ".positronic", "mcp", "profiles", "research.json"), JSON.stringify({
      schemaVersion: 2, name: "research", servers: [{ id: "search", catalog, catalogDigest: digest, image, tools: ["missing"] }],
    }))
    await expect(Effect.runPromise(service.profileValidate(root))).rejects.toMatchObject({ reason: "invalid-profile" })
    await writeFile(join(root, ".positronic", "mcp", "profiles", "research.json"), JSON.stringify({
      schemaVersion: 2, name: "research", servers: [{ id: "search", catalog, catalogDigest: digest, image, tools: ["mcp-add"] }],
    }))
    await expect(Effect.runPromise(service.profileValidate(root))).rejects.toMatchObject({ reason: "invalid-profile" })
  })

  test("previews v2 global and local profiles without changing legacy registry", async () => {
    const { home, paths } = await setup()
    const root = join(paths.projects, "Projects", "demo")
    const server = { id: "search", catalog: "ghcr.io/example/catalog:v1", catalogDigest: digest, image: `example/search@${digest}`, tools: ["query"] }
    await mkdir(join(home, "mcp", "profiles"), { recursive: true })
    await mkdir(join(root, ".positronic", "mcp", "profiles"), { recursive: true })
    await writeFile(join(home, "mcp", "activation.json"), JSON.stringify({ schemaVersion: 2, active: [{ scope: "global", name: "research" }] }))
    await writeFile(join(root, ".positronic", "mcp.json"), JSON.stringify({ schemaVersion: 2, active: [{ scope: "local", name: "research" }] }))
    await writeFile(join(home, "mcp", "profiles", "research.json"), JSON.stringify({ schemaVersion: 2, name: "research", servers: [server] }))
    await writeFile(join(root, ".positronic", "mcp", "profiles", "research.json"), JSON.stringify({ schemaVersion: 2, name: "research", servers: [{ ...server, catalog: "ghcr.io/example/local:v1" }] }))
    const preview = await Effect.runPromise(make(paths).profilePreview(root))
    expect(preview.dockerProfile.startsWith("positronic-")).toBe(true)
    expect(preview.servers).toMatchObject([{ id: "search", scope: "local", catalog: "ghcr.io/example/local:v1" }])
    expect(JSON.parse(await readFile(join(home, "mcp", "registry.json"), "utf8"))).toHaveProperty("schemaVersion", 1)
  })

  test("activates only registered manifests and builds project-scoped MCP config", async () => {
    const { paths } = await setup()
    const service = make(paths)
    const projects = Projects.make(paths)
    const activation = await Effect.runPromise(
      service.activate("demo", "github").pipe(Effect.provideService(Projects.Service, projects), Effect.provide(fsLayer)),
    )
    expect(activation.active).toEqual(["github"])
    const config = await Effect.runPromise(service.activeConfigs(join(paths.projects, "Projects", "demo")))
    expect(config.github?.command).toEqual(["docker", "run", "--pull=never", "--rm", "--init", "--interactive", "--network", "bridge", `example/github@${digest}`])
    await mkdir(join(paths.projects, "Projects", "demo", "packages", "nested"), { recursive: true })
    expect(await Effect.runPromise(service.activeConfigs(join(paths.projects, "Projects", "demo", "packages", "nested")))).toHaveProperty("github")
  })

  test("rejects mutable container images", async () => {
    const { home, paths } = await setup()
    await writeFile(
      join(home, "mcp", "registry.json"),
      JSON.stringify({ schemaVersion: 1, manifests: [{ id: "github", version: "1", displayName: "GitHub", description: "", runtime: { type: "container", image: "example/github:latest" }, transport: "stdio", scope: "global" }] }),
    )
    const exit = await Effect.runPromise(make(paths).list().pipe(Effect.exit))
    expect(exit._tag).toBe("Failure")
  })

  test("rejects secret references until a resolver is available", async () => {
    const { home, paths } = await setup()
    await writeFile(
      join(home, "mcp", "registry.json"),
      JSON.stringify({ schemaVersion: 1, manifests: [{ id: "github", version: "1", displayName: "GitHub", description: "", runtime: { type: "container", image: `example/github@${digest}` }, transport: "stdio", scope: "global", secrets: [{ secretRef: "github-token", envName: "GITHUB_TOKEN" }] }] }),
    )

    await expect(Effect.runPromise(make(paths).list())).rejects.toMatchObject({ reason: "invalid-manifest" })
  })

  test("broker uses structured Docker arguments", async () => {
    const calls: readonly string[][] = []
    const broker = new ContainerBroker({
      run: async (args) => {
        ;(calls as string[][]).push([...args])
        return "container-id\n"
      },
    })
    const result = await Effect.runPromise(
      broker.up({ id: "github", version: "1", displayName: "GitHub", description: "", runtime: { type: "container", image: `example/github@${digest}` }, transport: "stdio", scope: "global", mounts: [{ source: "/tmp/source", target: "/workspace", readonly: true }], network: "none" }),
    )
    expect(result.id).toBe("container-id")
    expect(calls[0]).toContain("type=bind,src=/tmp/source,dst=/workspace,readonly")
  })

  test("broker only operates on owned containers and bounds log tails", async () => {
    const calls: string[][] = []
    const broker = new ContainerBroker({
      run: async (args) => {
        calls.push([...args])
        if (args[0] === "ps") return '{"ID":"owned","Image":"example/github","Status":"Up","Names":"owned","Labels":"positronic.mcp=github"}\n'
        return "ok"
      },
    })

    await Effect.runPromise(broker.logs("owned", 100))
    expect(calls.at(-1)).toEqual(["logs", "--tail", "100", "owned"])
    await expect(Effect.runPromise(broker.down("unowned"))).rejects.toMatchObject({ reason: "not-found" })
    await expect(Effect.runPromise(broker.logs("owned", -1))).rejects.toMatchObject({ reason: "docker" })
  })
})
