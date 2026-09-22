import { Context, Effect, Layer } from "effect"
import { makeGlobalNode } from "@opencode-ai/core/effect/app-node"
import { Paths } from "@positronic/projects"
import { mkdir } from "node:fs/promises"
import { resolve } from "node:path"
import { globalSkillsRoot } from "./paths"
import { WorkshopStore } from "./store"
import type {
  ApproveInput,
  ListInput,
  Proposal,
  ProposalReference,
  ProposalSummary,
  ProposeInput,
  RejectInput,
  WorkshopError,
} from "./schema"

export interface Interface {
  /**
   * Stages an agent-authored skill for operator review without publishing it.
   *
   * @capability experimental.positronic.skill.workshop.propose
   * @invoker agent-only
   * @input ProposeInput { agentID, name, content, description?, scope, projectPath?, operation?, acknowledgeGlobal? }
   * @output Proposal
   * @example const proposal = yield* workshop.propose({ agentID: "agent-1", name: "release-notes", content, scope: "global" })
   * @adr 0013
   */
  readonly propose: (input: ProposeInput) => Effect.Effect<Proposal, WorkshopError>
  /**
   * Lists staged, approved, and rejected proposal metadata with a derived Global Skill or Local Skill label. Use `inspect` to read skill content.
   *
   * @capability experimental.positronic.skill.workshop.list
   * @invoker operator-only
   * @input ListInput { agentID?, status? }
   * @output readonly ProposalSummary[]
   * @example const proposals = yield* workshop.list({ status: "staged" })
   * @adr 0013
   */
  readonly list: (input?: ListInput) => Effect.Effect<readonly ProposalSummary[], WorkshopError>
  /**
   * Reads one staged proposal, including its untrusted SKILL.md content.
   *
   * @capability experimental.positronic.skill.workshop.inspect
   * @invoker operator-only
   * @input ProposalReference { agentID, proposalID }
   * @output Proposal
   * @example const proposal = yield* workshop.inspect({ agentID: "agent-1", proposalID })
   * @adr 0013
   */
  readonly inspect: (input: ProposalReference) => Effect.Effect<Proposal, WorkshopError>
  /**
   * Atomically publishes a staged proposal to its approved global or project skill destination.
   *
   * The asymmetric `--i-understand-this-is-global` policy is enforced by
   * `assertGlobalMutationAcknowledged`: approvals that mutate a Global
   * Skill require `acknowledgeGlobal: true` or this call fails with
   * `WorkshopError({ reason: "forbidden-global-action" })`.
   *
   * @capability experimental.positronic.skill.workshop.approve
   * @invoker operator-only
   * @input ApproveInput { agentID, proposalID, note?, acknowledgeGlobal? }
   * @output Proposal
   * @example const proposal = yield* workshop.approve({ agentID: "agent-1", proposalID, acknowledgeGlobal: true })
   * @adr 0013
   */
  readonly approve: (input: ApproveInput) => Effect.Effect<Proposal, WorkshopError>
  /**
   * Records an operator rejection while preserving the staged material for inspection.
   *
   * @capability experimental.positronic.skill.workshop.reject
   * @invoker operator-only
   * @input RejectInput { agentID, proposalID, reason }
   * @output Proposal
   * @example const proposal = yield* workshop.reject({ agentID: "agent-1", proposalID, reason: "Needs narrower instructions." })
   * @adr 0013
   */
  readonly reject: (input: RejectInput) => Effect.Effect<Proposal, WorkshopError>
  readonly approvedDirectories: (projectPath: string) => Effect.Effect<readonly string[]>
}

export class Service extends Context.Service<Service, Interface>()("@positronic/SkillWorkshop") {}

export const make = (paths: Paths.PositronicPaths): Interface => {
  const store = new WorkshopStore({ home: paths.home })
  return {
    propose: store.propose.bind(store),
    list: store.list.bind(store),
    inspect: store.inspect.bind(store),
    approve: store.approve.bind(store),
    reject: store.reject.bind(store),
    approvedDirectories: (projectPath) =>
      store.listApproved().pipe(
        Effect.map((globalDirectories) => [...globalDirectories, resolve(projectPath, ".positronic", "skills")]),
      ),
  }
}

export const makeLayer = (paths: Paths.PositronicPaths): Layer.Layer<Service> =>
  Layer.effect(
    Service,
    Effect.tryPromise({
      try: () => mkdir(globalSkillsRoot(paths.home), { recursive: true, mode: 0o700 }),
      catch: (cause) => cause,
    }).pipe(Effect.orDie, Effect.as(make(paths))),
  )

export const layer = makeLayer(Paths.resolvePositronicPaths())

export const node = makeGlobalNode({
  service: Service,
  layer: layer as Layer.Layer<Service, never, never>,
  deps: [],
})

export * from "./paths"
export * from "./schema"
export * from "./store"
export * as Manage from "./manage"
