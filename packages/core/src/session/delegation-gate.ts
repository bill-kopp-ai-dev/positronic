import { Effect } from "effect"
import type { Permission } from "@opencode-ai/schema/permission"
import type { SessionSchema } from "./schema"

export type Rules = { readonly parent: Permission.Ruleset; readonly child: Permission.Ruleset; readonly location: Permission.Ruleset }

type Promote = (sessionID: SessionSchema.ID, rules: Rules) => Effect.Effect<boolean>
type Scope = (sessionID: SessionSchema.ID) => Effect.Effect<Permission.Ruleset | undefined>

let scopeImpl: Scope = () => Effect.succeed(undefined)

export const scope = (sessionID: SessionSchema.ID) => Effect.suspend(() => scopeImpl(sessionID))

type Tool = (input: {
  readonly sessionID: SessionSchema.ID
  readonly name: string
  readonly action: string
  readonly resource: string
  readonly declared: boolean
  readonly rules: Rules
}) => Effect.Effect<boolean>

let promoteImpl: Promote = () => Effect.succeed(true)
let toolImpl: Tool = () => Effect.succeed(true)

export const promote = (sessionID: SessionSchema.ID, rules: Rules) => Effect.suspend(() => promoteImpl(sessionID, rules))

export const tool = (input: Parameters<Tool>[0]) => Effect.suspend(() => toolImpl(input))

export const install = (gate: { readonly promote: Promote; readonly tool: Tool; readonly scope: Scope }) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      promoteImpl = gate.promote
      toolImpl = gate.tool
      scopeImpl = gate.scope
    }),
    () =>
      Effect.sync(() => {
        promoteImpl = () => Effect.succeed(true)
        toolImpl = () => Effect.succeed(true)
        scopeImpl = () => Effect.succeed(undefined)
      }),
  )

export * as DelegationGate from "./delegation-gate"
