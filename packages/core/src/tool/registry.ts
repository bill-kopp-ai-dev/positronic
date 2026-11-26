export * as ToolRegistry from "./registry"

import { ToolOutput, type ToolCall, type ToolDefinition, type ToolResultValue } from "@opencode-ai/llm"
import { Context, Effect, Layer, Scope } from "effect"
import { AgentV2 } from "../agent"
import { PermissionV2 } from "../permission"
import { SessionMessage } from "../session/message"
import { SessionSchema } from "../session/schema"
import { SessionStore } from "../session/store"
import { ToolOutputStore } from "../tool-output-store"
import { Wildcard } from "../util/wildcard"
import { ApplicationTools } from "./application-tools"
import { declaredPermission, definition, permission, settle, validateName, type AnyTool, type RegistrationError } from "./tool"
import { ToolRegistrationExtension } from "./registration-extension"
import { Tools } from "./tools"
import { makeLocationNode } from "../effect/app-node"
import { SessionExecutionOrigin } from "../session/execution-origin"
import { DelegationGate } from "../session/delegation-gate"

export type ExecuteInput = {
  readonly sessionID: SessionSchema.ID
  readonly agent: AgentV2.ID
  readonly assistantMessageID: SessionMessage.ID
  readonly call: ToolCall
}

export interface Interface {
  readonly materialize: (
    permissions?: PermissionV2.Ruleset,
    options?: { readonly verifiableOnly?: boolean },
  ) => Effect.Effect<Materialization>
  /** Internal registration capability exposed publicly only through Tools.Service. */
  readonly register: (
    tools: Readonly<Record<string, AnyTool>>,
    options?: { readonly exclusive?: boolean },
  ) => Effect.Effect<void, RegistrationError, Scope.Scope>
}

export interface Materialization {
  readonly definitions: ReadonlyArray<ToolDefinition>
  readonly settle: (input: ExecuteInput) => Effect.Effect<Settlement, ToolOutputStore.Error>
}

export interface Settlement {
  readonly result: ToolResultValue
  readonly output?: ToolOutput
  readonly outputPaths?: ReadonlyArray<string>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/v2/ToolRegistry") {}

const registryLayer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const applications = yield* ApplicationTools.Service
    const resources = yield* ToolOutputStore.Service
    const sessions = yield* SessionStore.Service
    const agents = yield* AgentV2.Service
    type Registration = { readonly identity: object; readonly tool: AnyTool }
    const local = new Map<string, Array<{ readonly token: object; readonly registration: Registration }>>()

    const settleWith = Effect.fn("ToolRegistry.settle")(function* (input: ExecuteInput, advertised?: object) {
      const registration =
        local.get(input.call.name)?.at(-1)?.registration ?? applications.entries().get(input.call.name)
      if (!registration)
        return {
          result: {
            type: "error" as const,
            value: advertised ? `Stale tool call: ${input.call.name}` : `Unknown tool: ${input.call.name}`,
          },
        }
      if (advertised && registration.identity !== advertised)
        return { result: { type: "error" as const, value: `Stale tool call: ${input.call.name}` } }
      const action = permission(registration.tool, input.call.name)
      const resource =
        input.call.input && typeof input.call.input === "object" && "path" in input.call.input
          ? String(input.call.input.path)
          : "*"
      const child = yield* agents.get(input.agent).pipe(Effect.option)
      const session = yield* sessions.get(input.sessionID)
      const parent = session?.parentID
        ? yield* sessions.get(session.parentID)
        : undefined
      const parentAgent = parent?.agent
        ? yield* agents.get(parent.agent).pipe(Effect.option)
        : undefined
      const permitted = yield* DelegationGate.tool({
        sessionID: input.sessionID,
        name: input.call.name,
        action,
        resource,
        declared: declaredPermission(registration.tool) !== undefined,
        rules: {
          parent: parentAgent?._tag === "Some" && parentAgent.value ? parentAgent.value.permissions : [],
          child: child._tag === "Some" && child.value ? child.value.permissions : [],
          location: [],
        },
      })
      if (!permitted)
        return { result: { type: "error" as const, value: `Tool is outside delegated authority: ${input.call.name}` } }
      const origin = yield* SessionExecutionOrigin.Current
      if (origin?.ambiguous) return { result: { type: "error" as const, value: "Ambiguous execution origin" } }
      if (origin)
        yield* origin.tool({
          phase: "started",
          sessionID: input.sessionID,
          assistantMessageID: input.assistantMessageID,
          callID: input.call.id,
          toolName: input.call.name,
        })
      const pending = yield* settle(registration.tool, input.call, {
        sessionID: input.sessionID,
        agent: input.agent,
        assistantMessageID: input.assistantMessageID,
        toolCallID: input.call.id,
      }).pipe(
        Effect.map((output) => ({ output })),
        Effect.catchTag("LLM.ToolFailure", (failure) =>
          Effect.succeed({ result: { type: "error" as const, value: failure.message } }),
        ),
        Effect.ensuring(origin
          ? origin.tool({
              phase: "settled",
              sessionID: input.sessionID,
              assistantMessageID: input.assistantMessageID,
              callID: input.call.id,
              toolName: input.call.name,
            })
          : Effect.void),
      )
      if ("result" in pending) return pending
      const output = pending.output
      const bounded = yield* resources.bound({ sessionID: input.sessionID, toolCallID: input.call.id, output })
      const toolResult =
        output.error === undefined
          ? ToolOutput.toResultValue(bounded.output)
          : { type: "error" as const, value: output.error }
      const result = bounded.outputPaths.length > 0
        ? { result: toolResult, output: bounded.output, outputPaths: bounded.outputPaths }
        : { result: toolResult, output: bounded.output }
      return result
    })

