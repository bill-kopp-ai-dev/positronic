import { Context, Effect, Layer } from "effect"
import { makeGlobalNode } from "@opencode-ai/core/effect/app-node"
import { Paths } from "@positronic/projects"
import { PolicyStore } from "./store"
import type { AuthorizeInput, Decision, Document, PolicyError, Rule } from "./schema"

export interface Interface {
  /**
   * Resolves a permission request across inherited, persisted, session, and schedule-run policy.
   *
   * @capability experimental.positronic.policy.authorize
   * @invoker permission dispatcher
   * @input AuthorizeInput { permission, pattern, projectPath?, workspaceID?, sessionID?, callID?, inheritedRules?, scheduleRules? }
   * @output Decision
   * @example const decision = yield* policy.authorize({ permission: "bash", pattern: "git push origin main" })
   * @adr 0011
   */
  readonly authorize: (input: AuthorizeInput) => Effect.Effect<Decision, PolicyError>
  /**
   * Sets ephemeral allow or deny rules for one session.
   *
   * @capability experimental.positronic.policy.session.set-rules
   * @invoker operator, runtime
   * @input { sessionID: string, rules: readonly Rule[] }
   * @output void
   * @example yield* policy.setSessionRules("ses_123", [{ permission: "bash", pattern: "git status", action: "allow" }])
   * @adr 0011
   */
  readonly setSessionRules: (sessionID: string, rules: readonly Rule[]) => Effect.Effect<void, PolicyError>
  /**
   * Clears all ephemeral policy rules for one session.
   *
   * @capability experimental.positronic.policy.session.clear-rules
   * @invoker runtime
   * @input { sessionID: string }
   * @output void
   * @example yield* policy.clearSessionRules("ses_123")
   * @adr 0011
   */
  readonly clearSessionRules: (sessionID: string) => Effect.Effect<void>
  /**
   * Reads the effective persisted policy documents for the requested scopes.
   *
   * @capability experimental.positronic.policy.document
   * @invoker operator, runtime
   * @input { projectPath?: string, workspaceID?: string }
   * @output { global?: Document, project?: Document, workspace?: Document }
   * @example const documents = yield* policy.document({ projectPath: "/home/operator/Projects/demo" })
   * @adr 0011
   */
  readonly document: (input: { projectPath?: string; workspaceID?: string }) => Effect.Effect<{
    readonly global?: Document
    readonly project?: Document
    readonly workspace?: Document
  }, PolicyError>
  readonly trustedCatalog: (input: { projectPath: string; workspaceID?: string; reference: string; digest: string }) => Effect.Effect<boolean, PolicyError>
}

export class Service extends Context.Service<Service, Interface>()("@positronic/PolicyHierarchy") {}

export const make = (paths: Paths.PositronicPaths): Interface => {
  const store = new PolicyStore({ home: paths.home })
  return {
    authorize: store.authorize.bind(store),
    setSessionRules: store.setSessionRules.bind(store),
    clearSessionRules: store.clearSessionRules.bind(store),
    document: store.document.bind(store),
    trustedCatalog: store.trustedCatalog.bind(store),
  }
}

export const makeLayer = (paths: Paths.PositronicPaths): Layer.Layer<Service> => Layer.succeed(Service, make(paths))

export const layer: Layer.Layer<Service> = Layer.unwrap(
  Effect.sync(() => makeLayer(Paths.resolvePositronicPaths())),
)

export const node = makeGlobalNode({
  service: Service,
  layer: layer as Layer.Layer<Service, never, never>,
  deps: [],
})

export * from "./paths"
export * from "./schema"
export * from "./store"
