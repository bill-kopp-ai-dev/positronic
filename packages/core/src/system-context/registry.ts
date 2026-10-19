export * as SystemContextRegistry from "./registry"

import { Context, Effect, Layer, Ref, Scope } from "effect"
import { SystemContext } from "./index"
import { makeLocationNode } from "../effect/app-node"

export interface Entry {
  readonly key: SystemContext.Key
  readonly load: Effect.Effect<SystemContext.SystemContext>
}

export interface TurnInput {
  readonly sessionID: string
  readonly directory: string
  readonly text: string
  readonly permissions: readonly {
    readonly action: string
    readonly resource: string
    readonly effect: "allow" | "deny" | "ask"
  }[]
}
export interface TurnEntry {
  readonly key: SystemContext.Key
  readonly load: (input: TurnInput) => Effect.Effect<string | undefined>
}
export interface ActivityInput {
  readonly sessionID: string
  readonly active: boolean
}
export interface ActivityEntry {
  readonly key: SystemContext.Key
  readonly set: (input: ActivityInput) => Effect.Effect<void>
}
export interface Interface {
  readonly registerActivity: (entry: ActivityEntry) => Effect.Effect<void, never, Scope.Scope>
  readonly setActivity: (input: ActivityInput) => Effect.Effect<void>
  readonly registerTurn: (entry: TurnEntry) => Effect.Effect<void, never, Scope.Scope>
  readonly loadTurn: (input: TurnInput) => Effect.Effect<readonly string[]>
  readonly register: (entry: Entry) => Effect.Effect<void, never, Scope.Scope>
  readonly load: () => Effect.Effect<SystemContext.SystemContext>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/v2/SystemContextRegistry") {}

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const entries = yield* Ref.make<ReadonlyArray<Entry>>([])

    const activityEntries = yield* Ref.make<readonly ActivityEntry[]>([])
    const turnEntries = yield* Ref.make<ReadonlyArray<TurnEntry>>([])
    return Service.of({
      registerActivity: (entry) =>
        Effect.acquireRelease(
          Ref.update(activityEntries, (items) => [...items, entry]),
          () => Ref.update(activityEntries, (items) => items.filter((item) => item !== entry)),
        ),
      setActivity: (input) =>
        Ref.get(activityEntries).pipe(
          Effect.flatMap((items) => Effect.forEach(items, (item) => item.set(input), { discard: true })),
        ),
      registerTurn: (entry) =>
        Effect.acquireRelease(
          Ref.modify(turnEntries, (current) =>
            current.some((item) => item.key === entry.key) ? [false, current] : [true, [...current, entry]],
          ).pipe(
            Effect.flatMap((added) =>
              added ? Effect.void : Effect.die(`Duplicate turn context entry key: ${entry.key}`),
            ),
          ),
          () => Ref.update(turnEntries, (current) => current.filter((item) => item !== entry)),
        ),
      loadTurn: (input) =>
        Ref.get(turnEntries).pipe(
          Effect.flatMap((entries) =>
            Effect.forEach(
              entries.toSorted((a, b) => a.key.localeCompare(b.key)),
              (entry) => entry.load(input),
            ),
          ),
          Effect.map((items) => items.filter((item): item is string => !!item)),
        ),
      register: Effect.fn("SystemContextRegistry.register")(function* (entry) {
        yield* Effect.acquireRelease(
          Ref.modify(entries, (current) => {
            if (current.some((item) => item.key === entry.key)) return [false, current]
            return [true, [...current, entry]]
          }).pipe(
            Effect.flatMap((added) =>
              added ? Effect.void : Effect.die(`Duplicate system context entry key: ${entry.key}`),
            ),
            Effect.as(entry),
          ),
          (entry) => Ref.update(entries, (current) => current.filter((item) => item !== entry)),
        )
      }),
      load: Effect.fn("SystemContextRegistry.load")(function* () {
        const current = (yield* Ref.get(entries)).toSorted((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
        return SystemContext.combine(
          yield* Effect.forEach(current, (entry) => entry.load, { concurrency: "unbounded" }),
        )
      }),
    })
  }),
)

export const node = makeLocationNode({ service: Service, layer, deps: [] })
