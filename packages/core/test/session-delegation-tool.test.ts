import { describe, expect } from "bun:test"
import { LLMClient, LLMEvent, Model, type LLMClientShape, type LLMRequest } from "@opencode-ai/llm"
import * as OpenAIChat from "@opencode-ai/llm/protocols/openai-chat"
import { eq } from "drizzle-orm"
import { Deferred, Effect, Fiber, Layer, Schema, Stream } from "effect"
import { AgentV2 } from "@opencode-ai/core/agent"
import { Config } from "@opencode-ai/core/config"
import { ConfigCompaction } from "@opencode-ai/core/config/compaction"
import { Database } from "@opencode-ai/core/database/database"
import { AppNodeBuilder } from "@opencode-ai/core/effect/app-node-builder"
import { LayerNodePlatform } from "@opencode-ai/core/effect/app-node-platform"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { EventV2 } from "@opencode-ai/core/event"
import { Location } from "@opencode-ai/core/location"
import { ModelV2 } from "@opencode-ai/core/model"
import { PermissionV2 } from "@opencode-ai/core/permission"
import { Project } from "@opencode-ai/core/project"
import { ProjectTable } from "@opencode-ai/core/project/sql"
import { ProviderV2 } from "@opencode-ai/core/provider"
import { AbsolutePath } from "@opencode-ai/core/schema"
import { ReferenceGuidance } from "@opencode-ai/core/reference/guidance"
import { SessionV2 } from "@opencode-ai/core/session"
import { SessionDelegation } from "@opencode-ai/core/session/delegation"
import { SessionExecution } from "@opencode-ai/core/session/execution"
import { SessionIdleBoundary } from "@opencode-ai/core/session/idle-boundary"
import { SessionMessage } from "@opencode-ai/core/session/message"
import { SessionProjector } from "@opencode-ai/core/session/projector"
import { Prompt } from "@opencode-ai/core/session/prompt"
import { SessionRunCoordinator } from "@opencode-ai/core/session/run-coordinator"
import { SessionRunner } from "@opencode-ai/core/session/runner"
import * as SessionRunnerLLM from "@opencode-ai/core/session/runner/llm"
import { SessionRunnerModel } from "@opencode-ai/core/session/runner/model"
import { SessionDelegationTable, SessionInputTable } from "@opencode-ai/core/session/sql"
import { SessionStore } from "@opencode-ai/core/session/store"
import { SkillGuidance } from "@opencode-ai/core/skill/guidance"
import { Snapshot } from "@opencode-ai/core/snapshot"
import { SystemContext } from "@opencode-ai/core/system-context"
import { SystemContextRegistry } from "@opencode-ai/core/system-context/registry"
import { DelegationTool } from "@opencode-ai/core/tool/delegation"
import { ToolRegistry } from "@opencode-ai/core/tool/registry"
import { testEffect } from "./lib/effect"

