import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, Layer } from "effect"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { Paths, Projects } from "@positronic/projects"
import { ContainerBroker } from "../src/broker"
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
  test("activates only registered manifests and builds project-scoped MCP config", async () => {
    const { paths } = await setup()
    const service = make(paths)
    const projects = Projects.make(paths)
    const activation = await Effect.runPromise(
      service.activate("demo", "github").pipe(Effect.provideService(Projects.Service, projects), Effect.provide(fsLayer)),
    )
    expect(activation.active).toEqual(["github"])
    const config = await Effect.runPromise(service.activeConfigs(join(paths.projects, "Projects", "demo")))
    expect(config.github?.command).toEqual(["docker", "run", "--rm", "--init", "--interactive", "--network", "bridge", `example/github@${digest}`])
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
})
