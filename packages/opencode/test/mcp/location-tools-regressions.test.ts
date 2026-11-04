import { expect } from "bun:test"
import { ApplicationTools } from "@opencode-ai/core/tool/application-tools"
import { Tool } from "@opencode-ai/core/tool/tool"
import { ToolRegistry } from "@opencode-ai/core/tool/registry"
import { EventV2 } from "@opencode-ai/core/event"
import { PermissionV2 } from "@opencode-ai/core/permission"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { CrossSpawnSpawner } from "@opencode-ai/core/cross-spawn-spawner"
import { WorkspaceV2 } from "@opencode-ai/core/workspace"
import { Context, Effect, Exit, Fiber, Schema, Scope } from "effect"
import { MCP } from "../../src/mcp"
import { McpLocationTools } from "../../src/mcp/location-tools"
import { InstanceStore } from "../../src/project/instance-store"
import { TestInstance, tmpdirScoped } from "../fixture/fixture"
import { echo, httpFixture, registryFixture, sessionFixture } from "../fixture/mcp-v2"
import { awaitWithTimeout, pollWithTimeout, testEffect } from "../lib/effect"

const it = testEffect(
  LayerNode.compile(LayerNode.group([MCP.node, EventV2.node, ApplicationTools.node, CrossSpawnSpawner.node])),
)
const setup = () =>
  Effect.gen(function* () {
    const mcp = yield* MCP.Service
    const instances = yield* InstanceStore.Service
    const events = yield* EventV2.Service
    const applications = yield* ApplicationTools.Service
    const directory = (yield* TestInstance).directory
    return { mcp, instances, events, applications, directory }
  })
const replacement = Tool.make({
  description: "Collision fixture",
  input: Schema.Unknown,
  output: Schema.String,
  execute: () => Effect.succeed("existing"),
  toModelOutput: ({ output }) => [{ type: "text", text: output }],
})

it.instance("explicit workspace placement refuses MCP registration without closing the existing manager", () =>
  Effect.gen(function* () {
    const input = yield* setup()
    const server = yield* httpFixture()
    yield* input.mcp.add("workspace", server.config)
    const context = yield* registryFixture({ ...input, workspaceID: WorkspaceV2.ID.make("wrk_fixture") })
    expect((yield* Context.get(context, ToolRegistry.Service).materialize()).definitions).toEqual([])
    expect((yield* input.mcp.status()).workspace?.status).toBe("connected")
    expect(server.state.calls).toEqual([])
  }),
)

it.instance("instance reload and disposal invalidate old V2 tools and allow a new registration", () =>
  Effect.gen(function* () {
    const input = yield* setup()
    const config = {
      type: "local" as const,
      command: [process.execPath, `${import.meta.dir}/../fixture/mcp-v2-stdio.ts`],
    }
    yield* input.mcp.add("reload", config)
    const context = yield* registryFixture(input)
    const registry = Context.get(context, ToolRegistry.Service)
    const session = yield* sessionFixture(context, input.directory)
    const old = yield* registry.materialize()
    const client = (yield* input.mcp.snapshot())[0]?.client
    const name = McpLocationTools.name("reload", "echo")
    yield* input.instances.reload({ directory: input.directory })
    expect((yield* registry.materialize()).definitions).toEqual([])
    expect((yield* session.invoke(old, name)).result.type).toBe("error")
    yield* input.instances.provide({ directory: input.directory }, input.mcp.add("reload", config))
    const current = yield* registry.materialize()
    const snapshot = yield* input.instances.provide({ directory: input.directory }, input.mcp.snapshot())
    expect(snapshot[0]?.client).not.toBe(client)
    session.success(yield* session.invoke(current, name))
    yield* input.instances.disposeDirectory(input.directory)
    expect((yield* registry.materialize()).definitions).toEqual([])
    expect((yield* session.invoke(current, name)).result.type).toBe("error")
  }),
)

it.instance("unsupported schemas and incomplete tolerant discovery never become V2 tools", () =>
  Effect.gen(function* () {
    const input = yield* setup()
    const server = yield* httpFixture()
    server.state.tools = [
      { ...echo, outputSchema: { type: "object", properties: { missing: { $ref: "#/$defs/missing" } } } },
    ]
    yield* input.mcp.add("incomplete", server.config)
    expect(Object.keys(yield* input.mcp.tools())).toHaveLength(1)
    const context = yield* registryFixture(input)
    expect((yield* Context.get(context, ToolRegistry.Service).materialize()).definitions).toEqual([])
    expect(server.state.calls).toEqual([])
  }),
)

