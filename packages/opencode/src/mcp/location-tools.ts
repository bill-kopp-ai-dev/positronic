export * as McpLocationTools from "./location-tools"

import { createHash } from "node:crypto"
import { Effect, Exit, Layer, Scope, Schema, Semaphore } from "effect"
import { JsonSchema } from "effect"
import Ajv from "ajv"
import Ajv2020 from "ajv/dist/2020"
import addFormats from "ajv-formats"
import { CallToolResultSchema, type CallToolResult } from "@modelcontextprotocol/sdk/types.js"
import { Location } from "@opencode-ai/core/location"
import { PermissionV2 } from "@opencode-ai/core/permission"
import { EventV2 } from "@opencode-ai/core/event"
import { Tool } from "@opencode-ai/core/tool/tool"
import { ToolRegistrationExtension } from "@opencode-ai/core/tool/registration-extension"
import { makeLocationNode } from "@opencode-ai/core/effect/app-node"
import { McpCatalog } from "./catalog"
import { MCP } from "./index"
import { InstanceStore } from "@/project/instance-store"
import { InstanceRef } from "@/effect/instance-ref"

const failure = (cause: unknown) =>
  new Tool.Failure({ message: cause instanceof Error ? cause.message : String(cause) })

export function node(mcp: MCP.Interface, instances: InstanceStore.Interface) {
  return makeLocationNode({
    service: ToolRegistrationExtension.Service,
    deps: [Location.node, PermissionV2.node, EventV2.node],
    layer: Layer.effect(
      ToolRegistrationExtension.Service,
      Effect.gen(function* () {
        const location = yield* Location.Service
        const permissions = yield* PermissionV2.Service
        const events = yield* EventV2.Service
        return ToolRegistrationExtension.Service.of({
          install: (registrar) =>
            Effect.gen(function* () {
              if (location.workspaceID !== undefined) {
                yield* Effect.logWarning("MCP V2 does not support explicit workspace placement", {
                  directory: location.directory,
                })
                return Effect.void
              }
              const owner = yield* Scope.Scope
              const mutex = yield* Semaphore.make(1)
              const active = new Map<string, { generation: object; scope: Scope.Closeable }>()
              let refreshRequested = false
              let refreshing = false
              const provide = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
                instances
                  .load({ directory: location.directory })
                  .pipe(Effect.flatMap((ctx) => effect.pipe(Effect.provideService(InstanceRef, ctx))))
              const refresh = mutex.withPermits(1)(
                Effect.gen(function* () {
                  const snapshot = yield* provide(mcp.snapshot())
                  const grouped = Map.groupBy(snapshot, (item) => name(item.server, item.def.name))
                  for (const [name, items] of grouped)
                    if (items.length !== 1) yield* Effect.logWarning("MCP V2 duplicate identity", { name })
                  const desired = new Map(
                    Array.from(grouped).flatMap(([name, items]) =>
                      items.length === 1 ? [[name, items[0]!] as const] : [],
                    ),
                  )
                  for (const [name, item] of active) {
                    if (desired.get(name)?.generation === item.generation) continue
                    yield* Scope.close(item.scope, Exit.void)
                    active.delete(name)
                  }
                  for (const [name, item] of desired) {
                    if (active.has(name)) continue
                    const compiled = yield* Effect.try({
                      try: () => {
                        if (!item.complete) throw new Error("MCP definition lost its output schema during discovery")
                        if (item.def.execution?.taskSupport === "required")
                          throw new Error("MCP task-based execution is unsupported by Session V2")
                        const input = validator(item.def.inputSchema)
                        const output = item.def.outputSchema ? validator(item.def.outputSchema) : undefined
                        const validate = (value: CallToolResult) => {
                          if (!value.isError && output && !output(value.structuredContent))
                            throw new Error("Invalid MCP structured result")
                          project(value)
                        }
                        return Tool.make({
                          description: `${item.server}/${item.def.name}: ${item.def.description ?? ""}`,
                          input: Schema.Unknown.check(
                            Schema.makeFilter((value) => input(value) || "Invalid MCP arguments"),
                          ),
                          inputSchema: item.def.inputSchema as JsonSchema.JsonSchema,
                          output: Schema.declare<CallToolResult>(
                            (value): value is CallToolResult => CallToolResultSchema.safeParse(value).success,
                          ),
                          outputSchema: envelopeSchema(item.def.outputSchema),
                          error: (value) =>
                            typeof value.projectionError === "string"
                              ? value.projectionError
                              : value.isError
                                ? "MCP tool returned an error"
                                : undefined,
                          toModelOutput: ({ output }) =>
                            typeof output.projectionError === "string"
                              ? [{ type: "text", text: output.projectionError }]
                              : project(output),
                          execute: (args, ctx) =>
                            Effect.gen(function* () {
                              const current = (yield* provide(mcp.snapshot())).find(
                                (tool) => tool.server === item.server && tool.def.name === item.def.name,
                              )
                              if (current?.generation !== item.generation)
                                return yield* Effect.fail(new Error("Stale MCP tool call"))
                              yield* permissions.assert({
                                action: name,
                                metadata: { server: item.server, tool: item.def.name },
                                resources: ["*"],
                                save: ["*"],
                                sessionID: ctx.sessionID,
                                agent: ctx.agent,
                                source: { type: "tool", messageID: ctx.assistantMessageID, callID: ctx.toolCallID },
                              })
                              return yield* provide(mcp.callProtected(item, args, validate)).pipe(
                                Effect.catch((cause) => {
                                  const response =
                                    cause instanceof McpCatalog.ResponseError
                                      ? cause
                                      : cause.cause instanceof McpCatalog.ResponseError
                                        ? cause.cause
                                        : undefined
                                  return response
                                    ? Effect.succeed({ ...response.result, projectionError: cause.message })
                                    : Effect.fail(cause)
                                }),
                              )
                            }).pipe(Effect.mapError(failure)),
                        })
                      },
                      catch: (cause) => cause,
                    }).pipe(
                      Effect.catch((cause) =>
                        Effect.logWarning("MCP V2 schema rejected", {
                          server: item.server,
                          tool: item.def.name,
                          cause,
                        }).pipe(Effect.as(undefined)),
                      ),
                    )
                    if (!compiled) continue
                    const scope = yield* Scope.fork(owner)
                    const registered = yield* registrar
                      .register({ [name]: compiled }, { exclusive: true })
                      .pipe(
                        Effect.provideService(Scope.Scope, scope),
                        Effect.match({ onFailure: () => false, onSuccess: () => true }),
                      )
                    if (!registered) {
                      yield* Scope.close(scope, Exit.void)
                      yield* Effect.logWarning("MCP V2 tool name collision", { name })
                      continue
                    }
                    active.set(name, { generation: item.generation, scope })
                  }
                }),
              )
              function drainRefresh() {
                return Effect.gen(function* () {
                  while (refreshRequested) {
                    refreshRequested = false
                    yield* refresh.pipe(
                      Effect.catch((cause) =>
                        Effect.logWarning("MCP V2 tools refresh failed", { directory: location.directory, cause }),
                      ),
                    )
                  }
                  refreshing = false
                })
              }
              const unsubscribe = yield* events.listen((event) => {
                if (event.type !== MCP.ToolsChanged.type || event.location?.directory !== location.directory)
                  return Effect.void
                refreshRequested = true
                if (refreshing) return Effect.void
                refreshing = true
                return drainRefresh().pipe(Effect.forkIn(owner), Effect.asVoid)
              })
              yield* Effect.addFinalizer(() => unsubscribe)
              return refresh
            }),
        })
      }),
    ),
  })
}