const requests: LLMRequest[] = []
let streamGate: Deferred.Deferred<void> | undefined
let streamStarted: Deferred.Deferred<void> | undefined
const wakes: string[] = []
const model = Model.make({ id: "fake-model", provider: "fake", route: OpenAIChat.route })
const events = [
  LLMEvent.stepStart({ index: 0 }),
  LLMEvent.textStart({ id: "child" }),
  LLMEvent.textDelta({ id: "child", text: "done" }),
  LLMEvent.textEnd({ id: "child" }),
  LLMEvent.stepFinish({ index: 0, reason: "stop" }),
  LLMEvent.finish({ reason: "stop" }),
]
const client = Layer.succeed(
  LLMClient.Service,
  LLMClient.Service.of({
    prepare: () => Effect.die("unused"),
    stream: ((request: LLMRequest) => {
      requests.push(request)
      return Stream.unwrap(
        (streamStarted ? Deferred.succeed(streamStarted, undefined) : Effect.void).pipe(
          Effect.andThen(streamGate ? Deferred.await(streamGate) : Effect.void),
          Effect.as(Stream.fromIterable(events)),
        ),
      )
    }) as unknown as LLMClientShape["stream"],
    generate: () => Effect.die("unused"),
  }),
)
const models = SessionRunnerModel.layerWith(() => Effect.succeed(model))
const systemContext = Layer.effectDiscard(
  SystemContextRegistry.Service.pipe(
    Effect.flatMap((registry) =>
      registry.register({
        key: SystemContext.Key.make("test/delegation"),
        load: Effect.succeed(
          SystemContext.combine([
            SystemContext.make({
              key: SystemContext.Key.make("test/delegation"),
              codec: Schema.toCodecJson(Schema.String),
              load: Effect.succeed("context"),
              baseline: String,
              update: (_previous: string, current: string) => current,
              removed: () => "removed",
            }),
          ]),
        ),
      }),
    ),
  ),
).pipe(Layer.provideMerge(AppNodeBuilder.build(SystemContextRegistry.node)))
const skillGuidance = Layer.succeed(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) } as never)
const referenceGuidance = Layer.succeed(ReferenceGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) } as never)
const config = Layer.succeed(
  Config.Service,
  Config.Service.of({
    entries: () =>
      Effect.succeed([
        new Config.Document({
          type: "document",
          info: new Config.Info({
            compaction: new ConfigCompaction.Info({
              buffer: 3_000,
              keep: new ConfigCompaction.Keep({ tokens: 1_000 }),
            }),
          }),
        }),
      ]),
  }),
)
const permission = Layer.succeed(PermissionV2.Service, {
  assert: () => Effect.void,
  ask: () => Effect.die("unused"),
  reply: () => Effect.die("unused"),
  get: () => Effect.die("unused"),
  forSession: () => Effect.die("unused"),
  list: () => Effect.die("unused"),
} as never)
const idleBoundary = Layer.succeed(SessionIdleBoundary.Service, { observe: () => Effect.succeed(false) })
const runnerLayer = AppNodeBuilder.build(SessionRunnerLLM.node, [
  [Snapshot.node, Snapshot.noopLayer],
  [LayerNodePlatform.llmClient, client],
  [SessionRunnerModel.node, models],
  [SystemContextRegistry.node, systemContext],
  [Location.node, Location.boundNode({ directory: AbsolutePath.make("/project") })],
  [SkillGuidance.node, skillGuidance],
  [ReferenceGuidance.node, referenceGuidance],
  [PermissionV2.node, permission],
  [Config.node, config],
  [SessionIdleBoundary.node, idleBoundary],
])
const execution = Layer.effect(
  SessionExecution.Service,
  Effect.gen(function* () {
    const sessionRunner = yield* SessionRunner.Service
    const coordinator = yield* SessionRunCoordinator.make<SessionV2.ID, SessionRunner.RunError>({
      drain: (sessionID, force) => sessionRunner.run({ sessionID, force }),
    })
    return SessionExecution.Service.of({
      active: coordinator.active,
      resume: coordinator.run,
      interrupt: coordinator.interrupt,
      wake: (sessionID) =>
        Effect.sync(() => {
          wakes.push(sessionID)
        }).pipe(Effect.andThen(coordinator.wake(sessionID))),
    })
  }),
).pipe(Layer.provide(runnerLayer))
const it = testEffect(
  AppNodeBuilder.build(
    LayerNode.group([
      Database.node,
      EventV2.node,
      SessionProjector.node,
      SessionStore.node,
      AgentV2.node,
      ToolRegistry.node,
      ToolRegistry.toolsNode,
      SessionRunnerLLM.node,
      SessionExecution.node,
      SessionV2.node,
      SessionDelegation.node,
      DelegationTool.node,
    ]),
    [
      [LayerNodePlatform.llmClient, client],
      [PermissionV2.node, permission],
      [SessionRunnerModel.node, models],
      [SystemContextRegistry.node, systemContext],
      [Location.node, Location.boundNode({ directory: AbsolutePath.make("/project") })],
      [SkillGuidance.node, skillGuidance],
      [ReferenceGuidance.node, referenceGuidance],
      [Snapshot.node, Snapshot.noopLayer],
      [SessionExecution.node, execution],
      [SessionIdleBoundary.node, idleBoundary],
      [Config.node, config],
    ],
  ),
)
const location = Location.Ref.make({ directory: AbsolutePath.make("/project") })
const modelRef = { id: ModelV2.ID.make("fake-model"), providerID: ProviderV2.ID.make("fake") }