    const placement = {}
    const register: Interface["register"] = Effect.fn("ToolRegistry.register")(function* (tools, options) {
      const entries = Object.entries(tools)
      if (entries.length === 0) return
      yield* Effect.forEach(entries, ([name]) => validateName(name), { discard: true })
      yield* Effect.uninterruptible(
        Effect.gen(function* () {
          yield* applications.reserve(
            entries.map(([name]) => name),
            placement,
            options?.exclusive,
          )
          const token = {}
          for (const [name, tool] of entries)
            local.set(name, [...(local.get(name) ?? []), { token, registration: { identity: {}, tool } }])
          yield* Effect.addFinalizer(() =>
            Effect.sync(() => {
              for (const [name] of entries) {
                const registrations = local.get(name)?.filter((registration) => registration.token !== token) ?? []
                if (registrations.length > 0) local.set(name, registrations)
                else local.delete(name)
              }
            }),
          )
        }),
      )
    })
    const extension = yield* ToolRegistrationExtension.Service
    const refresh = yield* extension.install({ register })
    return Service.of({
      register,
      materialize: Effect.fn("ToolRegistry.materialize")(function* (permissions = [], options) {
        yield* refresh
        const registrations = new Map(applications.entries())
        for (const [name, entries] of local) {
          const registration = entries.at(-1)?.registration
          if (registration) registrations.set(name, registration)
        }
        for (const [name, registration] of registrations) {
          if (options?.verifiableOnly && declaredPermission(registration.tool) === undefined) {
            registrations.delete(name)
            continue
          }
          if (whollyDisabled(permission(registration.tool, name), permissions)) registrations.delete(name)
        }
        return {
          definitions: Array.from(registrations, ([name, registration]) => definition(name, registration.tool)),
          settle: (input) => {
            const registration = registrations.get(input.call.name)
            if (registration) return settleWith(input, registration.identity)
            return Effect.succeed({ result: { type: "error", value: `Unknown tool: ${input.call.name}` } })
          },
        }
      }),
    })
  }),
)

const layer = Layer.effect(
  Tools.Service,
  Service.use((registry) => Effect.succeed(Tools.Service.of({ register: registry.register }))),
).pipe(Layer.provideMerge(registryLayer))

function whollyDisabled(action: string, rules: PermissionV2.Ruleset) {
  const rule = rules.findLast((rule) => Wildcard.match(action, rule.action))
  return rule?.resource === "*" && rule.effect === "deny"
}

export const node = makeLocationNode({
  service: Service,
  layer,
  deps: [ApplicationTools.node, ToolOutputStore.node, ToolRegistrationExtension.node, SessionStore.node, AgentV2.node],
})

export const toolsNode = makeLocationNode({
  service: Tools.Service,
  layer,
  deps: [ApplicationTools.node, ToolOutputStore.node, ToolRegistrationExtension.node, SessionStore.node, AgentV2.node],
})
