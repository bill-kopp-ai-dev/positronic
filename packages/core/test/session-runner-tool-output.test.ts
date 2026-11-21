import { describe, expect } from "bun:test"
import { LLMClient, LLMEvent, Model, type LLMClientShape, type LLMRequest } from "@opencode-ai/llm"
import * as OpenAIChat from "@opencode-ai/llm/protocols/openai-chat"
import { Database } from "@opencode-ai/core/database/database"
import { AppNodeBuilder } from "@opencode-ai/core/effect/app-node-builder"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { LayerNodePlatform } from "@opencode-ai/core/effect/app-node-platform"
import { AgentV2 } from "@opencode-ai/core/agent"
import { Config } from "@opencode-ai/core/config"
import { EventV2 } from "@opencode-ai/core/event"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { Global } from "@opencode-ai/core/global"
import { Location } from "@opencode-ai/core/location"
import { PermissionV2 } from "@opencode-ai/core/permission"
import { Project } from "@opencode-ai/core/project"
import { ProjectTable } from "@opencode-ai/core/project/sql"
import { ReferenceGuidance } from "@opencode-ai/core/reference/guidance"
import { AbsolutePath } from "@opencode-ai/core/schema"
import { SessionV2 } from "@opencode-ai/core/session"
import { SessionExecution } from "@opencode-ai/core/session/execution"
import { Prompt } from "@opencode-ai/core/session/prompt"
import { SessionProjector } from "@opencode-ai/core/session/projector"
import { SessionRunCoordinator } from "@opencode-ai/core/session/run-coordinator"
import { SessionRunner } from "@opencode-ai/core/session/runner"
import { SessionRunnerLLM } from "@opencode-ai/core/session/runner/llm"
import { SessionRunnerModel } from "@opencode-ai/core/session/runner/model"
import { SessionStore } from "@opencode-ai/core/session/store"
import { SessionTable } from "@opencode-ai/core/session/sql"
import { SkillGuidance } from "@opencode-ai/core/skill/guidance"
import { Snapshot } from "@opencode-ai/core/snapshot"
import { SystemContext } from "@opencode-ai/core/system-context"
import { SystemContextRegistry } from "@opencode-ai/core/system-context/registry"
import { ToolRegistry } from "@opencode-ai/core/tool/registry"
import { BashTool } from "@opencode-ai/core/tool/bash"
import { ToolOutputStore } from "@opencode-ai/core/tool-output-store"
import { Effect, Layer, Stream } from "effect"
import { testEffect } from "./lib/effect"
import { tmpdir } from "./fixture/tmpdir"

const requests: LLMRequest[] = []
let responses: LLMEvent[][] = []

const client = Layer.succeed(
  LLMClient.Service,
  LLMClient.Service.of({
    prepare: () => Effect.die("unused"),
    generate: () => Effect.die("unused"),
    stream: ((request: LLMRequest) => {
      requests.push(request)
      return Stream.fromIterable(responses.shift() ?? [])
    }) as unknown as LLMClientShape["stream"],
  }),
)

const model = Model.make({ id: "fake-model", provider: "fake", route: OpenAIChat.route })
const models = SessionRunnerModel.layerWith(() => Effect.succeed(model))
const permission = Layer.succeed(
  PermissionV2.Service,
  PermissionV2.Service.of({
    assert: () => Effect.void,
    ask: () => Effect.die("unused"),
    reply: () => Effect.die("unused"),
    get: () => Effect.die("unused"),
    forSession: () => Effect.die("unused"),
    list: () => Effect.die("unused"),
  }),
)
const skillGuidance = Layer.mock(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) })
const referenceGuidance = Layer.mock(ReferenceGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) })
const config = Layer.succeed(Config.Service, Config.Service.of({ entries: () => Effect.succeed([]) }))
const sessionID = SessionV2.ID.make("ses_tool_output_budget")

const it = testEffect(
  Layer.empty,
)

