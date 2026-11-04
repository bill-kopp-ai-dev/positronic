import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import {
  CallToolResultSchema,
  type CallToolResult,
  ListToolsResultSchema,
  ToolSchema,
  type Tool as MCPToolDef,
} from "@modelcontextprotocol/sdk/types.js"
import { dynamicTool, jsonSchema, type JSONSchema7, type Tool } from "ai"
import { Effect } from "effect"
import { RequestPolicy } from "@positronic/mcp-docker/request-policy"
import { McpRequest } from "./request"

export class ResponseError extends Error {
  constructor(
    readonly result: CallToolResult,
    cause: unknown,
  ) {
    super("MCP response validation or projection failed", { cause })
  }
}

const incomplete = new WeakSet<object>()
export const complete = (tool: MCPToolDef) => !incomplete.has(tool)

const DEFAULT_TIMEOUT = 30_000
const MAX_LIST_PAGES = 1_000

const TolerantListToolsResultSchema = ListToolsResultSchema.extend({
  tools: ToolSchema.omit({ outputSchema: true }).array(),
})

export async function paginate<T, R extends { nextCursor?: string }>(
  list: (cursor?: string) => Promise<R>,
  items: (result: R) => T[],
) {
  const result: T[] = []
  const cursors = new Set<string>()
  let cursor: string | undefined

  for (let page = 0; page < MAX_LIST_PAGES; page++) {
    const page = await list(cursor)
    result.push(...items(page))
    if (page.nextCursor === undefined) return result
    if (cursors.has(page.nextCursor)) throw new Error(`MCP list returned duplicate cursor: ${page.nextCursor}`)
    cursors.add(page.nextCursor)
    cursor = page.nextCursor
  }

  throw new Error(`MCP list exceeded ${MAX_LIST_PAGES} pages`)
}

export function defs(client: Client, timeout?: number | RequestPolicy.Deadline) {
  return listTools(client, timeout ?? DEFAULT_TIMEOUT).pipe(Effect.catch(() => Effect.void))
}

export function convertTool(mcpTool: MCPToolDef, client: Client, timeout?: number, authorize?: () => Promise<void>, recordResult?: (result: "succeeded" | "failed" | "uncertain") => Promise<void>, deadline?: RequestPolicy.Deadline,
): Tool {
  const inputSchema: JSONSchema7 = {
    ...(mcpTool.inputSchema as JSONSchema7),
    type: "object",
    properties: (mcpTool.inputSchema.properties ?? {}) as JSONSchema7["properties"],
    additionalProperties: false,
  }

  return dynamicTool({
    description: mcpTool.description ?? "",
    inputSchema: jsonSchema(inputSchema),
    execute: async (args: unknown, options) => {
      await authorize?.()
      const result = await callTool(mcpTool, client, args, options.abortSignal, deadline ?? RequestPolicy.deadline("tool", undefined, timeout), recordResult,
      )
      if (result.isError)
        throw new Error(
          result.content
            .flatMap((item) => (item.type === "text" ? [item.text] : []))
            .filter((text) => text.trim())
            .join("\n\n") || "MCP tool returned an error",
        )
      if (result.content.length > 0 || result.structuredContent === undefined || result.structuredContent === null)
        return result
      return {
        ...result,
        content: [{ type: "text" as const, text: JSON.stringify(result.structuredContent) }],
      }
    },
  })
}

export async function callTool(
  tool: MCPToolDef,
  client: Client,
  args: unknown,
  signal: AbortSignal | undefined,
  deadline: RequestPolicy.Deadline,
  recordResult?: (result: "succeeded" | "failed" | "uncertain") => Promise<void>,
  validate?: (value: CallToolResult) => void,
) {
  if (validate && tool.execution?.taskSupport === "required")
    throw new Error("MCP task-based execution is unsupported by Session V2")
  const params = { name: tool.name, arguments: (args || {}) as Record<string, unknown> }
  // V2 validates successful payloads itself. SDK callTool also applies the success
  // schema to error structuredContent and discards the received error envelope.
  return McpRequest.request(
    deadline,
    (options) => validate
      ? client.request({ method: "tools/call", params }, CallToolResultSchema, options)
      : client.callTool(params, CallToolResultSchema, options),
    signal,
  )
    .then((value) => {
      const result = CallToolResultSchema.parse(value)
      return Promise.resolve()
        .then(() => {
          validate?.(result)
          return result
        })
        .catch((cause) => {
          throw new ResponseError(result, cause)
        })
    }).then(
    async (value) => { await recordResult?.(value.isError ? "failed" : "succeeded")
        return value },
    async (cause) => {
      // A lost response cannot prove that a mutating server operation did not complete.
      const uncertain = tool.annotations?.readOnlyHint !== true
      await recordResult?.(uncertain ? "uncertain" : "failed")
      if (uncertain) throw new Error("MCP tool result is uncertain; reconcile server state or use server idempotency before retrying", { cause },
          )
      throw cause
    },
  )
}

