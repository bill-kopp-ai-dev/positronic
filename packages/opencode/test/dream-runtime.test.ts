import { expect, test } from "bun:test"
import { Effect, Layer, Schema, Stream } from "effect"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { SessionProjector } from "@opencode-ai/core/session/projector"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { AppNodeBuilderV1 } from "../src/effect/app-node-builder-v1"
import { LLMEvent } from "@opencode-ai/llm"
import { Projects } from "@positronic/projects"
import { SkillWorkshop } from "@positronic/skill-workshop"
import { MemoryGraph } from "@positronic/memory-graphify"
import { Dream } from "../src/dream"
import { MemoryRuntime } from "../src/positronic/memory/runtime"
import { Config } from "../src/config/config"
import { Provider } from "../src/provider/provider"
import { LLM } from "../src/session/llm"
import { Session } from "../src/session/session"
import { SessionStatus } from "../src/session/status"
import { MessageID, PartID } from "../src/session/schema"
import { InstanceStore } from "../src/project/instance-store"
import { InstanceRef } from "../src/effect/instance-ref"
import { TestConfig } from "./fixture/config"
import { testEffect } from "./lib/effect"
import { memorySnapshot, seedLegacyMemory } from "./fixture/memory-legacy"
const model = Schema.decodeUnknownSync(Provider.Model)({
  id: "fixture",
  providerID: "fixture",
  api: { id: "fixture", npm: "@ai-sdk/openai-compatible", url: "http://localhost" },
  name: "fixture",
  capabilities: {
    temperature: false,
    reasoning: false,
    attachment: false,
    toolcall: false,
    input: { text: true, image: false, audio: false, video: false, pdf: false },
    output: { text: true, image: false, audio: false, video: false, pdf: false },
    interleaved: false,
  },
  cost: { input: 0, output: 0, cache: { read: 0, write: 0 } },
  limit: { context: 4096, output: 1024 },
  status: "active",
  options: {},
  headers: {},
  release_date: "2026-01-01",
}) as Provider.Model
for (const backend of ["graphify", "sqlite"] as const) {
  let calls = 0
  const config = TestConfig.layer({
    getGlobalStrict: () =>
      Effect.succeed({
        experimental: { positronic: { memory: { backend, dream: { enabled: false, min_session_age_minutes: 1 } } } },
      }),
  })
  const llm = Layer.mock(LLM.Service)({
    stream: (input) => {
      calls++
      expect(input.tools).toEqual({})
      return Stream.fromIterable([
        LLMEvent.textDelta({
          id: "fixture",
          text: JSON.stringify({
            summary: "API deploy cache corrected",
            entities: ["RuntimeAPI"],
            frictions: ["cache de deploy desatualizado"],
          }),
        }),
        LLMEvent.finish({ reason: "stop", usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 } }),
      ])
    },
  })
  const provider = Layer.mock(Provider.Service)({
    defaultModel: () => Effect.succeed({ providerID: model.providerID, modelID: model.id }),
    getSmallModel: () => Effect.succeed(model),
    getModel: () => Effect.succeed(model),
  })
  const layer = AppNodeBuilderV1.build(
    LayerNode.group([
      SessionProjector.node,
      FSUtil.node,
      Dream.node,
      MemoryRuntime.node,
      Projects.node,
      Session.node,
      SkillWorkshop.node,
      InstanceStore.node,
      SessionStatus.node,
    ]),
    [
      [Config.node, config],
      [Provider.node, provider],
      [LLM.node, llm],
    ],
  )
  const it = testEffect(layer)
  it.live(
    `${backend}: initialization preserves real sessions and old storage, starts no local coordinator and refuses local Dream`,
    () =>
      Effect.gen(function* () {
        const projects = yield* Projects.Service
        const instances = yield* InstanceStore.Service
        const sessions = yield* Session.Service
        const dream = yield* Dream.Service
        const workshop = yield* SkillWorkshop.Service
        const project = yield* projects.create({ name: `dream-runtime-${backend}-${crypto.randomUUID().slice(0, 8)}` })
        const local = yield* Effect.promise(() => seedLegacyMemory(project.projectRoot, backend))
        const before = yield* Effect.promise(() => memorySnapshot(local.root))
        const instance = yield* instances.load({ directory: project.projectRoot })
        const chats = yield* Effect.gen(function* () {
          const chats = []
          for (let i = 0; i < 2; i++) {
            const chat = yield* sessions.create({ title: `fixture ${i}` })
            const messageID = MessageID.ascending()
            yield* sessions.updateMessage({
              id: messageID,
              sessionID: chat.id,
              role: "user",
              time: { created: Date.now() - 7200000 },
              agent: "build",
              model: { providerID: model.providerID, modelID: model.id },
            })
            yield* sessions.updatePart({
              id: PartID.ascending(),
              sessionID: chat.id,
              messageID,
              type: "text",
              text: "API deploy cache stale fixture",
            })
            chats.push({ chat, messages: yield* sessions.messages({ sessionID: chat.id }) })
          }
          yield* dream.init()
          const requests: readonly Effect.Effect<unknown, MemoryGraph.MemoryGraphError>[] = [
            dream.status(),
            dream.navigatorStatus(),
            dream.run({ operator: true }),
            dream.submit({ operator: true }),
            dream.runs(project.projectKey),
            dream.setEnabled(false, "absent-v1"),
            dream.submitOperation({ action: "create", projectKey: project.projectKey, idempotencyKey: "old-create" }),
            dream.operation("old-operation", project.projectKey),
          ]
          for (const work of requests) {
            const result = yield* work.pipe(Effect.result)
            expect(result._tag).toBe("Failure")
            if (result._tag === "Failure") expect(result.failure.message).toContain("storage is retired")
          }
          return chats
        }).pipe(Effect.provideService(InstanceRef, instance))
        expect(calls).toBe(0)
        expect(yield* workshop.list({ agentID: "dream-system", status: "staged" })).toEqual([])
        yield* instances.dispose(instance)
        const reopened = yield* instances.load({ directory: project.projectRoot })
        yield* Effect.gen(function* () {
          yield* dream.init()
          for (const source of chats) {
            expect(yield* sessions.get(source.chat.id)).toMatchObject({ id: source.chat.id, title: source.chat.title })
            expect(yield* sessions.messages({ sessionID: source.chat.id })).toEqual(source.messages)
          }
        }).pipe(Effect.provideService(InstanceRef, reopened))
        expect(yield* Effect.promise(() => memorySnapshot(local.root))).toEqual(before)
        yield* instances.dispose(reopened)
      }),
    30000,
  )
}
