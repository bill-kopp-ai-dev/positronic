import { Context, Effect, Layer } from "effect"
import { makeGlobalNode } from "@opencode-ai/core/effect/app-node"
import { MemoryGraph } from "@positronic/memory-graphify"
import { reference } from "@positronic/memory-graphify/presentation"
import { MemoryRuntime } from "./runtime"
import { MemoryAccess, type Actor } from "./access"
const stop = new Set(
  "the and this that with from what which have about please could would should can how for uma para como isso esse essa quero sobre por que com dos das qual voce voce me mostre usar foi tem nao memory memoria".split(
    " ",
  ),
)
export interface Interface {
  /**
   * Adds bounded lexical reference data to the current provider turn when globally enabled; failure omits recall.
   * @capability experimental.positronic.memory.recall
   * @invoker runtime
   * @input Actor, latest user text
   * @output string | undefined (ephemeral untrusted_memory)
   * @example yield* recall.load(actor, latestUserText)
   * @adr 0021
   */
  readonly load: (actor: Actor, text: string) => Effect.Effect<string | undefined>
}
export class Service extends Context.Service<Service, Interface>()("@positronic/MemoryRecall") {}
export const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const access = yield* MemoryAccess.Service
    const settings = yield* MemoryRuntime.Configuration
    return Service.of({
      load: (actor, text) => {
        if (!settings.recall.enabled || settings.diagnostic) return Effect.succeed(undefined)
        const work = Effect.gen(function* () {
          const terms = [
            ...new Set(MemoryGraph.lexical(text.slice(-8000)).filter((term) => term.length > 2 && !stop.has(term))),
          ].slice(-8)
          if (!terms.length) return undefined
          const scopes = ["session", "project", "global"] as const
          const selected: MemoryGraph.MemoryNode[] = []
          for (const scope of scopes) {
            const context = yield* access.context(actor, scope).pipe(Effect.catch(() => Effect.succeed(undefined)))
            if (!context) continue
            const nodes: MemoryGraph.MemoryNode[] = []
            for (const term of terms) {
              const page = yield* access
                .query({ ...context, text: term, limit: settings.recall.maxNodes }, actor)
                .pipe(Effect.catch(() => Effect.succeed(undefined)))
              if (page) nodes.push(...page.items.map((item) => ({ ...item.node, revision: item.revision })))
            }
            const unique = [
              ...new Map(nodes.map((node) => [MemoryGraph.identity(MemoryGraph.ref(node)), node])).values(),
            ]
            unique.sort(
              (a, b) =>
                terms.filter((term) => MemoryGraph.lexical(b.content).includes(term)).length -
                  terms.filter((term) => MemoryGraph.lexical(a.content).includes(term)).length ||
                MemoryGraph.order(a, b),
            )
            selected.push(...unique.slice(0, Math.max(0, settings.recall.maxNodes - selected.length)))
            if (selected.length >= settings.recall.maxNodes) break
          }
          return reference(selected, settings.recall.maxChars) || undefined
        })
        return work.pipe(
          Effect.timeout(settings.recall.timeout),
          Effect.catchCause(() =>
            Effect.logWarning("Memory recall unavailable", { sessionID: actor.sessionID }).pipe(Effect.as(undefined)),
          ),
        )
      },
    })
  }),
)
export const node = makeGlobalNode({ service: Service, layer, deps: [MemoryAccess.node, MemoryRuntime.node] })
export * as MemoryRecall from "./recall"
