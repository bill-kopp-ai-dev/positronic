import { Context, Effect, Layer } from "effect"
import { makeGlobalNode } from "@positronic/runtime/app-node"
import { MemoryEvidence, MemoryGraph } from "@positronic/memory-graphify"
import { globalReference } from "@positronic/memory-graphify/presentation"
import { MemoryRuntime } from "./runtime"
import { MemoryContracts } from "./contracts"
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
   * @adr 0022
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
          const projectKey = yield* access.activeProject(actor)
          const scopes: MemoryEvidence.ViewFilter[] = [
            ...(actor.sessionID ? [{ sessionIDs: [actor.sessionID] }] : []),
            ...(projectKey ? [{ projectKeys: [projectKey] }] : []),
            { withoutProject: true },
            {},
          ]
          // One read answers every term of every scope: the graph is materialized once.
          const filters = scopes.flatMap((scope) =>
            terms.map((term) => ({ ...scope, text: term, limit: settings.recall.maxNodes })),
          )
          const pages = yield* access.match(filters, actor)
          const selected = new Map<string, MemoryContracts.Node>()
          for (let scope = 0; scope < scopes.length; scope++) {
            const nodes: MemoryContracts.Node[] = []
            for (let term = 0; term < terms.length; term++) nodes.push(...pages[scope * terms.length + term])
            const unique = [...new Map(nodes.map((node) => [node.id, node])).values()]
            unique.sort(
              (a, b) =>
                terms.filter((term) => MemoryGraph.lexical(b.content).includes(term)).length -
                  terms.filter((term) => MemoryGraph.lexical(a.content).includes(term)).length ||
                a.id.localeCompare(b.id),
            )
            for (const node of unique) {
              if (selected.has(node.id)) continue
              selected.set(node.id, node)
              if (selected.size >= settings.recall.maxNodes) break
            }
            if (selected.size >= settings.recall.maxNodes) break
          }
          return globalReference([...selected.values()], settings.recall.maxChars) || undefined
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
