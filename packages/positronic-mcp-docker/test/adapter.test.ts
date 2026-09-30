import { describe, expect, test } from "bun:test"
import { mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import { DockerMcpAdapter } from "../src/adapter"
import { validateProfile, type ProfileSpec } from "../src/schema"
import { McpStore } from "../src/store"
import { dockerProfileName, projectProfile } from "../src/projection"

const digest = `sha256:${"a".repeat(64)}`

describe("Docker MCP adapter", () => {
  test("passes argv without a shell and keeps the Gateway outside short commands", async () => {
    const calls: string[][] = []
    const adapter = new DockerMcpAdapter({ run: async (args) => { calls.push([...args]); return "ok" } })
    expect(await Effect.runPromise(adapter.catalogList())).toBe("ok")
    expect(await Effect.runPromise(adapter.profileAdd("positronic-demo", "catalog://example/catalog:v1/server"))).toBe("ok")
    expect(await Effect.runPromise(adapter.profileEnableTool("positronic-demo", "search", "query"))).toBe("ok")
    expect(calls).toEqual([
      ["mcp", "catalog", "list"],
      ["mcp", "profile", "server", "add", "positronic-demo", "--server", "catalog://example/catalog:v1/server"],
      ["mcp", "profile", "tools", "positronic-demo", "--enable", "search.query"],
    ])
  })

  test("does not expose Docker stderr from failures", async () => {
    const adapter = new DockerMcpAdapter({ run: async () => { throw new Error("token=supersecret") } })
    const error = await Effect.runPromise(adapter.catalogList().pipe(Effect.flip))
    expect(error.reason).toBe("command-failed")
    expect(error.message).not.toContain("supersecret")
  })

  test("classifies a missing Docker MCP plugin", async () => {
    const adapter = new DockerMcpAdapter({ run: async () => { throw new Error("docker: unknown command: docker mcp") } })
    const error = await Effect.runPromise(adapter.catalogList().pipe(Effect.flip))
    expect(error.reason).toBe("unavailable")
  })

  test("classifies output above the bounded buffer without leaking it", async () => {
    const adapter = new DockerMcpAdapter({ run: async () => { throw Object.assign(new Error("secret output"), { code: "ERR_CHILD_PROCESS_STDIO_MAXBUFFER" }) } })
    const error = await Effect.runPromise(adapter.catalogServersJson("example/catalog:v1").pipe(Effect.flip))
    expect(error.reason).toBe("output-limit")
    expect(error.message).not.toContain("secret output")
  })

  test("does not mistake Docker's generic help for an installed MCP plugin", async () => {
    const adapter = new DockerMcpAdapter({ run: async () => "Usage: docker [OPTIONS] COMMAND" })
    expect(await Effect.runPromise(adapter.available())).toBe(false)
  })
})

describe("F5 profile validation", () => {
  const valid: ProfileSpec = {
    schemaVersion: 2,
    name: "research",
    servers: [{ id: "search", catalog: "ghcr.io/example/catalog:v1", catalogDigest: digest, image: `ghcr.io/example/search@${digest}`, tools: ["query"] }],
  }

  test("requires a fixed catalog identity and local image digest", () => {
    expect(validateProfile(valid)).toBeUndefined()
    expect(validateProfile({ ...valid, servers: [{ ...valid.servers[0]!, catalog: "registry.example.com:5000/team/catalog:v1" }] })).toBeUndefined()
    expect(validateProfile({ ...valid, servers: [{ ...valid.servers[0]!, catalog: "ghcr.io/example/catalog:latest" }] })?.reason).toBe("invalid-profile")
    expect(validateProfile({ ...valid, servers: [{ ...valid.servers[0]!, image: "ghcr.io/example/search:v1" }] })?.reason).toBe("invalid-profile")
  })

  test("rejects ambiguous server and tool names", () => {
    expect(validateProfile({ ...valid, servers: [valid.servers[0]!, valid.servers[0]!] })?.reason).toBe("invalid-profile")
    expect(validateProfile({ ...valid, servers: [{ ...valid.servers[0]!, tools: ["query", "query"] }] })?.reason).toBe("invalid-profile")
  })

  test("keeps v1 activation intact while storing v2 profiles separately", async () => {
    const root = await mkdtemp(join(tmpdir(), "positronic-mcp-v2-"))
    const legacy = join(root, "mcp.json")
    const profile = join(root, "profiles", "research.json")
    await writeFile(legacy, JSON.stringify({ schemaVersion: 1, active: ["github"] }))
    const store = new McpStore()
    await Effect.runPromise(store.writeProfile(profile, valid))
    expect(await Effect.runPromise(store.readProfile(profile))).toEqual(valid)
    expect(await Effect.runPromise(store.readActivation(legacy))).toMatchObject({ active: ["github"] })
    await expect(Effect.runPromise(store.readActivationV2(legacy))).rejects.toMatchObject({ reason: "invalid-activation" })
    expect(JSON.parse(await readFile(legacy, "utf8"))).toEqual({ schemaVersion: 1, active: ["github"] })
  })
})

test("project composition gives local servers precedence without sharing Docker profile names", () => {
  const global = { schemaVersion: 2 as const, active: [{ scope: "global" as const, name: "research" }] }
  const local = { schemaVersion: 2 as const, active: [{ scope: "local" as const, name: "research" }] }
  const base: ProfileSpec = { schemaVersion: 2, name: "research", servers: [{ id: "search", catalog: "ghcr.io/example/base:v1", catalogDigest: digest, image: `example/base@${digest}`, tools: ["query"] }] }
  const override: ProfileSpec = { ...base, servers: [{ ...base.servers[0]!, catalog: "ghcr.io/example/local:v1" }] }
  const result = projectProfile("/tmp/project-a", global, local, [{ scope: "global", profile: base }, { scope: "local", profile: override }])
  expect(result).not.toBeInstanceOf(Error)
  if (result instanceof Error) return
  expect(result.servers).toMatchObject([{ id: "search", scope: "local", catalog: "ghcr.io/example/local:v1" }])
  expect(result.dockerProfile).not.toBe(dockerProfileName("/tmp/project-b"))
  expect(projectProfile("/tmp/project-a", global, local, [{ scope: "global", profile: base }])).toMatchObject({ reason: "not-found" })
})
