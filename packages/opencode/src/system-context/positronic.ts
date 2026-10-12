import { setActivity } from "@/positronic/memory/activity"
import { MemoryRecall } from "@/positronic/memory/recall"
export * as PositronicSystemContext from "./positronic"

import { Effect, Layer, Schema } from "effect"
import { makeGlobalNode } from "@opencode-ai/core/effect/app-node"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { SystemContext } from "@opencode-ai/core/system-context"
import { SystemContextExtension } from "@opencode-ai/core/system-context/extension"
import { GlobalAgent } from "@positronic/global-agent"
import { Paths, Projects } from "@positronic/projects"
import { InstanceRef } from "@/effect/instance-ref"

const layer = Layer.effect(
  SystemContextExtension.Service,
  Effect.gen(function* () {
    const recall = yield* MemoryRecall.Service
    const globalAgent = yield* GlobalAgent.Service
    const fs = yield* FSUtil.Service
    const projects = yield* Projects.Service
    return SystemContextExtension.Service.of({
      install: (registry) =>
        Effect.gen(function* () {
          yield* registry.registerActivity({
            key: SystemContext.Key.make("positronic/session-activity"),
            set: (input) => setActivity(input.sessionID, input.active).pipe(Effect.orDie),
          })
          yield* registry.registerTurn({
            key: SystemContext.Key.make("positronic/memory-recall"),
            load: (input) =>
              recall.load(
                {
                  invoker: "agent",
                  sessionID: input.sessionID,
                  directory: input.directory,
                  inheritedRules: input.permissions.map((rule) => ({
                    permission: rule.action,
                    pattern: rule.resource,
                    action: rule.effect,
                  })),
                },
                input.text,
              ),
          })
          yield* registry.register({
            key: SystemContext.Key.make("positronic/global-agent"),
            load: Effect.serviceOption(InstanceRef).pipe(
              Effect.map((value) => (value._tag === "Some" ? value.value : undefined)),
              Effect.flatMap((instance) =>
                globalAgent.context(
                  !instance || instance.directory === Paths.resolvePositronicPaths().home
                    ? { scope: "global" }
                    : undefined,
                ),
              ),
              Effect.provideService(FSUtil.Service, fs),
              Effect.provideService(Projects.Service, projects),
              Effect.map((payload) =>
                SystemContext.make({
                  key: SystemContext.Key.make("positronic/global-agent"),
                  codec: Schema.toCodecJson(Schema.String),
                  load: Effect.succeed(payload),
                  baseline: (value) => value,
                  update: (_previous, value) => `The Positronic global identity context has changed:\n${value}`,
                }),
              ),
            ),
          })
        }),
    })
  }),
)

export const node = makeGlobalNode({
  service: SystemContextExtension.Service,
  layer,
  deps: [MemoryRecall.node, GlobalAgent.node, FSUtil.node, Projects.node],
})
