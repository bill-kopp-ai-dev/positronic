import { expect, test } from "bun:test"
import { dirname } from "node:path"
import { Effect, Layer, Stream } from "effect"
import { LLMClient, Model } from "@opencode-ai/llm"
import { OpenAIChat } from "@opencode-ai/llm/protocols/openai-chat"
import { Database } from "@opencode-ai/core/database/database"
import { AppNodeBuilder } from "@opencode-ai/core/effect/app-node-builder"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { LayerNodePlatform } from "@opencode-ai/core/effect/app-node-platform"
import { EventV2 } from "@opencode-ai/core/event"
import { AgentV2 } from "@opencode-ai/core/agent"
import { Config } from "@opencode-ai/core/config"
import { Location } from "@opencode-ai/core/location"
import { PermissionV2 } from "@opencode-ai/core/permission"
import { Project } from "@opencode-ai/core/project"
import { ProjectTable } from "@opencode-ai/core/project/sql"
import { AbsolutePath } from "@opencode-ai/core/schema"
import { Snapshot } from "@opencode-ai/core/snapshot"
import { SessionV2 } from "@opencode-ai/core/session"
import { SessionAdmission } from "@opencode-ai/core/session/admission"
import { SessionExecution } from "@opencode-ai/core/session/execution"
import { SessionExecutionLocal } from "@opencode-ai/core/session/execution/local"
import { SessionInput } from "@opencode-ai/core/session/input"
import { SessionMessage } from "@opencode-ai/core/session/message"
import { Prompt } from "@opencode-ai/core/session/prompt"
import { SessionProjector } from "@opencode-ai/core/session/projector"
import { SessionRunnerLLM } from "@opencode-ai/core/session/runner/llm"
import { SessionRunnerModel } from "@opencode-ai/core/session/runner/model"
import { SessionTable } from "@opencode-ai/core/session/sql"
import { SessionStore } from "@opencode-ai/core/session/store"
import { SystemContext } from "@opencode-ai/core/system-context"
import { SystemContextRegistry } from "@opencode-ai/core/system-context/registry"
import { SkillGuidance } from "@opencode-ai/core/skill/guidance"
import { ReferenceGuidance } from "@opencode-ai/core/reference/guidance"
import { ToolRegistry } from "@opencode-ai/core/tool/registry"
import { ToolOutputStore } from "@opencode-ai/core/tool-output-store"
import { UpdateAdmission } from "../src/positronic/runtime/update-admission"

const fixture = process.env.POSITRONIC_P6_V2_CONFIG
test.skipIf(!fixture)("P6 V2 durable admission across the cut", async () => {
  const config = await Bun.file(fixture!).json() as { barrier: string, database: string, idFile: string, stage: string }
  const directory = AbsolutePath.make(dirname(config.database))
  const client = Layer.succeed(LLMClient.Service, LLMClient.Service.of({
    prepare: () => Effect.die("unused"), generate: () => Effect.die("unused"), stream: () => Stream.empty,
  }))
  const model = SessionRunnerModel.layerWith(() => Effect.succeed(Model.make({ id: "fixture", provider: "fixture", route: OpenAIChat.route })))
  const permission = Layer.mock(PermissionV2.Service, {})
  const app = AppNodeBuilder.build(LayerNode.group([
    Database.node, EventV2.node, SessionProjector.node, SessionStore.node, AgentV2.node, ToolRegistry.node,
    SessionRunnerModel.node, SystemContextRegistry.node, SkillGuidance.node, ReferenceGuidance.node, Config.node,
    Snapshot.node, SessionRunnerLLM.node, SessionV2.node,
  ]), [
    [Database.node, Database.layerFromPath(config.database)],
    [SessionAdmission.node, UpdateAdmission.layer(config.barrier)],
    [SessionExecution.node, SessionExecutionLocal.node],
    [LayerNodePlatform.llmClient, client],
    [PermissionV2.node, permission],
    [ToolOutputStore.node, ToolOutputStore.nodeWithoutConfig],
    [SessionRunnerModel.node, model],
    [Location.node, Location.boundNode({ directory })],
    [SkillGuidance.node, Layer.mock(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) })],
    [ReferenceGuidance.node, Layer.mock(ReferenceGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) })],
    [Config.node, Layer.succeed(Config.Service, Config.Service.of({ entries: () => Effect.succeed([]) }))],
    [Snapshot.node, Snapshot.noopLayer],
  ])
  await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const db = (yield* Database.Service).db
    const session = yield* SessionV2.Service
    const sessionID = SessionV2.ID.make("ses_p6_v2")
    if (config.stage === "create") {
      yield* db.insert(ProjectTable).values({ id: Project.ID.global, worktree: directory, sandboxes: [] }).onConflictDoNothing().run().pipe(Effect.orDie)
      yield* db.insert(SessionTable).values({ id: sessionID, project_id: Project.ID.global, slug: "test", directory, title: "test", version: "test" }).run().pipe(Effect.orDie)
      const input = yield* session.prompt({ sessionID, prompt: Prompt.make({ text: "pending during P6" }), resume: false })
      yield* Effect.promise(() => Bun.write(config.idFile, input.id))
      return
    }
    const id = SessionMessage.ID.make(yield* Effect.promise(() => Bun.file(config.idFile).text()))
    expect((yield* SessionInput.find(db, id))?.promotedSeq).toBeUndefined()
    if (config.stage === "blocked") {
      expect(yield* Effect.flip(session.resume(sessionID))).toBeInstanceOf(SessionAdmission.Closed)
      expect((yield* SessionInput.find(db, id))?.promotedSeq).toBeUndefined()
      return
    }
    yield* session.resume(sessionID)
    expect((yield* SessionInput.find(db, id))?.promotedSeq).toBeDefined()
  }).pipe(Effect.provide(app))))
}, 30_000)