const withRunner = <A, E, R>(
  directory: string,
  body: (input: { readonly root: string }) => Effect.Effect<A, E, R>,
) =>
  Effect.acquireUseRelease(
    Effect.promise(() => tmpdir()),
    (tmp) => {
      requests.length = 0
      responses = []
      const runnerLayer = AppNodeBuilder.build(SessionRunnerLLM.node, [
        [Snapshot.node, Snapshot.noopLayer],
        [LayerNodePlatform.llmClient, client],
        [SessionRunnerModel.node, models],
        [SystemContextRegistry.node, AppNodeBuilder.build(SystemContextRegistry.node)],
        [Location.node, Location.boundNode({ directory: AbsolutePath.make(directory) })],
        [SkillGuidance.node, skillGuidance],
        [ReferenceGuidance.node, referenceGuidance],
        [PermissionV2.node, permission],
        [Config.node, config],
      ])
      const execution = Layer.effect(
        SessionExecution.Service,
        Effect.gen(function* () {
          const sessionRunner = yield* SessionRunner.Service
          const coordinator = yield* SessionRunCoordinator.make<SessionV2.ID, SessionRunner.RunError>({
            drain: (id, force) => sessionRunner.run({ sessionID: id, force }),
          })
          return SessionExecution.Service.of({
            active: coordinator.active,
            resume: coordinator.run,
            wake: coordinator.wake,
            interrupt: coordinator.interrupt,
          })
        }),
      ).pipe(Layer.provide(runnerLayer))
      const app = AppNodeBuilder.build(
        LayerNode.group([
          Database.node,
          EventV2.node,
          SessionProjector.node,
          SessionStore.node,
          AgentV2.node,
          ToolRegistry.node,
          ToolRegistry.toolsNode,
          BashTool.node,
          FSUtil.node,
          SessionRunnerModel.node,
          SystemContextRegistry.node,
          SkillGuidance.node,
          ReferenceGuidance.node,
          Config.node,
          Snapshot.node,
          SessionRunnerLLM.node,
          SessionExecution.node,
          SessionV2.node,
        ]),
        [
          [LayerNodePlatform.llmClient, client],
          [PermissionV2.node, permission],
          [SessionRunnerModel.node, models],
          [SystemContextRegistry.node, AppNodeBuilder.build(SystemContextRegistry.node)],
          [Location.node, Location.boundNode({ directory: AbsolutePath.make(directory) })],
          [SkillGuidance.node, skillGuidance],
          [ReferenceGuidance.node, referenceGuidance],
          [Snapshot.node, Snapshot.noopLayer],
          [SessionExecution.node, execution],
          [Config.node, config],
          [Global.node, Global.layerWith({ data: tmp.path })],
        ],
      )
      return Effect.gen(function* () {
        const { db } = yield* Database.Service
        yield* db
          .insert(ProjectTable)
          .values({ id: Project.ID.global, worktree: AbsolutePath.make(directory), sandboxes: [] })
          .onConflictDoNothing()
          .run()
          .pipe(Effect.orDie)
        yield* db
          .insert(SessionTable)
          .values({
            id: sessionID,
            project_id: Project.ID.global,
            slug: sessionID,
            directory,
            title: "tool output budget",
            version: "test",
          })
          .onConflictDoNothing()
          .run()
          .pipe(Effect.orDie)
        return yield* body({ root: tmp.path })
      }).pipe(Effect.provide(app))
    },
    (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
  )

describe("tool output budget", () => {
  it.live("keeps a large shell output in managed storage and out of the projection and the provider request", () =>
    withRunner(process.cwd(), ({ root }) =>
      Effect.gen(function* () {
        const session = yield* SessionV2.Service
        yield* session.prompt({
          sessionID,
          prompt: Prompt.make({ text: "run the command" }),
          resume: false,
        })
        responses = [
          [
            LLMEvent.stepStart({ index: 0 }),
            LLMEvent.toolCall({
              id: "call-bash",
              name: "bash",
              input: { command: "head -c 524288 /dev/zero | tr '\\0' 'a'" },
            }),
            LLMEvent.stepFinish({ index: 0, reason: "tool-calls" }),
            LLMEvent.finish({ reason: "tool-calls" }),
          ],
          [
            LLMEvent.stepStart({ index: 0 }),
            LLMEvent.textStart({ id: "text-1" }),
            LLMEvent.textDelta({ id: "text-1", text: "done" }),
            LLMEvent.textEnd({ id: "text-1" }),
            LLMEvent.stepFinish({ index: 0, reason: "stop" }),
            LLMEvent.finish({ reason: "stop" }),
          ],
        ]
        yield* session.resume(sessionID)

        const context = yield* session.context(sessionID)
        const assistant = context.find((message) => message.type === "assistant")
        if (!assistant || assistant.type !== "assistant") throw new Error("expected an assistant message")
        const tool = assistant.content.find((item) => item.type === "tool")
        if (!tool || tool.type !== "tool" || tool.state.status !== "completed")
          throw new Error("expected a completed tool")
        const preview = tool.state.content[0]
        if (preview?.type !== "text") throw new Error("expected a text preview")

        expect(Buffer.byteLength(preview.text)).toBeLessThanOrEqual(ToolOutputStore.MAX_BYTES)
        expect(preview.text).toContain("full output saved to")
        expect(tool.state.structured).toMatchObject({ exit: 0, bytes: 524_288 })
        expect(tool.state.outputPaths).toHaveLength(1)

        const fs = yield* FSUtil.Service
        const managed = tool.state.outputPaths?.[0]
        if (!managed) throw new Error("expected a managed path")
        expect((yield* fs.readFileString(managed)).length).toBe(524_288)

        const providerText = JSON.stringify(requests.at(-1)?.messages ?? [])
        expect(providerText).toContain("full output saved to")
        expect(providerText.length).toBeLessThan(ToolOutputStore.MAX_BYTES * 4)
        expect(root.length).toBeGreaterThan(0)
      }),
    ),
  )
})