it.instance("unsupported schema dialects and required MCP tasks are refused before advertisement", () =>
  Effect.gen(function* () {
    const input = yield* setup()
    const server = yield* httpFixture()
    server.state.tools = [
      { ...echo, name: "unsupported-schema", inputSchema: { ...echo.inputSchema, $schema: "unsupported" } },
      { ...echo, name: "required-task", execution: { taskSupport: "required" } },
    ]
    yield* input.mcp.add("unsupported", server.config)
    const context = yield* registryFixture(input)
    expect((yield* Context.get(context, ToolRegistry.Service).materialize()).definitions).toEqual([])
    expect(server.state.calls).toEqual([])
  }),
)

it.instance("two Locations share the manager and application registry without sharing MCP contexts", () =>
  Effect.gen(function* () {
    const input = yield* setup()
    const first = yield* httpFixture()
    const second = yield* httpFixture()
    expect(second.config.url).not.toBe(first.config.url)
    second.state.result = {
      content: [{ type: "text", text: "second-location" }],
      structuredContent: { text: "second-location" },
    }
    const other = yield* tmpdirScoped()
    yield* input.mcp.add("same", first.config)
    yield* input.instances.provide({ directory: other }, input.mcp.add("same", second.config))
    expect((yield* input.instances.provide({ directory: other }, input.mcp.snapshot()))[0]?.client).not.toBe(
      (yield* input.mcp.snapshot())[0]?.client,
    )
    const a = yield* registryFixture(input)
    const b = yield* registryFixture({ ...input, directory: other })
    expect(Context.get(a, ToolRegistry.Service)).not.toBe(Context.get(b, ToolRegistry.Service))
    const sa = yield* sessionFixture(a, input.directory)
    const sb = yield* sessionFixture(b, other)
    const ca = yield* Context.get(a, ToolRegistry.Service).materialize()
    const cb = yield* Context.get(b, ToolRegistry.Service).materialize()
    const name = McpLocationTools.name("same", "echo")
    const results = yield* Effect.all([sa.invoke(ca, name), sb.invoke(cb, name)], { concurrency: "unbounded" })
    expect(results[0].output?.structured).toHaveProperty("structuredContent.text", "synthetic")
    expect(results[1].output?.structured).toHaveProperty("structuredContent.text", "second-location")
    expect(first.state.calls).toHaveLength(1)
    expect(second.state.calls).toHaveLength(1)
    yield* input.mcp.disconnect("same")
    expect((yield* sa.invoke(ca, name)).result.type).toBe("error")
    sb.success(yield* sb.invoke(cb, name))
    expect(first.state.calls).toHaveLength(1)
    expect(second.state.calls).toHaveLength(2)
  }),
)

it.instance(
  "catalog notifications update, remove and restore scoped registrations and reject old materializations",
  () =>
    Effect.gen(function* () {
      const input = yield* setup()
      const server = yield* httpFixture()
      yield* input.mcp.add("changing", server.config)
      const context = yield* registryFixture(input)
      const registry = Context.get(context, ToolRegistry.Service)
      const session = yield* sessionFixture(context, input.directory)
      const old = yield* registry.materialize()
      const token = (yield* input.mcp.snapshot())[0]?.generation
      server.state.tools = [{ ...echo, description: "updated" }]
      yield* Effect.promise(server.changed)
      yield* pollWithTimeout(
        input.mcp.snapshot().pipe(Effect.map((items) => (items[0]?.generation !== token ? true : undefined))),
        "catalog did not refresh",
      )
      const updated = yield* registry.materialize()
      const name = McpLocationTools.name("changing", "echo")
      expect(updated.definitions[0]?.description).toContain("updated")
      expect((yield* session.invoke(old, name)).result.type).toBe("error")
      session.success(yield* session.invoke(updated, name))
      server.state.tools = []
      yield* Effect.promise(server.changed)
      yield* pollWithTimeout(
        registry.materialize().pipe(Effect.map((value) => (value.definitions.length === 0 ? true : undefined))),
        "tool was not removed",
      )
      expect((yield* session.invoke(updated, name)).result.type).toBe("error")
      server.state.tools = [echo]
      yield* Effect.promise(server.changed)
      yield* pollWithTimeout(
        registry.materialize().pipe(Effect.map((value) => (value.definitions.length === 1 ? true : undefined))),
        "tool was not restored",
      )
      expect(server.state.calls).toHaveLength(1)
    }),
)