export function name(server: string, tool: string) {
  return `mcp_${createHash("sha256")
    .update(JSON.stringify([server, tool]))
    .digest("hex")
    .slice(0, 60)}`
}

export function validator(schema: Record<string, unknown>) {
  const dialect = schema.$schema
  if (
    dialect !== undefined &&
    dialect !== "http://json-schema.org/draft-07/schema#" &&
    dialect !== "https://json-schema.org/draft/2020-12/schema"
  )
    throw new Error("Unsupported MCP JSON Schema dialect")
  const ajv =
    dialect === "http://json-schema.org/draft-07/schema#"
      ? new Ajv({ strict: true, strictTypes: false, strictTuples: false })
      : new Ajv2020({ strict: true, strictTypes: false, strictTuples: false })
  addFormats(ajv)
  // FastMCP advertises its result envelope with this boolean annotation. The
  // properties/required schema already validates that envelope's actual shape.
  ajv.addKeyword({ keyword: "x-fastmcp-wrap-result", schemaType: "boolean", valid: true })
  visitSchema(schema, (value, root) => {
    if (
      !root &&
      value.$schema !== undefined &&
      value.$schema !== (dialect ?? "https://json-schema.org/draft/2020-12/schema")
    )
      throw new Error("Mixed MCP JSON Schema dialects are unsupported")
    if (value.$async || (!root && value.$id))
      throw new Error("Unsupported asynchronous schema or nested schema identity")
    for (const key of ["$ref", "$dynamicRef"])
      if (typeof value[key] === "string" && !value[key].startsWith("#"))
        throw new Error("External MCP schema references are unsupported")
    if (value.$vocabulary && typeof value.$vocabulary === "object")
      for (const [vocabulary, required] of Object.entries(value.$vocabulary))
        if (
          required &&
          ![
            "core",
            "applicator",
            "unevaluated",
            "validation",
            "meta-data",
            "format-annotation",
            "format-assertion",
            "content",
          ].some((name) => vocabulary === `https://json-schema.org/draft/2020-12/vocab/${name}`)
        )
          throw new Error("Unsupported required schema vocabulary")
    return value
  })
  return ajv.compile(schema)
}

