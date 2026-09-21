import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, Layer, Ref } from "effect"
import { AppNodeBuilder } from "@opencode-ai/core/effect/app-node-builder"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { SystemContext } from "@opencode-ai/core/system-context"
import { SystemContextExtension } from "@opencode-ai/core/system-context/extension"
import { SystemContextRegistry } from "@opencode-ai/core/system-context/registry"
import { GlobalAgent } from "@positronic/global-agent"
import { Paths, Projects } from "@positronic/projects"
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
  test("V2 injeta persistencia real sem projeto e publica hot reload", async () => {
    const home = await mkdtemp(join(tmpdir(), "positronic-global-context-"))
    try {
      const paths = Paths.resolvePositronicPaths({ HOME: home })
      await mkdir(join(paths.home, "identity"), { recursive: true })
      await mkdir(join(paths.home, "journals", "global"), { recursive: true })
      await writeFile(join(paths.home, "AGENTS.md"), "REGRAS_GLOBAIS")
      await writeFile(join(paths.home, "identity", "SOUL.md"), "IDENTIDADE_GLOBAL")
      await writeFile(join(paths.home, "identity", "USER.md"), "PREFERENCIAS_GLOBAIS")
      const journal = join(paths.home, "journals", "global", "JOURNAL.md")
      await writeFile(journal, "HISTORICO_ORIGINAL")
      const layer = AppNodeBuilder.build(nodes, [
        [GlobalAgent.node, GlobalAgent.makeLayer(paths)],
        [Projects.node, Projects.makeLayer(paths)],
        [SystemContextExtension.node, PositronicSystemContext.node],
      ])
      await Effect.runPromise(
        Effect.gen(function* () {
          const registry = yield* SystemContextRegistry.Service
          const initial = yield* SystemContext.initialize(yield* registry.load())
          expect(initial.baseline).toContain("REGRAS_GLOBAIS")
          expect(initial.baseline).toContain("IDENTIDADE_GLOBAL")
          expect(initial.baseline).toContain("PREFERENCIAS_GLOBAIS")
          expect(initial.baseline).toContain("HISTORICO_ORIGINAL")
          expect(initial.baseline).toContain("<positronic_active_project>none</positronic_active_project>")
          yield* Effect.promise(() => writeFile(journal, "HISTORICO_ATUALIZADO"))
          const update = yield* SystemContext.reconcile(yield* registry.load(), initial.snapshot)
          expect(update._tag).toBe("Updated")
          if (update._tag === "Updated") {
            expect(update.text).toContain("HISTORICO_ATUALIZADO")
            expect(update.text).not.toContain("HISTORICO_ORIGINAL")
          }
        }).pipe(Effect.provide(layer)),
      )
    } finally {
      await rm(home, { recursive: true, force: true })
    }
  })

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