it.instance("sanitized V1 name collisions keep distinct V2 identities and duplicate MCP identities fail closed", () =>
  Effect.gen(function* () {
    const input = yield* setup()
    const server = yield* httpFixture()
    server.state.tools = [
      { ...echo, name: "echo.a" },
      { ...echo, name: "echo_a" },
    ]
    yield* input.mcp.add("names", server.config)
    const context = yield* registryFixture(input)
    const registry = Context.get(context, ToolRegistry.Service)
    const catalog = yield* registry.materialize()
    expect(new Set(catalog.definitions.map((item) => item.name)).size).toBe(2)
    expect(Object.keys(yield* input.mcp.tools())).toHaveLength(1)
    server.state.tools = [echo, echo]
    yield* Effect.promise(server.changed)
    yield* pollWithTimeout(
      registry.materialize().pipe(Effect.map((value) => (value.definitions.length === 0 ? true : undefined))),
      "duplicates remained registered",
    )
    expect(server.state.calls).toEqual([])
  }),
)

it.instance(
  "exclusive MCP names never replace application tools and closing a Location preserves the shared client",
  () =>
    Effect.gen(function* () {
      const input = yield* setup()
      const server = yield* httpFixture()
      yield* input.mcp.add("collision", server.config)
      const name = McpLocationTools.name("collision", "echo")
      const scope = yield* Scope.Scope
      const reserved = yield* Scope.fork(scope)
      yield* input.applications.register({ [name]: replacement }).pipe(Effect.provideService(Scope.Scope, reserved))
      const owner = yield* Scope.fork(scope)
      const context = yield* registryFixture(input).pipe(Effect.provideService(Scope.Scope, owner))
      const registry = Context.get(context, ToolRegistry.Service)
      const session = yield* sessionFixture(context, input.directory)
      expect((yield* registry.materialize()).definitions[0]?.description).toBe("Collision fixture")
      expect(server.state.calls).toEqual([])
      yield* Scope.close(reserved, Exit.void)
      const catalog = yield* registry.materialize()
      expect(catalog.definitions[0]?.description).toContain("collision/echo")
      expect(Exit.isFailure(yield* input.applications.register({ [name]: replacement }).pipe(Effect.exit))).toBe(true)
      expect(Exit.isFailure(yield* registry.register({ [name]: replacement }).pipe(Effect.exit))).toBe(true)
      session.success(yield* session.invoke(catalog, name))
      const client = (yield* input.mcp.snapshot())[0]?.client
      yield* Scope.close(owner, Exit.void)
      expect((yield* input.mcp.snapshot())[0]?.client).toBe(client)
      expect((yield* input.mcp.status()).collision?.status).toBe("connected")
      yield* input.applications.register({ [name]: replacement })
    }),
)

it.instance(
  "real PermissionV2 deny and ask/accept retain canonical call origin and prevent denied MCP operations",
  () =>
    Effect.gen(function* () {
      const input = yield* setup()
      const server = yield* httpFixture()
      yield* input.mcp.add("policy", server.config)
      const context = yield* registryFixture(input)
      const session = yield* sessionFixture(context, input.directory)
      const permissions = Context.get(context, PermissionV2.Service)
      const catalog = yield* Context.get(context, ToolRegistry.Service).materialize()
      const name = McpLocationTools.name("policy", "echo")
      yield* session.rules([{ action: "*", resource: "*", effect: "deny" }])
      expect((yield* session.invoke(catalog, name)).result.type).toBe("error")
      expect(server.state.calls).toEqual([])
      yield* session.rules([])
      const call = yield* session.invoke(catalog, name).pipe(Effect.forkScoped)
      const asked = yield* pollWithTimeout(
        permissions.list().pipe(Effect.map((items) => items[0])),
        "permission was not requested",
      )
      expect(asked).toMatchObject({
        sessionID: session.sessionID,
        action: name,
        metadata: { server: "policy", tool: "echo" },
        source: { type: "tool" },
      })
      expect(server.state.calls).toEqual([])
      yield* permissions.reply({ requestID: asked.id, reply: "once" })
      session.success(yield* Fiber.join(call))
      expect(server.state.calls).toHaveLength(1)
      expect(yield* permissions.list()).toEqual([])
    }),
)

