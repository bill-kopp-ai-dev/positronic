import { afterAll, expect } from "bun:test"
import { mkdtempSync, rmSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { Effect, Layer, Stream } from "effect"
import { LLMClient, Model, type LLMClientShape, type LLMRequest } from "@opencode-ai/llm"
import { OpenAIChat } from "@opencode-ai/llm/protocols/openai-chat"
import { AppNodeBuilder } from "@opencode-ai/core/effect/app-node-builder"
import { LayerNode } from "@positronic/runtime/layer-node"
import { LayerNodePlatform } from "@opencode-ai/core/effect/app-node-platform"
import { Database } from "@opencode-ai/core/database/database"
import { EventV2 } from "@opencode-ai/core/event"
import { AgentV2 } from "@opencode-ai/core/agent"
import { PermissionV2 } from "@opencode-ai/core/permission"
import { Project } from "@opencode-ai/core/project"
import { AbsolutePath } from "@opencode-ai/core/schema"
import { SessionTable } from "@opencode-ai/core/session/sql"
import { ProjectTable } from "@opencode-ai/core/project/sql"
import { SessionProjector } from "@opencode-ai/core/session/projector"
import { SessionStore } from "@opencode-ai/core/session/store"
import { SessionSchema } from "@opencode-ai/core/session/schema"
import { SessionRunnerLLM } from "@opencode-ai/core/session/runner/llm"
import { SessionRunner } from "@opencode-ai/core/session/runner"
import { SessionRunnerModel } from "@opencode-ai/core/session/runner/model"
import { SystemContext } from "@opencode-ai/core/system-context/index"
import { SystemContextRegistry } from "@opencode-ai/core/system-context/registry"
import { SkillGuidance } from "@opencode-ai/core/skill/guidance"
import { ReferenceGuidance } from "@opencode-ai/core/reference/guidance"
import { ToolRegistry } from "@opencode-ai/core/tool/registry"
import { ToolOutputStore } from "@opencode-ai/core/tool-output-store"
import { Snapshot } from "@opencode-ai/core/snapshot"
import { Location } from "@opencode-ai/core/location"
import { Config } from "@opencode-ai/core/config"
import { Permission } from "@/permission"
import { Project as ProductProject } from "@/project/project"
import { RuntimeAccess } from "../src/positronic/runtime/access"
import { RuntimeToolsV2 } from "../src/positronic/runtime/tools-v2"
import { Policy } from "@positronic/policy-hierarchy"
import { testEffect } from "./lib/effect"

const root = mkdtempSync(join(tmpdir(), "positronic-v2-runner-tools-"))
afterAll(() => rmSync(root, { recursive: true, force: true }))
const directory = AbsolutePath.make(root)
const sessionIDs = ["ses_v2_tools_admin", "ses_v2_tools_restricted"].map((value) => SessionSchema.ID.make(value))
const requests: LLMRequest[] = []
const client = Layer.succeed(LLMClient.Service, LLMClient.Service.of({
    prepare: () => Effect.die("unused"),
    generate: () => Effect.die("unused"),
    stream: ((request: LLMRequest) => {
      requests.push(request)
      return Stream.empty
    }) as unknown as LLMClientShape["stream"],
  }))
  const model = SessionRunnerModel.layerWith(() => Effect.succeed(Model.make({
    id: "fixture-model",
    provider: "fixture-provider",
    route: OpenAIChat.route,
  })))
  const profile = (id: AgentV2.ID) => ({
    ...AgentV2.Info.empty(id),
    permissions: id === AgentV2.ID.make("restricted")
      ? [
          { action: "deployment_submit", resource: "*", effect: "deny" as const },
          { action: "deployment_status", resource: "*", effect: "deny" as const },
          { action: "image_scan", resource: "*", effect: "deny" as const },
        ]
      : [{ action: "*", resource: "*", effect: "allow" as const }],
  })
  const agents = Layer.mock(AgentV2.Service, {
    get: (id) => Effect.succeed(profile(id)),
    select: (id) => {
      const selected = AgentV2.ID.make(id ?? "build")
      return Effect.succeed({ id: selected, info: profile(selected) })
    },
  })
const app = AppNodeBuilder.build(LayerNode.group([
    Database.node,
    EventV2.node,
    SessionProjector.node,
    SessionStore.node,
    AgentV2.node,
    ToolRegistry.node,
    ToolRegistry.toolsNode,
    SessionRunnerModel.node,
    SystemContextRegistry.node,
    SkillGuidance.node,
    ReferenceGuidance.node,
    Config.node,
    Snapshot.node,
    SessionRunnerLLM.node,
    RuntimeToolsV2.node,
    RuntimeAccess.node,
    PermissionV2.node,
    Permission.node,
    ProductProject.node,
  ]), [
    [Database.node, Database.layerFromPath(join(root, "sessions.sqlite"))],
    [LayerNodePlatform.llmClient, client],
    [SessionRunnerModel.node, model],
    [Location.node, Location.boundNode({ directory })],
    [AgentV2.node, agents],
    [PermissionV2.node, Layer.mock(PermissionV2.Service, {})],
    [Permission.node, Layer.mock(Permission.Service, {})],
    [ProductProject.node, Layer.mock(ProductProject.Service, {})],
    [RuntimeAccess.node, Layer.succeed(RuntimeAccess.Service, RuntimeAccess.make(
      Policy.make({ home: root, projects: root, source: { home: "env", projects: "env" } }).authorize,
      () => Effect.succeed(root),
    ))],
    [ToolOutputStore.node, ToolOutputStore.nodeWithoutConfig],
    [SkillGuidance.node, Layer.mock(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) })],
    [ReferenceGuidance.node, Layer.mock(ReferenceGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) })],
    [Config.node, Layer.succeed(Config.Service, Config.Service.of({ entries: () => Effect.succeed([]) }))],
    [Snapshot.node, Snapshot.noopLayer],
  ])
