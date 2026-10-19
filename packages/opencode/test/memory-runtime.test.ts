import { expect, test } from "bun:test"
import { Effect, Layer } from "effect"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { LayerNode } from "@positronic/runtime/layer-node"
import { Projects } from "@positronic/projects"
import { MemoryGraph } from "@positronic/memory-graphify"
import { Config } from "../src/config/config"
import { MemoryRuntime } from "../src/positronic/memory/runtime"
import { TestConfig } from "./fixture/config"

test("global startup config wins over project config and freezes backend until disposal", async () => {
  let backend: "sqlite" | "graphify" = "sqlite"
  const config = TestConfig.layer({
    get: () => Effect.die("project config must not resolve Memory"),
    getGlobalStrict: () =>
      Effect.succeed({ experimental: { positronic: { memory: { backend, dream: { enabled: false } } } } }),
  })
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const settings = yield* MemoryRuntime.Configuration
        expect(settings.backend).toBe("sqlite")
        expect(settings.recall.enabled).toBeFalse()
        const authority = yield* MemoryRuntime.Storage
        const global = yield* authority.global()
        expect(global.backend).toBe("sqlite")
        backend = "graphify"
        expect((yield* MemoryRuntime.Configuration).backend).toBe("sqlite")
        expect((yield* authority.global()).backend).toBe("sqlite")
      }).pipe(
        Effect.provide(
          MemoryRuntime.layer.pipe(
            Layer.provide([config, Layer.mock(Projects.Service)({}), LayerNode.compile(FSUtil.node)]),
          ),
        ),
      ),
    ),
  )
})
test("invalid global config disables Memory without silently falling back to a writable backend", async () => {
  const invalid = Layer.mock(Config.Service)({
    getGlobalStrict: () => Effect.fail(new Error("invalid global configuration fixture")),
  })
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const settings = yield* MemoryRuntime.Configuration
        expect(settings.diagnostic).toContain("invalid global configuration")
        const memory = yield* MemoryGraph.Service
        const authority = yield* MemoryRuntime.Storage
        expect((yield* authority.global().pipe(Effect.result))._tag).toBe("Failure")
        expect((yield* memory.query({ scope: "global" }).pipe(Effect.result))._tag).toBe("Failure")
      }).pipe(
        Effect.provide(
          MemoryRuntime.layer.pipe(
            Layer.provide([invalid, Layer.mock(Projects.Service)({}), LayerNode.compile(FSUtil.node)]),
          ),
        ),
      ),
    ),
  )
})