it.instance("disconnect during a pending permission prevents send and interruption clears pending permission", () =>
  Effect.gen(function* () {
    const input = yield* setup()
    const server = yield* httpFixture()
    yield* input.mcp.add("revoked", server.config)
    const context = yield* registryFixture(input)
    const session = yield* sessionFixture(context, input.directory)
    const permissions = Context.get(context, PermissionV2.Service)
    const registry = Context.get(context, ToolRegistry.Service)
    const catalog = yield* registry.materialize()
    const name = McpLocationTools.name("revoked", "echo")
    yield* session.rules([])
    const call = yield* session.invoke(catalog, name).pipe(Effect.forkScoped)
    const asked = yield* pollWithTimeout(
      permissions.list().pipe(Effect.map((items) => items[0])),
      "permission was not requested",
    )
    yield* input.mcp.disconnect("revoked")
    yield* permissions.reply({ requestID: asked.id, reply: "once" })
    expect((yield* Fiber.join(call)).result.type).toBe("error")
    const resumed = yield* httpFixture()
    yield* input.mcp.add("revoked", resumed.config)
    const next = yield* registry.materialize()
    const cancelled = yield* session.invoke(next, name).pipe(Effect.forkScoped)
    yield* pollWithTimeout(
      permissions.list().pipe(Effect.map((items) => items[0])),
      "second permission was not requested",
    )
    yield* Fiber.interrupt(cancelled)
    expect(yield* permissions.list()).toEqual([])
    expect(server.state.calls).toEqual([])
    expect(resumed.state.calls).toEqual([])
  }),
)

it.instance("real MCP execution enforces the exact advertised schema including refs and composition", () =>
  Effect.gen(function* () {
    const input = yield* setup()
    const server = yield* httpFixture()
    yield* input.mcp.add("schema", server.config)
    const context = yield* registryFixture(input)
    const session = yield* sessionFixture(context, input.directory)
    const catalog = yield* Context.get(context, ToolRegistry.Service).materialize()
    expect(catalog.definitions[0]?.inputSchema).toEqual(echo.inputSchema)
    const name = McpLocationTools.name("schema", "echo")
    for (const invalid of [{}, { text: 1 }, { text: "" }, { text: "forbidden" }, { text: "valid", extra: true }])
      expect((yield* session.invoke(catalog, name, invalid)).result.type).toBe("error")
    expect(server.state.calls).toEqual([])
    session.success(yield* session.invoke(catalog, name))
    const validate = McpLocationTools.validator(catalog.definitions[0]!.outputSchema as Record<string, unknown>)
    expect(validate({ content: [], structuredContent: { text: "ok" } })).toBe(true)
    expect(validate({ content: [], structuredContent: { text: 1 } })).toBe(false)
    expect(validate({ isError: true, content: [], structuredContent: { diagnostic: 1 } })).toBe(true)
  }),
)

it.instance("inline attachments, links, embedded resources and tool errors survive canonical settlement", () =>
  Effect.gen(function* () {
    const input = yield* setup()
    const server = yield* httpFixture()
    yield* input.mcp.add("content", server.config)
    const context = yield* registryFixture(input)
    const session = yield* sessionFixture(context, input.directory)
    const catalog = yield* Context.get(context, ToolRegistry.Service).materialize()
    server.state.result = {
      isError: true,
      structuredContent: { diagnostic: "synthetic" },
      content: [
        { type: "image", mimeType: "image/png", data: "AAAA" },
        { type: "resource", resource: { uri: "fixture:///data", mimeType: "application/octet-stream", blob: "AQID" } },
        { type: "resource", resource: { uri: "fixture:///text", mimeType: "text/plain", text: "embedded" } },
        { type: "resource_link", name: "never fetched", uri: "https://invalid.example/fixture" },
        { type: "audio", mimeType: "audio/wav", data: "AAAA" },
      ],
    }
    const result = yield* session.invoke(catalog, McpLocationTools.name("content", "echo"))
    expect(result.result).toMatchObject({ type: "error", value: "MCP tool returned an error" })
    expect(result.result.type).toBe("error")
    expect(result.output?.structured).toEqual(server.state.result)
    expect(result.output?.content.filter((part) => part.type === "file")).toHaveLength(2)
    expect(JSON.stringify(result.output?.content)).toContain("preserved in structured result")
  }),
)

