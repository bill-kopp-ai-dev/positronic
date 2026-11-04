export * as ApplicationTools from "./application-tools"

import { Context, Effect, Layer, Scope } from "effect"
import { Tool } from "./tool"
import { makeGlobalNode } from "../effect/app-node"

export interface Entry {
  readonly identity: object
  readonly tool: Tool.AnyTool
}

export interface Interface {
  readonly register: (
    tools: Readonly<Record<string, Tool.AnyTool>>,
  ) => Effect.Effect<void, Tool.RegistrationError, Scope.Scope>
  readonly entries: () => ReadonlyMap<string, Entry>
  readonly reserve: (
    names: readonly string[],
    placement: object,
    exclusive?: boolean,
  ) => Effect.Effect<void, Tool.RegistrationError, Scope.Scope>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/ApplicationTools") {}

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const registrations = new Map<string, Entry[]>()
    const reservations = new Map<string, { placement: object; exclusive: boolean }[]>()
    return Service.of({
      entries: () => new Map(Array.from(registrations, ([name, entries]) => [name, entries.at(-1)!])),
      reserve: (names, placement, exclusive = false) =>
        Effect.uninterruptible(
          Effect.gen(function* () {
            for (const name of names) {
              const entries = reservations.get(name) ?? []
              if (
                (exclusive && registrations.has(name)) ||
                entries.some((entry) => entry.placement === placement && (exclusive || entry.exclusive))
              )
                return yield* new Tool.RegistrationError({ name, message: `Tool name is reserved: ${name}` })
            }
            const reservation = { placement, exclusive }
            for (const name of names) reservations.set(name, [...(reservations.get(name) ?? []), reservation])
            yield* Effect.addFinalizer(() =>
              Effect.sync(() => {
                for (const name of names) {
                  const remaining = reservations.get(name)?.filter((entry) => entry !== reservation) ?? []
                  if (remaining.length) reservations.set(name, remaining)
                  else reservations.delete(name)
                }
              }),
            )
          }),
        ),
      register: (tools) =>
        Effect.uninterruptible(
          Effect.gen(function* () {
            const entries = Object.entries(tools)
            yield* Effect.forEach(entries, ([name]) => Tool.validateName(name), { discard: true })
            // Check every reservation after validation yields, then commit without yielding.
            for (const [name] of entries) {
              if (reservations.get(name)?.some((entry) => entry.exclusive))
                return yield* new Tool.RegistrationError({ name, message: `Tool name is reserved: ${name}` })
            }
            const added = entries.map(([name, tool]) => [name, { identity: {}, tool }] as const)
            for (const [name, entry] of added) registrations.set(name, [...(registrations.get(name) ?? []), entry])
            yield* Effect.addFinalizer(() =>
              Effect.sync(() => {
                for (const [name, entry] of added) {
                  const remaining = registrations.get(name)?.filter((item) => item !== entry) ?? []
                  if (remaining.length) registrations.set(name, remaining)
                  else registrations.delete(name)
                }
              }),
            )
          }),
        ),
    })
  }),
)

export const node = makeGlobalNode({ service: Service, layer, deps: [] })
