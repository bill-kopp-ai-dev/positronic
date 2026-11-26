import { JournalAccess } from "../../src/positronic/journal/access"
import { MemoryRecall } from "../../src/positronic/memory/recall"
import { Note } from "@positronic/journal"
import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, Layer, Ref } from "effect"
import { AppNodeBuilder } from "@positronic/opencode-core/effect/app-node-builder"
import { LayerNode } from "@positronic/runtime/layer-node"
import { SystemContextExtension } from "@positronic/opencode-core/system-context/extension"
import { SystemContextRegistry } from "@positronic/opencode-core/system-context/registry"
import { Goal } from "@positronic/goal"
import { GlobalAgent } from "@positronic/global-agent"
import { Paths, Projects } from "@positronic/projects"
import { PositronicSystemContext } from "../../src/system-context/positronic"
import { testEffect } from "../lib/effect"

const payload = Ref.makeUnsafe("<positronic_global_agent>original</positronic_global_agent>")
// Harness regression isolates unrelated Journal/Memory placement services.
const contextDependencies = [
  [Goal.node, Layer.mock(Goal.Service)({ context: () => Effect.succeed(undefined) })],
  [MemoryRecall.node, Layer.mock(MemoryRecall.Service)({ load: () => Effect.succeed(undefined) })],
  [
    JournalAccess.node,
    Layer.mock(JournalAccess.Service)({ noteList: () => Effect.fail(Note.fail("forbidden", "test-no-authority")) }),
  ],
] as const
const nodes = LayerNode.group([SystemContextRegistry.node, SystemContextExtension.installNode])
const it = testEffect(
  AppNodeBuilder.build(nodes, [
    ...contextDependencies,
    [
      GlobalAgent.node,
      Layer.mock(GlobalAgent.Service)({
        context: () => Ref.get(payload),
      }),
    ],
    [Projects.node, Layer.mock(Projects.Service)({ withSession: (_input, effect) => effect })],
    [SystemContextExtension.node, PositronicSystemContext.node],
  ]),
)

describe("PositronicSystemContext", () => {
  test("V2 rele identidade por turno sem consumir legado ou conceder autoridade implicita", async () => {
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
        ...contextDependencies,
        [GlobalAgent.node, GlobalAgent.makeLayer(paths)],
        [Projects.node, Projects.makeLayer(paths)],
        [SystemContextExtension.node, PositronicSystemContext.node],
      ])
      await Effect.runPromise(
        Effect.gen(function* () {
          const registry = yield* SystemContextRegistry.Service
          const input = { sessionID: "ses_missing", directory: home, text: "", permissions: [] }
          const initial = (yield* registry.loadTurn(input)).join("\n")
          expect(initial).toContain("REGRAS_GLOBAIS")
          expect(initial).toContain("IDENTIDADE_GLOBAL")
          expect(initial).toContain("PREFERENCIAS_GLOBAIS")
          expect(initial).not.toContain("HISTORICO_ORIGINAL")
          expect(initial).toContain("<positronic_active_project>none</positronic_active_project>")
          const agent = GlobalAgent.make(paths)
          for (const id of ["agents", "soul", "user"] as const) {
            const original = yield* agent.readHarnessDocument(id)
            yield* agent.writeHarnessDocument(id, { content: `${id}_ATUALIZADO`, expectedRevision: original.revision })
          }
          const updated = (yield* registry.loadTurn(input)).join("\n")
          expect(updated).toContain("soul_ATUALIZADO")
          expect(updated).toContain("agents_ATUALIZADO")
          expect(updated).toContain("user_ATUALIZADO")
          expect(updated).not.toContain("IDENTIDADE_GLOBAL")
        }).pipe(Effect.provide(layer)),
      )
    } finally {
      await rm(home, { recursive: true, force: true })
    }
  })

  it.effect("reloads global context per session turn instead of caching an unscoped journal", () =>
    Effect.gen(function* () {
      const registry = yield* SystemContextRegistry.Service
      const input = { sessionID: "ses_missing", directory: "/tmp", text: "", permissions: [] }
      yield* Ref.set(payload, "<positronic_global_agent>original</positronic_global_agent>")
      expect((yield* registry.loadTurn(input)).join("\n")).toContain(
        "<positronic_global_agent>original</positronic_global_agent>",
      )
      yield* Ref.set(payload, "<positronic_global_agent>reloaded</positronic_global_agent>")
      expect((yield* registry.loadTurn(input)).join("\n")).toContain(
        "<positronic_global_agent>reloaded</positronic_global_agent>",
      )
    }),
  )
})
