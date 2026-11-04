import { LLMClient, LLMEvent, Model, type LLMClientShape, type LLMRequest } from "@opencode-ai/llm"
import { route } from "@opencode-ai/llm/protocols/openai-chat"
import { Database } from "@opencode-ai/core/database/database"
import { LayerNodePlatform } from "@opencode-ai/core/effect/app-node-platform"
import { node } from "@opencode-ai/core/session/runner/llm"
import { SessionRunner } from "@opencode-ai/core/session/runner"
import { SessionRunnerModel } from "@opencode-ai/core/session/runner/model"
import { SessionProjector } from "@opencode-ai/core/session/projector"
import { SessionExecution } from "@opencode-ai/core/session/execution"
import { SessionTable } from "@opencode-ai/core/session/sql"
import { ProjectTable } from "@opencode-ai/core/project/sql"
import { Prompt } from "@opencode-ai/core/session/prompt"
import { Snapshot } from "@opencode-ai/core/snapshot"
import { Config } from "@opencode-ai/core/config"
import { SkillGuidance } from "@opencode-ai/core/skill/guidance"
import { ReferenceGuidance } from "@opencode-ai/core/reference/guidance"
import { SystemContext } from "@opencode-ai/core/system-context"
import { expect, test } from "bun:test"
import { Context, Effect, Layer, Stream } from "effect"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { AppNodeBuilder } from "@opencode-ai/core/effect/app-node-builder"
import { ToolRegistry } from "@opencode-ai/core/tool/registry"
import { ToolRegistrationExtension } from "@opencode-ai/core/tool/registration-extension"
import { ToolOutputStore } from "@opencode-ai/core/tool-output-store"
import { PermissionV2 } from "@opencode-ai/core/permission"
import { Location } from "@opencode-ai/core/location"
import { AbsolutePath } from "@opencode-ai/core/schema"
import { Project } from "@opencode-ai/core/project"
import { EventV2 } from "@opencode-ai/core/event"
import { SessionV2 } from "@opencode-ai/core/session"
import { SessionMessage } from "@opencode-ai/core/session/message"
import { AgentV2 } from "@opencode-ai/core/agent"
import { MCP } from "../../src/mcp"
import { McpCatalog } from "../../src/mcp/catalog"
import { McpLocationTools } from "../../src/mcp/location-tools"
import { InstanceStore } from "../../src/project/instance-store"
import { TestInstance } from "../fixture/fixture"
import { testEffect } from "../lib/effect"
const it = testEffect(LayerNode.compile(LayerNode.group([MCP.node, EventV2.node])))
for (const mode of ["success", "error", "attachments"] as const) {
  it.instance(`real MCP ${mode} persists through V2 and continues with reloaded history`, () =>
    Effect.gen(function* () {
      const mcp = yield* MCP.Service
      const instances = yield* InstanceStore.Service
      const directory = (yield* TestInstance).directory
      const events = yield* EventV2.Service
      yield* mcp.add("v2", {
        type: "local",
        command: [process.execPath, `${import.meta.dir}/../fixture/mcp-v2-stdio.ts`],
      })
      const assertions: PermissionV2.AssertInput[] = []
      const context = yield* Layer.build(
        AppNodeBuilder.build(McpLocationTools.node(mcp, instances), [
          [
            Location.node,
            Layer.succeed(
              Location.Service,
              Location.Service.of({
                directory: AbsolutePath.make(directory),
                project: { id: Project.ID.make("global"), directory: AbsolutePath.make(directory) },
              }),
            ),
          ],
          [
            PermissionV2.node,
            Layer.mock(PermissionV2.Service, {
              assert: (input) =>
                Effect.sync(() => {
                  assertions.push(input)
                }),
            }),
          ],
          [EventV2.node, Layer.succeed(EventV2.Service, events)],
        ]),
      )
      yield* Effect.gen(function* () {
        const registry = yield* ToolRegistry.Service
        const catalog = yield* registry.materialize()
        const name = McpLocationTools.name("v2", "echo")
        expect(catalog.definitions.map((item) => item.name)).toEqual([name])
        expect(catalog.definitions[0]?.inputSchema).toHaveProperty("additionalProperties", false)
        const invoke = (text: string, extra = {}) =>
          catalog.settle({
            sessionID: SessionV2.ID.make("ses_mcp_v2"),
            agent: AgentV2.ID.make("build"),
            assistantMessageID: SessionMessage.ID.make("msg_mcp_v2"),
            call: { type: "tool-call", name, id: `call-${text}`, input: { text, ...extra } },
          })
        expect((yield* invoke("hello")).output?.structured).toMatchObject({ structuredContent: { text: "hello" } })
        const error = yield* invoke("error")
        expect(error.result.type).toBe("error")
        expect(error.output?.structured).toMatchObject({ isError: true, structuredContent: { text: "error" } })
        expect((yield* invoke("invalid", { unexpected: true })).result.type).toBe("error")
        expect(assertions).toHaveLength(2)
        expect(assertions[0]?.source).toMatchObject({ type: "tool", callID: "call-hello" })
        const legacy = (yield* mcp.tools()).v2_echo!
        const converted = McpCatalog.convertTool(legacy.def, legacy.client, legacy.timeout)
        expect(
          yield* Effect.promise(async () =>
            converted.execute?.(
              { text: "legacy" },
              {
                toolCallId: "call-legacy",
                messages: [],
                abortSignal: new AbortController().signal,
              },
            ),
          ),
        ).toMatchObject({ structuredContent: { text: "legacy" } })
        const requests: LLMRequest[] = []
        const client = Layer.succeed(
          LLMClient.Service,
          LLMClient.Service.of({
            prepare: () => Effect.die("unused"),
            generate: () => Effect.die("unused"),
            stream: ((request: LLMRequest) => {
              requests.push(request)
              return Stream.fromIterable(
                requests.length === 1
                  ? [
                      LLMEvent.stepStart({ index: 0 }),
                      LLMEvent.toolCall({ id: "call-session", name, input: { text: mode } }),
                      LLMEvent.stepFinish({ index: 0, reason: "tool-calls" }),
                      LLMEvent.finish({ reason: "tool-calls" }),
                    ]
                  : [
                      LLMEvent.stepStart({ index: 0 }),
                      LLMEvent.stepFinish({ index: 0, reason: "stop" }),
                      LLMEvent.finish({ reason: "stop" }),
                    ],
              )
            }) as LLMClientShape["stream"],
          }),
        )
        const sessionID = SessionV2.ID.make(`ses_mcp_v2_runner_${mode}`)
        yield* Effect.gen(function* () {
          const database = yield* Database.Service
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
              slug: "mcp-v2",
              title: "MCP fixture",
              version: "test",
            })
            .onConflictDoNothing()
            .run()
            .pipe(Effect.orDie)
          const session = yield* SessionV2.Service
          const runner = yield* SessionRunner.Service
          yield* session.prompt({
            sessionID,
            prompt: Prompt.make({ text: "Use the synthetic echo tool" }),
            resume: false,
          })
          yield* runner.run({ sessionID, force: true })
          expect(requests).toHaveLength(2)
          expect(requests[0]?.tools.map((item) => item.name)).toContain(name)
          const history = yield* session.context(sessionID)
          const projected = history.flatMap((message) =>
            message.type === "assistant" ? message.content.filter((part) => part.type === "tool") : [],
          )
          expect(projected).toHaveLength(1)
          expect(projected[0]).toMatchObject({
            id: "call-session",
            name,
            state: {
              status: mode === "error" ? "error" : "completed",
              structured: { isError: mode === "error", structuredContent: { text: mode } },
            },
          })
          expect(JSON.stringify(requests[1]?.messages)).toContain(mode)
          if (mode === "attachments") {
            expect(JSON.stringify(requests[1]?.messages)).toContain("data:image/png;base64,AAAA")
            expect(JSON.stringify(history)).toContain("data:application/octet-stream;base64,AQID")
          }
        }).pipe(
          Effect.provide(
            AppNodeBuilder.build(LayerNode.group([Database.node, node, SessionProjector.node, SessionV2.node]), [
              [ToolRegistry.node, Layer.succeed(ToolRegistry.Service, registry)],
              [EventV2.node, Layer.succeed(EventV2.Service, events)],
              [Location.node, Location.boundNode({ directory: AbsolutePath.make(directory) })],
              [LayerNodePlatform.llmClient, client],
              [
                SessionRunnerModel.node,
                SessionRunnerModel.layerWith(() =>
                  Effect.succeed(Model.make({ id: "fixture", provider: "fixture", route })),
                ),
              ],
              [Snapshot.node, Snapshot.noopLayer],
              [Config.node, Layer.mock(Config.Service, { entries: () => Effect.succeed([]) })],
              [
                SkillGuidance.node,
                Layer.mock(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) }),
              ],
              [
                ReferenceGuidance.node,
                Layer.mock(ReferenceGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) }),
              ],
              [PermissionV2.node, Layer.mock(PermissionV2.Service, { assert: () => Effect.void })],
              [SessionExecution.node, Layer.mock(SessionExecution.Service, { wake: () => Effect.void })],
            ]),
          ),
        )
        yield* mcp.disconnect("v2")
        expect((yield* invoke("stale")).result.type).toBe("error")
        expect((yield* registry.materialize()).definitions).toHaveLength(0)
      }).pipe(
        Effect.provide(
          AppNodeBuilder.build(ToolRegistry.node, [
            [
              ToolRegistrationExtension.node,
              Layer.succeed(ToolRegistrationExtension.Service, Context.get(context, ToolRegistrationExtension.Service)),
            ],
            [ToolOutputStore.node, ToolOutputStore.nodeWithoutConfig],
          ]),
        ),
      )
    }),
  )
}
test("schema validation preserves local references and rejects extra properties", () => {
  const validate = McpLocationTools.validator({
    type: "object",
    $defs: { text: { type: "string" } },
    properties: { text: { $ref: "#/$defs/text" } },
    required: ["text"],
    additionalProperties: false,
  })
  expect(validate({ text: "synthetic" })).toBe(true)
  expect(validate({ text: 1 })).toBe(false)
  expect(validate({ text: "synthetic", extra: true })).toBe(false)
  expect(() => McpLocationTools.validator({ $schema: "unsupported" })).toThrow()
})
