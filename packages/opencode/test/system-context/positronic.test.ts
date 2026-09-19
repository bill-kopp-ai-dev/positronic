import { describe, expect } from "bun:test"
import { Effect, Layer, Ref } from "effect"
import { AppNodeBuilder } from "@opencode-ai/core/effect/app-node-builder"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { SystemContext } from "@opencode-ai/core/system-context"
import { SystemContextExtension } from "@opencode-ai/core/system-context/extension"
import { SystemContextRegistry } from "@opencode-ai/core/system-context/registry"
import { GlobalAgent } from "@positronic/global-agent"
import { Projects } from "@positronic/projects"
import { PositronicSystemContext } from "../../src/system-context/positronic"
import { testEffect } from "../lib/effect"

const payload = Ref.makeUnsafe("<positronic_global_agent>original</positronic_global_agent>")
const nodes = LayerNode.group([SystemContextRegistry.node, SystemContextExtension.installNode])
const it = testEffect(
  AppNodeBuilder.build(nodes, [
    [
      GlobalAgent.node,
      Layer.mock(GlobalAgent.Service)({
        context: () => Ref.get(payload),
      }),
    ],
    [Projects.node, Layer.mock(Projects.Service)({})],
    [SystemContextExtension.node, PositronicSystemContext.node],
  ]),
)

describe("PositronicSystemContext", () => {
  it.effect("injects SOUL context into V2 and emits only its update after a reload", () =>
    Effect.gen(function* () {
      yield* Ref.set(payload, "<positronic_global_agent>original</positronic_global_agent>")
      const registry = yield* SystemContextRegistry.Service
      const initial = yield* SystemContext.initialize(yield* registry.load())

      expect(initial.baseline).toBe("<positronic_global_agent>original</positronic_global_agent>")
      yield* Ref.set(payload, "<positronic_global_agent>reloaded</positronic_global_agent>")
      expect(yield* SystemContext.reconcile(yield* registry.load(), initial.snapshot)).toMatchObject({
        _tag: "Updated",
        text: "The Positronic global identity context has changed:\n<positronic_global_agent>reloaded</positronic_global_agent>",
      })
    }),
  )
})