export function fetch<T extends { name: string }>(
  clientName: string,
  client: Client,
  list: (client: Client, signal: AbortSignal) => Promise<T[]>,
  label: string,
  key?: (item: T) => string,
) {
  return Effect.tryPromise({
    try: (signal) => list(client, signal),
    catch: (error) => error,
  }).pipe(
    Effect.tapError((error) =>
      Effect.logWarning(`failed to get ${label}`, {
        clientName,
        error: error instanceof Error ? error.message : String(error),
      }),
    ),
    Effect.map((items) => {
      const sanitizedClient = sanitize(clientName)
      // Escape both the separator and escape marker so `server:uri` keys remain unambiguous.
      const resourceClient = clientName.replaceAll("%", "%25").replaceAll(":", "%3A")
      return Object.fromEntries(
        items.map((item) => [
          key ? resourceClient + ":" + key(item) : sanitizedClient + ":" + sanitize(item.name),
          { ...item, client: clientName },
        ]),
      )
    }),
    Effect.orElseSucceed(() => undefined),
  )
}

export const sanitize = (value: string) => value.replace(/[^a-zA-Z0-9_-]/g, "_")

export const toolName = (clientName: string, name: string) => sanitize(clientName) + "_" + sanitize(name)

export function prompts(client: Client, timeout?: number | RequestPolicy.Deadline, signal?: AbortSignal) {
  if (!client.getServerCapabilities()?.prompts) return Promise.resolve([])
  return McpRequest.request(listDeadline(timeout), (options) => paginate(
    (cursor) => client.listPrompts(cursor === undefined ? undefined : { cursor }, options),
    (result) => result.prompts,
  ), signal,
  )
}

export function resources(client: Client, timeout?: number | RequestPolicy.Deadline, signal?: AbortSignal) {
  if (!client.getServerCapabilities()?.resources) return Promise.resolve([])
  return McpRequest.request(listDeadline(timeout), (options) => paginate(
    (cursor) => client.listResources(cursor === undefined ? undefined : { cursor }, options),
    (result) => result.resources,
  ), signal,
  )
}

export function resourceTemplates(client: Client, timeout?: number | RequestPolicy.Deadline, signal?: AbortSignal) {
  if (!client.getServerCapabilities()?.resources) return Promise.resolve([])
  return McpRequest.request(listDeadline(timeout), (options) => paginate(
    (cursor) => client.listResourceTemplates(cursor === undefined ? undefined : { cursor }, options),
    (result) => result.resourceTemplates,
  ), signal,
  )
}

function listDeadline(timeout?: number | RequestPolicy.Deadline) {
  return typeof timeout === "object" ? timeout : RequestPolicy.deadline("discovery", undefined, timeout)
}

function listTools(client: Client, timeout: number | RequestPolicy.Deadline) {
  return Effect.tryPromise({
    try: (signal) => McpRequest.request(listDeadline(timeout), (options) => paginate(
      async (cursor) => {
        const params = cursor === undefined ? undefined : { cursor }
        try {
          return await client.listTools(params, options)
        } catch (error) {
          if (!(error instanceof Error) || !isOutputSchemaValidationError(error)) throw error
                const result = await client.request({ method: "tools/list", params }, TolerantListToolsResultSchema, options,
                )
                result.tools.forEach((tool) => incomplete.add(tool))
                return result
              }
      },
      (result) => result.tools,
    ), signal,
      ),
    catch: (error) => (error instanceof Error ? error : new Error(String(error))),
  })
}

function isOutputSchemaValidationError(error: Error) {
  return /can't resolve reference|resolves to more than one schema|outputSchema|schema.*reference|reference.*schema/i.test(
    error.message,
  )
}

export * as McpCatalog from "./catalog"