const outputOf = (result: { result: { type: string; value?: unknown }; output?: { structured: unknown } }) => {
  if (result.result.type === "error") throw new Error(String(result.result.value))
  return result.output?.structured as {
    id: string
    childID: string
    state: string
    outcome?: string
    phase?: string
    wait: string
    cancelRequested: boolean
    resultID?: string
    output?: string
  }
}

describe("DelegationTool", () => {
  it.live("returns a handle before the child finishes and waits without a second admission", () =>
    Effect.gen(function* () {
      requests.length = 0
      wakes.length = 0
      streamGate = yield* Deferred.make<void>()
      streamStarted = yield* Deferred.make<void>()
      const { db } = yield* Database.Service
      yield* db
        .insert(ProjectTable)
        .values({ id: Project.ID.global, worktree: AbsolutePath.make("/project"), sandboxes: [] })
        .onConflictDoNothing()
        .run()
        .pipe(Effect.orDie)
      const agents = yield* AgentV2.Service
      yield* agents.transform((draft) => {
        draft.update(AgentV2.ID.make("build"), (agent) => {
          agent.mode = "primary"
          agent.permissions = [
            { action: "delegation", resource: "*", effect: "allow" },
            { action: "edit", resource: "*", effect: "allow" },
          ]
        })
        draft.update(AgentV2.ID.make("worker"), (agent) => {
          agent.mode = "subagent"
          agent.permissions = [{ action: "edit", resource: "*", effect: "allow" }]
        })
      })
      const sessions = yield* SessionV2.Service
      const parent = yield* sessions.create({ location, agent: AgentV2.ID.make("build"), model: modelRef })
      const other = yield* sessions.create({ location, agent: AgentV2.ID.make("build"), model: modelRef })
      yield* sessions.prompt({ sessionID: parent.id, prompt: Prompt.make({ text: "go" }), resume: false })
      yield* sessions.prompt({ sessionID: other.id, prompt: Prompt.make({ text: "go" }), resume: false })
      const registry = yield* ToolRegistry.Service
      const materialized = yield* registry.materialize([
        { action: "delegation", resource: "*", effect: "allow" },
        { action: "edit", resource: "*", effect: "allow" },
      ])
      const call = (sessionID: SessionV2.ID, background?: true, timeout?: number) =>
        materialized.settle({
          sessionID,
          agent: AgentV2.ID.make("build"),
          assistantMessageID: SessionMessage.ID.make("msg_parent_assistant"),
          call: {
            type: "tool-call",
            id: "call_task",
            name: "task",
            input: { prompt: "work", agent: "worker", ...(background ? { background } : {}), ...(timeout ? { timeout } : {}) },
          },
        })

      const background = yield* Effect.forkScoped(call(parent.id, true))
      yield* Deferred.await(streamStarted!)
      const handle = outputOf(yield* Fiber.join(background))
      expect(handle.wait).toBe("pending")
      expect(handle.state === "admitted" || handle.state === "started").toBe(true)
      expect(wakes).toEqual([handle.childID])
      const delegation = yield* SessionDelegation.Service
      const execution = yield* SessionExecution.Service
      yield* execution.interrupt(parent.id)
      expect((yield* delegation.get(handle.id)).cancelRequestedAt).toBeUndefined()

      const seen = requests.length
      const waiting = yield* Effect.forkScoped(call(other.id, undefined, 5_000))
      while (requests.length === seen) yield* Effect.sleep("15 millis")
      yield* Deferred.succeed(streamGate!, undefined)
      const synced = outputOf(yield* Fiber.join(waiting))
      expect(synced).toMatchObject({ state: "terminal", outcome: "success", phase: "terminal", wait: "done", cancelRequested: false })
      expect(synced.resultID).toBe(`res_${synced.id}`)
      expect(wakes.includes(parent.id)).toBe(false)
      expect(wakes.includes(other.id)).toBe(false)
      const observed = outputOf(
        yield* materialized.settle({
          sessionID: parent.id,
          agent: AgentV2.ID.make("build"),
          assistantMessageID: SessionMessage.ID.make("msg_parent_assistant"),
          call: { type: "tool-call", id: "call_wait", name: "task_wait", input: { id: handle.id, timeout: 5_000 } },
        }),
      )
      expect(observed).toMatchObject({
        id: handle.id,
        childID: handle.childID,
        state: "terminal",
        outcome: "success",
        wait: "done",
        resultID: `res_${handle.id}`,
      })
      expect(observed.output).toContain(`Delegated child ${handle.childID} tool data:`)
      expect(synced.output).toContain(`Delegated child ${synced.childID} tool data:`)
      expect(synced.resultID).not.toBe(observed.resultID)
      const inputs = yield* db
        .select()
        .from(SessionInputTable)
        .where(eq(SessionInputTable.session_id, SessionV2.ID.make(handle.childID)))
        .all()
        .pipe(Effect.orDie)
      expect(inputs).toHaveLength(1)

      const again = yield* Effect.all([call(parent.id, true), call(parent.id, true)], { concurrency: "unbounded" })
      expect(outputOf(again[0]).childID).toBe(handle.childID)
      expect(outputOf(again[1]).childID).toBe(handle.childID)
      expect(
        yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id, SessionV2.ID.make(handle.childID))).all().pipe(Effect.orDie),
      ).toHaveLength(1)
      expect(wakes.filter((id) => id === handle.childID).length).toBe(1)
      yield* Effect.sleep("20 millis")
      expect(outputOf(yield* call(parent.id, true)).childID).toBe(handle.childID)
      const parentRules = (yield* agents.get(AgentV2.ID.make("build")))?.permissions ?? []
      const childRules = (yield* agents.get(AgentV2.ID.make("worker")))?.permissions ?? []
      expect(
        yield* delegation.authorizeTool({
          sessionID: SessionV2.ID.make(handle.childID),
          name: "edit",
          action: "edit",
          resource: "/project/file.ts",
          declared: true,
          rules: { parent: parentRules, child: childRules, location: [] },
        }),
      ).toBe(true)
      yield* agents.transform((draft) => {
        draft.update(AgentV2.ID.make("worker"), (agent) => {
          agent.permissions = [{ action: "edit", resource: "*", effect: "deny" }]
        })
      })
      const revokedChildRules = (yield* agents.get(AgentV2.ID.make("worker")))?.permissions ?? []
      expect(
        yield* delegation.authorizeTool({
          sessionID: SessionV2.ID.make(handle.childID),
          name: "edit",
          action: "edit",
          resource: "/project/file.ts",
          declared: true,
          rules: { parent: parentRules, child: revokedChildRules, location: [] },
        }),
      ).toBe(false)
    }),
  )

  it.live("asks the child to cancel when the sync wait expires and leaves a later wait observing", () =>
    Effect.gen(function* () {
      streamGate = yield* Deferred.make<void>()
      streamStarted = yield* Deferred.make<void>()
      const { db } = yield* Database.Service
      yield* db
        .insert(ProjectTable)
        .values({ id: Project.ID.global, worktree: AbsolutePath.make("/project"), sandboxes: [] })
        .onConflictDoNothing()
        .run()
        .pipe(Effect.orDie)
      const agents = yield* AgentV2.Service
      yield* agents.transform((draft) => {
        draft.update(AgentV2.ID.make("build"), (agent) => {
          agent.mode = "primary"
          agent.permissions = [{ action: "delegation", resource: "*", effect: "allow" }, { action: "edit", resource: "*", effect: "allow" }]
        })
        draft.update(AgentV2.ID.make("worker"), (agent) => {
          agent.mode = "subagent"
          agent.permissions = [{ action: "edit", resource: "*", effect: "allow" }]
        })
      })
      const sessions = yield* SessionV2.Service
      const parent = yield* sessions.create({ location, agent: AgentV2.ID.make("build"), model: modelRef })
      yield* sessions.prompt({ sessionID: parent.id, prompt: Prompt.make({ text: "go" }), resume: false })
      const registry = yield* ToolRegistry.Service
      const materialized = yield* registry.materialize([{ action: "delegation", resource: "*", effect: "allow" }])
      const expired = outputOf(
        yield* materialized.settle({
          sessionID: parent.id,
          agent: AgentV2.ID.make("build"),
          assistantMessageID: SessionMessage.ID.make("msg_expire"),
          call: { type: "tool-call", id: "call_expire", name: "task", input: { prompt: "work", agent: "worker", timeout: 20 } },
        }),
      )
      expect(expired.wait).toBe("expired")
      expect(expired.cancelRequested).toBe(true)
      const later = outputOf(
        yield* materialized.settle({
          sessionID: parent.id,
          agent: AgentV2.ID.make("build"),
          assistantMessageID: SessionMessage.ID.make("msg_expire"),
          call: { type: "tool-call", id: "call_later", name: "task_wait", input: { id: expired.id, timeout: 20 } },
        }),
      )
      expect(later).toMatchObject({ id: expired.id, cancelRequested: true })
    }),
  )

  it.live("requests cancel when the sync wait is interrupted", () =>
    Effect.gen(function* () {
      streamGate = yield* Deferred.make<void>()
      streamStarted = yield* Deferred.make<void>()
      const { db } = yield* Database.Service
      yield* db
        .insert(ProjectTable)
        .values({ id: Project.ID.global, worktree: AbsolutePath.make("/project"), sandboxes: [] })
        .onConflictDoNothing()
        .run()
        .pipe(Effect.orDie)
      const agents = yield* AgentV2.Service
      yield* agents.transform((draft) => {
        draft.update(AgentV2.ID.make("build"), (agent) => {
          agent.mode = "primary"
          agent.permissions = [{ action: "delegation", resource: "*", effect: "allow" }, { action: "edit", resource: "*", effect: "allow" }]
        })
        draft.update(AgentV2.ID.make("worker"), (agent) => {
          agent.mode = "subagent"
          agent.permissions = [{ action: "edit", resource: "*", effect: "allow" }]
        })
      })
      const sessions = yield* SessionV2.Service
      const parent = yield* sessions.create({ location, agent: AgentV2.ID.make("build"), model: modelRef })
      yield* sessions.prompt({ sessionID: parent.id, prompt: Prompt.make({ text: "go" }), resume: false })
      const registry = yield* ToolRegistry.Service
      const materialized = yield* registry.materialize([{ action: "delegation", resource: "*", effect: "allow" }])
      const fiber = yield* Effect.forkScoped(
        materialized.settle({
          sessionID: parent.id,
          agent: AgentV2.ID.make("build"),
          assistantMessageID: SessionMessage.ID.make("msg_interrupt"),
          call: { type: "tool-call", id: "call_interrupt", name: "task", input: { prompt: "work", agent: "worker", timeout: 5_000 } },
        }),
      )
      yield* Deferred.await(streamStarted!)
      yield* Fiber.interrupt(fiber)
      const row = yield* db.select().from(SessionDelegationTable).get().pipe(Effect.orDie)
      expect(row?.cancel_requested_at).toEqual(expect.any(Number))
    }),
  )
})
