import { Effect, Schema } from "effect"
import { DeploymentSchema } from "@positronic/mcp-docker/deployment-schema"
import { RuntimeAccess } from "@/positronic/runtime/access"
import { RuntimeContracts } from "@/positronic/runtime/contracts"
import { Agent } from "@/agent/agent"
import { Session } from "@/session/session"
import { InstanceState } from "@/effect/instance-state"
import { Tool } from "./tool"

export const DeploymentSubmitTool = Tool.define("deployment_submit", Effect.gen(function* () {
  const runtime = yield* RuntimeAccess.Service
  const sessions = yield* Session.Service
  const agents = yield* Agent.Service
  return {
    description: "Submit one authorized deployment update. Returns a durable request ID; after an uncertain response inspect the original request rather than resubmitting.",
    parameters: Schema.Struct({ target: DeploymentSchema.Target, candidate: DeploymentSchema.Candidate, previous: DeploymentSchema.Previous })
      .annotate({ parseOptions: { onExcessProperty: "error" } }),
    execute: (input, ctx) => Effect.gen(function* () {
      if (!ctx.callID) return { title: "deployment_submit", output: JSON.stringify({ code: "durable-call-required" }), metadata: { runtimeRequestId: undefined as string | undefined } }
      const requestId = RuntimeContracts.requestId(ctx.sessionID, { messageID: ctx.messageID, callID: ctx.callID })
      yield* ctx.metadata({ title: "deployment_submit", metadata: { runtimeRequestId: requestId } })
      const session = yield* sessions.get(ctx.sessionID)
      const agent = yield* agents.get(ctx.agent)
      const history = yield* sessions.messages({ sessionID: ctx.sessionID })
      const calls = history.flatMap((message) => message.parts.flatMap((part) => part.type !== "tool" ? [] : [{
        messageID: message.info.id, callID: part.callID, name: part.tool, input: part.state.input,
        completed: part.state.status === "completed",
      }]))
      const result = yield* runtime.deploymentSubmit({ sessionID: ctx.sessionID, directory: session.directory ?? (yield* InstanceState.directory),
        rules: [...(agent?.permission ?? []), ...(session.permission ?? [])], calls, messageID: ctx.messageID, callID: ctx.callID,
        signal: ctx.abort, ask: (permission, patterns) => ctx.ask({ permission, patterns, always: patterns, metadata: {} }).pipe(
          Effect.mapError(() => new RuntimeAccess.AccessError({ code: "permission-denied" })),
        ) }, input).pipe(Effect.catch((error) => Effect.succeed({ code: error.code, requestId: error.requestId })))
      return { title: "deployment_submit", output: JSON.stringify(result), metadata: { runtimeRequestId: requestId } }
    }).pipe(Effect.orDie),
  }
}))

export const DeploymentStatusTool = Tool.define("deployment_status", Effect.gen(function* () {
  const runtime = yield* RuntimeAccess.Service
  const sessions = yield* Session.Service
  const agents = yield* Agent.Service
  return {
    description: "Inspect or reconcile this session's prior deployment request by its durable ID. Reconciliation signals the controller without resubmitting a switch.",
    parameters: Schema.Struct({ requestId: DeploymentSchema.ID, action: Schema.Literals(["status", "reconcile"]) }),
    execute: (input: { requestId: string; action: "status" | "reconcile" }, ctx) => Effect.gen(function* () {
      const session = yield* sessions.get(ctx.sessionID)
      const agent = yield* agents.get(ctx.agent)
      const history = yield* sessions.messages({ sessionID: ctx.sessionID })
      const calls = history.flatMap((message) => message.parts.flatMap((part) => part.type !== "tool" ? [] : [{
        messageID: message.info.id, callID: part.callID, name: part.tool, input: part.state.input,
        completed: part.state.status === "completed",
      }]))
      const result = yield* runtime.deploymentStatus({ sessionID: ctx.sessionID, directory: session.directory ?? (yield* InstanceState.directory),
        rules: [...(agent?.permission ?? []), ...(session.permission ?? [])], calls, messageID: ctx.messageID, callID: ctx.callID,
        signal: ctx.abort, ask: (permission, patterns) => ctx.ask({ permission, patterns, always: patterns, metadata: {} }).pipe(
          Effect.mapError(() => new RuntimeAccess.AccessError({ code: "permission-denied" })),
        ) }, input.requestId, input.action).pipe(Effect.catch((error) => Effect.succeed({ code: error.code, requestId: error.requestId })))
      return { title: "deployment_status", output: JSON.stringify(result), metadata: {} }
    }).pipe(Effect.orDie),
  }
}))
