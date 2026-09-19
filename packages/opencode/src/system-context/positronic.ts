export * as PositronicSystemContext from "./positronic"

import { Effect, Layer, Schema } from "effect"
import { makeGlobalNode } from "@opencode-ai/core/effect/app-node"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { SystemContext } from "@opencode-ai/core/system-context"
import { SystemContextExtension } from "@opencode-ai/core/system-context/extension"
import { GlobalAgent } from "@positronic/global-agent"
import { Projects } from "@positronic/projects"

const layer = Layer.effect(
  SystemContextExtension.Service,
  Effect.gen(function* () {
    const globalAgent = yield* GlobalAgent.Service
    const fs = yield* FSUtil.Service
    const projects = yield* Projects.Service
    return SystemContextExtension.Service.of({
      install: (registry) =>
        registry.register({
          key: SystemContext.Key.make("positronic/global-agent"),
          load: globalAgent.context().pipe(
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
        }),
    })
  }),
)

export const node = makeGlobalNode({
  service: SystemContextExtension.Service,
  layer,
  deps: [GlobalAgent.node, FSUtil.node, Projects.node],
})
