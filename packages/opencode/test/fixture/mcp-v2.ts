import { expect } from "bun:test"
import { Server } from "@modelcontextprotocol/sdk/server/index.js"
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js"
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type CallToolResult,
  type Tool,
} from "@modelcontextprotocol/sdk/types.js"
import { AgentV2 } from "@opencode-ai/core/agent"
import { Database } from "@opencode-ai/core/database/database"
import { AppNodeBuilder } from "@opencode-ai/core/effect/app-node-builder"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { EventV2 } from "@opencode-ai/core/event"
import { Location } from "@opencode-ai/core/location"
import { PermissionV2 } from "@opencode-ai/core/permission"
import { Project } from "@opencode-ai/core/project"
import { ProjectTable } from "@opencode-ai/core/project/sql"
import { AbsolutePath } from "@opencode-ai/core/schema"
import { SessionV2 } from "@opencode-ai/core/session"
import { SessionMessage } from "@opencode-ai/core/session/message"
import { SessionTable } from "@opencode-ai/core/session/sql"
import { ApplicationTools } from "@opencode-ai/core/tool/application-tools"
import { ToolRegistry } from "@opencode-ai/core/tool/registry"
import { ToolRegistrationExtension } from "@opencode-ai/core/tool/registration-extension"
import { ToolOutputStore } from "@opencode-ai/core/tool-output-store"
import { Context, Effect, Layer } from "effect"
import { MCP } from "../../src/mcp"
import { McpLocationTools } from "../../src/mcp/location-tools"
import { InstanceStore } from "../../src/project/instance-store"

export const echo: Tool = {
  name: "echo",
  inputSchema: {
    type: "object",
    $defs: { text: { type: "string", minLength: 1 } },
    properties: { text: { $ref: "#/$defs/text" } },
    required: ["text"],
    additionalProperties: false,
    allOf: [{ properties: { text: { not: { const: "forbidden" } } } }],
  },
  outputSchema: {
    type: "object",
    $defs: { text: { type: "string" } },
    properties: { text: { $ref: "#/$defs/text" } },
    required: ["text"],
    additionalProperties: false,
  },
}

export const httpFixture = () =>
  Effect.acquireRelease(
    Effect.promise(async () => {
      const state = {
        tools: [structuredClone(echo)],
        calls: [] as Array<{ name: string; arguments?: Record<string, unknown> }>,
        result: undefined as CallToolResult | undefined,
        cancelled: 0,
        progress: 0,
      }
      const server = new Server({ name: "v2-http", version: "1" }, { capabilities: { tools: { listChanged: true } } })
      server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: state.tools }))
      server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
        state.calls.push(request.params)
        if (["idle", "progress"].includes(String(request.params.arguments?.text))) {
          const timer =
            request.params.arguments?.text === "progress"
              ? setInterval(() => {
                  state.progress++
                  void server
                    .notification({
                      method: "notifications/progress",
                      params: {
                        progressToken: request.params._meta!.progressToken!,
                        progress: state.progress,
                      },
                    })
                    .catch(() => {})
                }, 10)
              : undefined
          await new Promise<void>((resolve) => {
            const cancelled = () => {
              state.cancelled++
              clearInterval(timer)
              resolve()
            }
            if (extra.signal.aborted) return cancelled()
            extra.signal.addEventListener("abort", cancelled, { once: true })
          })
        }
        return (
          state.result ?? {
            content: [{ type: "text", text: String(request.params.arguments?.text) }],
            structuredContent: { text: String(request.params.arguments?.text) },
          }
        )
      })
      const transport = new WebStandardStreamableHTTPServerTransport({
        sessionIdGenerator: () => crypto.randomUUID(),
        enableJsonResponse: true,
      })
      await server.connect(transport)
      const http = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: (request) => transport.handleRequest(request) })
      return {
        state,
        config: { type: "remote" as const, url: http.url.toString(), oauth: false as const },
        changed: () => server.sendToolListChanged(),
        close: async () => {
          await server.close()
          await http.stop(true)
        },
      }
    }),
    (fixture) => Effect.promise(fixture.close),
  )

export function registryFixture(input: {
  mcp: MCP.Interface
  instances: InstanceStore.Interface
  events: EventV2.Interface
  applications: ApplicationTools.Interface
  directory: string
  workspaceID?: Location.Interface["workspaceID"]
}) {
  return Layer.build(
    Layer.fresh(
      AppNodeBuilder.build(LayerNode.group([ToolRegistry.node, PermissionV2.node, AgentV2.node, Database.node]), [
        [ToolRegistrationExtension.node, McpLocationTools.node(input.mcp, input.instances)],
        [ApplicationTools.node, Layer.succeed(ApplicationTools.Service, input.applications)],
        [EventV2.node, Layer.succeed(EventV2.Service, input.events)],
        [
          Location.node,
          Layer.succeed(
            Location.Service,
            Location.Service.of({
              directory: AbsolutePath.make(input.directory),
              project: { id: Project.ID.global, directory: AbsolutePath.make(input.directory) },
              workspaceID: input.workspaceID,
            }),
          ),
        ],
        [ToolOutputStore.node, ToolOutputStore.nodeWithoutConfig],
      ]),
    ),
  )
}

export function sessionFixture(
  context: Context.Context<ToolRegistry.Service | PermissionV2.Service | AgentV2.Service | Database.Service>,
  directory: string,
) {
  return Effect.gen(function* () {
    const database = Context.get(context, Database.Service)
    const agents = Context.get(context, AgentV2.Service)
    const sessionID = SessionV2.ID.create()
    yield* database.db
      .insert(ProjectTable)
      .values({ id: Project.ID.global, worktree: AbsolutePath.make(directory), sandboxes: [] })
      .onConflictDoNothing()
      .run()
      .pipe(Effect.orDie)
    yield* database.db
      .insert(SessionTable)
      .values({
        id: sessionID,
        project_id: Project.ID.global,
        directory,
        slug: "mcp-e3",
        title: "Synthetic MCP",
        version: "test",
      })
      .run()
      .pipe(Effect.orDie)
    const rules = (permissions: PermissionV2.Ruleset) =>
      agents.transform((editor) => {
        editor.update(AgentV2.ID.make("build"), (agent) => {
          agent.permissions = [...permissions]
        })
      })
    yield* rules([{ action: "*", resource: "*", effect: "allow" }])
    return {
      sessionID,
      rules,
      invoke: (catalog: ToolRegistry.Materialization, name: string, input: unknown = { text: "synthetic" }) =>
        catalog.settle({
          sessionID,
          agent: AgentV2.ID.make("build"),
          assistantMessageID: SessionMessage.ID.create(),
          call: { type: "tool-call", id: crypto.randomUUID(), name, input },
        }),
      success: (settled: ToolRegistry.Settlement) => {
        expect(settled.result.type).not.toBe("error")
      },
    }
  })
}
