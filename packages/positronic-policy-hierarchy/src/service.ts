import { Context, Effect, Layer } from "effect"
import { makeGlobalNode } from "@opencode-ai/core/effect/app-node"
import { Paths } from "@positronic/projects"
import { PolicyStore } from "./store"
import type { AuthorizeInput, Decision, Document, PolicyError, Rule } from "./schema"

export interface Interface {
  readonly authorize: (input: AuthorizeInput) => Effect.Effect<Decision, PolicyError>
  readonly setSessionRules: (sessionID: string, rules: readonly Rule[]) => Effect.Effect<void, PolicyError>
  readonly clearSessionRules: (sessionID: string) => Effect.Effect<void>
  readonly document: (input: { projectPath?: string; workspaceID?: string }) => Effect.Effect<{
    readonly global?: Document
    readonly project?: Document
    readonly workspace?: Document
  }, PolicyError>
}

export class Service extends Context.Service<Service, Interface>()("@positronic/PolicyHierarchy") {}

export const make = (paths: Paths.PositronicPaths): Interface => {
  const store = new PolicyStore({ home: paths.home })
  return {
    authorize: store.authorize.bind(store),
    setSessionRules: store.setSessionRules.bind(store),
    clearSessionRules: store.clearSessionRules.bind(store),
    document: store.document.bind(store),
  }
}

export const makeLayer = (paths: Paths.PositronicPaths): Layer.Layer<Service> => Layer.succeed(Service, make(paths))

export const layer = makeLayer(Paths.resolvePositronicPaths())

export const node = makeGlobalNode({
  service: Service,
  layer: layer as Layer.Layer<Service, never, never>,
  deps: [],
})

export * from "./paths"
export * from "./schema"
export * from "./store"