function envelopeSchema(output?: Record<string, unknown>): JsonSchema.JsonSchema {
  const payload = output ? rewriteReferences(output) : { type: "object" }
  return {
    ...(typeof output?.$schema === "string" ? { $schema: output.$schema } : {}),
    type: "object",
    $defs: { payload },
    properties: { isError: { type: "boolean" }, content: { type: "array" } },
    required: ["content"],
    anyOf: [
      { properties: { isError: { const: true } }, required: ["isError"] },
      {
        properties: { isError: { const: false }, structuredContent: { $ref: "#/$defs/payload" } },
        ...(output ? { required: ["structuredContent"] } : {}),
      },
    ],
  }
}

function rewriteReferences(schema: Record<string, unknown>): JsonSchema.JsonSchema {
  // The output payload now lives below an envelope, so local reference roots move with it.
  return visitSchema(schema, (value) =>
    Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== "$id" && key !== "$schema")
        .map(([key, child]) => [
          key,
          (key === "$ref" || key === "$dynamicRef") &&
          typeof child === "string" &&
          (child === "#" || child.startsWith("#/"))
            ? `#/$defs/payload${child.slice(1)}`
            : child,
        ]),
    ),
  ) as JsonSchema.JsonSchema
}

function visitSchema(
  schema: Record<string, unknown>,
  transform: (value: Record<string, unknown>, root: boolean) => Record<string, unknown>,
  root = true,
): Record<string, unknown> {
  const single = [
    "additionalProperties",
    "unevaluatedProperties",
    "propertyNames",
    "items",
    "contains",
    "not",
    "if",
    "then",
    "else",
    "additionalItems",
    "unevaluatedItems",
  ]
  const maps = ["properties", "patternProperties", "$defs", "definitions", "dependentSchemas", "dependencies"]
  return transform(
    Object.fromEntries(
      Object.entries(schema).map(([key, value]) => {
        const visit = (child: unknown): unknown =>
          typeof child === "object" && child !== null && !Array.isArray(child)
            ? visitSchema(child as Record<string, unknown>, transform, false)
            : child
        if (single.includes(key)) return [key, Array.isArray(value) ? value.map(visit) : visit(value)]
        if (["allOf", "anyOf", "oneOf", "prefixItems"].includes(key) && Array.isArray(value))
          return [key, value.map(visit)]
        if (maps.includes(key) && typeof value === "object" && value !== null)
          return [key, Object.fromEntries(Object.entries(value).map(([name, child]) => [name, visit(child)]))]
        return [key, value]
      }),
    ),
    root,
  )
}

export function project(value: CallToolResult): Tool.Content[] {
  const content = value.content.flatMap((part): Tool.Content[] => {
    if (part.type === "text") return [{ type: "text", text: part.text }]
    if (part.type === "resource_link") return [{ type: "text", text: JSON.stringify(part) }]
    if (part.type === "resource" && "text" in part.resource)
      return [
        {
          type: "text",
          text: `${part.resource.uri} (${part.resource.mimeType ?? "text/plain"})\n${part.resource.text}`,
        },
      ]
    const data =
      part.type === "image" || part.type === "audio"
        ? part.data
        : part.type === "resource" && "blob" in part.resource
          ? part.resource.blob
          : undefined
    const mime =
      part.type === "image" || part.type === "audio"
        ? part.mimeType
        : part.type === "resource"
          ? part.resource.mimeType
          : undefined
    if (!data || !mime || !/^[\w.+-]+\/[\w.+-]+$/.test(mime) || Buffer.from(data, "base64").toString("base64") !== data)
      throw new Error("Unsupported MCP content or invalid inline attachment")
    if (part.type === "audio") return [{ type: "text", text: `MCP audio (${mime}) preserved in structured result` }]
    return [{ type: "file", data, mime }]
  })
  return content.length || value.structuredContent === undefined
    ? content
    : [{ type: "text", text: JSON.stringify(value.structuredContent) }]
}