const it = testEffect(app)
it.effect("SessionRunnerLLM sends materialized Positronic V2 tools to the deterministic provider per agent profile", () =>
  Effect.gen(function* () {
    const db = (yield* Database.Service).db
    const runner = yield* SessionRunner.Service
    yield* db.insert(ProjectTable).values({
      id: Project.ID.global,
      worktree: directory,
      sandboxes: [],
    }).onConflictDoNothing().run().pipe(Effect.orDie)
    for (const [index, sessionID] of sessionIDs.entries())
      yield* db.insert(SessionTable).values({
        id: sessionID,
        project_id: Project.ID.global,
        slug: sessionID,
        directory,
        title: "V2 tool request",
        version: "fixture",
        agent: index === 0 ? "build" : "restricted",
      }).run().pipe(Effect.orDie)
    for (const sessionID of sessionIDs) yield* runner.run({ sessionID, force: true })

    expect(requests).toHaveLength(2)
    const buildTools = requests[0].tools?.map((tool) => tool.name) ?? []
    expect(buildTools).toContain("deployment_submit")
    expect(buildTools).toContain("deployment_status")
    expect(buildTools).toContain("image_scan")
    expect(buildTools).toContain("image_job")
    expect(buildTools).toContain("image_authorize")
    expect(buildTools).not.toContain("image_build")
    expect(buildTools).not.toContain("image_remove")

    const restrictedTools = requests[1].tools?.map((tool) => tool.name) ?? []
    expect(restrictedTools).toContain("runtime_capabilities")
    expect(restrictedTools).not.toContain("deployment_submit")
    expect(restrictedTools).not.toContain("deployment_status")
    expect(restrictedTools).not.toContain("image_scan")
  }).pipe(Effect.ensuring(Effect.sync(() => { requests.length = 0 }))),
)