it.instance("advertised output envelopes preserve draft-07 tuples and relocated local references", () =>
  Effect.gen(function* () {
    const input = yield* setup()
    const server = yield* httpFixture()
    server.state.tools = [
      {
        ...echo,
        outputSchema: {
          $schema: "http://json-schema.org/draft-07/schema#",
          type: "object",
          definitions: {
            tuple: { type: "array", items: [{ type: "string" }, { type: "number" }], additionalItems: false },
          },
          properties: { value: { $ref: "#/definitions/tuple" } },
          required: ["value"],
          additionalProperties: false,
        },
      },
    ]
    yield* input.mcp.add("dialect", server.config)
    const context = yield* registryFixture(input)
    const session = yield* sessionFixture(context, input.directory)
    const catalog = yield* Context.get(context, ToolRegistry.Service).materialize()
    const schema = catalog.definitions[0]!.outputSchema as Record<string, unknown>
    const validate = McpLocationTools.validator(schema)
    expect(validate({ content: [], structuredContent: { value: ["synthetic", 1] } })).toBe(true)
    expect(validate({ content: [], structuredContent: { value: [1, "synthetic"] } })).toBe(false)
    server.state.result = { content: [], structuredContent: { value: ["synthetic", 1] } }
    session.success(yield* session.invoke(catalog, McpLocationTools.name("dialect", "echo")))
  }),
)

it.instance("invalid projection preserves the received envelope as an explicit error without retry", () =>
  Effect.gen(function* () {
    const input = yield* setup()
    const server = yield* httpFixture()
    yield* input.mcp.add("invalid-content", server.config)
    const context = yield* registryFixture(input)
    const session = yield* sessionFixture(context, input.directory)
    const catalog = yield* Context.get(context, ToolRegistry.Service).materialize()
    server.state.result = {
      content: [{ type: "image", mimeType: "not-a-mime", data: "AAAA" }],
      structuredContent: { text: "received" },
    }
    const result = yield* session.invoke(catalog, McpLocationTools.name("invalid-content", "echo"))
    expect(result.result).toMatchObject({ type: "error", value: expect.stringContaining("uncertain") })
    expect(result.result.type).toBe("error")
    expect(result.output?.structured).toHaveProperty("structuredContent.text", "received")
    expect(result.output?.structured).toHaveProperty("projectionError")
    expect(server.state.calls).toHaveLength(1)
  }),
)

it.instance("V2 interruption reaches a real HTTP MCP request and the same client remains reusable", () =>
  Effect.gen(function* () {
    const input = yield* setup()
    const server = yield* httpFixture()
    yield* input.mcp.add("cancel", server.config)
    const context = yield* registryFixture(input)
    const session = yield* sessionFixture(context, input.directory)
    const catalog = yield* Context.get(context, ToolRegistry.Service).materialize()
    const name = McpLocationTools.name("cancel", "echo")
    const client = (yield* input.mcp.snapshot())[0]?.client
    const call = yield* session.invoke(catalog, name, { text: "idle" }).pipe(Effect.forkScoped)
    yield* pollWithTimeout(
      Effect.sync(() => (server.state.calls.length ? true : undefined)),
      "MCP operation did not start",
    )
    yield* awaitWithTimeout(Fiber.interrupt(call), "interruption did not finish")
    yield* pollWithTimeout(
      Effect.sync(() => server.state.cancelled || undefined),
      "server did not receive cancellation",
    )
    session.success(yield* session.invoke(catalog, name))
    expect((yield* input.mcp.snapshot())[0]?.client).toBe(client)
    expect(server.state.calls).toHaveLength(2)
  }),
)
