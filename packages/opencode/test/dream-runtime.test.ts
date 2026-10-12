import { expect, test } from "bun:test"
import { Deferred, Effect, Layer, Schema, Stream } from "effect"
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
import { GraphOperations } from "../src/positronic/memory/graph-operations"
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
  let calls = 0,
    hang = false
  const ready = Effect.runSync(Deferred.make<void>())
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
      if (hang) return Stream.fromEffect(Deferred.succeed(ready, undefined).pipe(Effect.andThen(Effect.never)))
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
    `${backend}: real sessions consolidate to Memory and staged Workshop; instance disposal cancels worker`,
    () =>
      Effect.gen(function* () {
        const projects = yield* Projects.Service,
          instances = yield* InstanceStore.Service,
          sessions = yield* Session.Service,
          dream = yield* Dream.Service,
          memory = yield* MemoryGraph.Service,
          workshop = yield* SkillWorkshop.Service,
          status = yield* SessionStatus.Service
        const project = yield* projects.create({ name: `dream-runtime-${backend}-${crypto.randomUUID().slice(0, 8)}` })
        const instance = yield* instances.load({ directory: project.projectRoot })
        const work = Effect.gen(function* () {
          const chats = []
          for (let i = 0; i < 2; i++) {
            const chat = yield* sessions.create({ title: `fixture ${i}` })
            chats.push(chat)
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
            yield* sessions.setAgentModel({
              sessionID: chat.id,
              agent: "build",
              model: { providerID: model.providerID, id: model.id },
              time: Date.now() - 7200000,
            })
          }
          const initialStatus = yield* dream.status()
          expect(initialStatus.enabled).toBeTrue()
          expect(initialStatus.eligibility).toMatchObject({ pending: 2, state: "pending" })
          const disabled = yield* dream.setEnabled(false, initialStatus.settingsRevision!)
          expect(disabled.enabled).toBeFalse()
          expect((yield* dream.status()).enabled).toBeFalse()
          const policyPath = `${project.projectRoot}/.positronic/policy.json`
          yield* Effect.promise(() =>
            Bun.write(
              policyPath,
              JSON.stringify({
                trust: "full",
                default: "allow",
                rules: [{ permission: "memory_upsert", pattern: "*", action: "deny" }],
              }),
            ),
          )
          expect((yield* dream.run().pipe(Effect.result))._tag).toBe("Failure")
          expect(calls).toBe(0)
          yield* Effect.promise(() =>
            Bun.write(policyPath, JSON.stringify({ trust: "full", default: "allow", rules: [] })),
          )
          yield* Effect.promise(() =>
            Bun.write(
              policyPath,
              JSON.stringify({
                trust: "default",
                default: "allow",
                rules: [
                  { permission: "dream_run", pattern: "*", action: "ask" },
                  { permission: "memory_upsert", pattern: "*", action: "ask" },
                ],
              }),
            ),
          )
          expect((yield* dream.run().pipe(Effect.result))._tag).toBe("Failure")
          yield* status.set(chats[0].id, { type: "busy" })
          yield* dream.run({ operator: true })
          expect(calls).toBe(1)
          yield* Effect.promise(() =>
            Bun.write(policyPath, JSON.stringify({ trust: "full", default: "allow", rules: [] })),
          )
          yield* status.set(chats[0].id, { type: "idle" })
          const done = yield* dream.run()
          expect(done.sessionsConsolidated).toBe(2)
          expect(done.workshopSignals).toBe(1)
          expect(calls).toBe(2)
          const nodes = yield* memory.retrieve({ scope: "project", projectKey: project.projectKey })
          expect(nodes.filter((node) => node.kind === "observation")).toHaveLength(2)
          expect(
            nodes
              .filter((node) => node.kind === "observation")
              .every((node) => node.edges?.[0]?.relation === "mentions"),
          ).toBeTrue()
          expect(
            (yield* workshop.list({ agentID: "dream-system", status: "staged" })).some((item) =>
              item.name.includes("cache"),
            ),
          ).toBeTrue()
          const audit = yield* Effect.promise(() =>
            Bun.file(`${project.projectRoot}/.positronic/memory/audit.jsonl`).text(),
          )
          expect(audit).toContain('"invoker":"runtime"')
          expect(audit).not.toContain("API deploy cache corrected")
          yield* dream.run()
          const retiredForce = yield* dream.run({ force: true }).pipe(Effect.result)
          expect(retiredForce._tag).toBe("Failure")
          if (retiredForce._tag === "Failure") expect(retiredForce.failure.reason).toBe("invalid-input")
          expect(calls).toBe(2)
          yield* sessions.setAgentModel({
            sessionID: chats[0].id,
            agent: "build",
            model: { providerID: model.providerID, id: model.id },
            time: Date.now() - 3600000,
          })
          yield* dream.run()
          expect(calls).toBe(3)
          // A new revision enters a held analysis; disposing the actual instance must interrupt it.
          yield* sessions.setAgentModel({
            sessionID: chats[1].id,
            agent: "build",
            model: { providerID: model.providerID, id: model.id },
            time: Date.now() - 3600000,
          })
          hang = true
          // Ending the caller scope must leave the Navigator worker owned by the instance.
          const submitted = yield* Effect.scoped(
            dream.submitOperation({
              action: "update",
              projectKey: project.projectKey,
              idempotencyKey: `cancel-${backend}`,
            }),
          )
          yield* Deferred.await(ready).pipe(Effect.timeout(5000))
          yield* instances.dispose(instance)
          const authority = yield* MemoryRuntime.Storage
          const local = yield* authority.project(project.projectKey)
          const settings = yield* MemoryRuntime.Configuration
          expect((yield* new GraphOperations(local, settings.dream).get(submitted.operationID)).state).toBe("cancelled")
          expect(yield* Effect.promise(() => Bun.file(`${local.root}/.project.lock/owner.json`).exists())).toBeFalse()
        })
        yield* work.pipe(Effect.provideService(InstanceRef, instance))
      }),
    30000,
  )
}
