import { expect, test } from "bun:test"
import { Context, Effect, Layer } from "effect"
import { Node } from "@opencode-ai/core/effect/app-node"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { makeGlobalNode, tags } from "../src/app-node"

class Counter extends Context.Service<Counter, { readonly value: number }>()("positronic/test/Counter") {}

test("adapter preserves the upstream factories, tags and composition", async () => {
  expect(makeGlobalNode).toBe(Node.makeGlobalNode)
  expect(tags).toBe(Node.tags)
  const node = makeGlobalNode({ service: Counter, layer: Layer.succeed(Counter, { value: 42 }), deps: [] })
  const layer = LayerNode.compile(node)
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const counter = yield* Counter
      return counter.value
    }).pipe(Effect.provide(layer)),
  )
  expect(result).toBe(42)
})
