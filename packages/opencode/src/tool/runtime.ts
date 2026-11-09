import { Effect, Schema } from "effect"
import { InstanceState } from "@/effect/instance-state"
import { InstanceRef } from "@/effect/instance-ref"
import { Project } from "@/project/project"
import { Permission } from "@/permission"
import { Agent } from "@/agent/agent"
import { Session } from "@/session/session"
import { RuntimeAccess } from "@/positronic/runtime/access"
import { RuntimeContracts } from "@/positronic/runtime/contracts"
import { Tool } from "./tool"

function define<S extends Schema.Decoder<object>>(name: RuntimeContracts.Name, parameters: S) {
  return Tool.define(
    name,
    Effect.gen(function* () {
      const runtime = yield* RuntimeAccess.Service
      const sessions = yield* Session.Service
      const agents = yield* Agent.Service
      const projects = yield* Project.Service
      const permissions = yield* Permission.Service
      return {
        description: RuntimeContracts.descriptions[name],
        parameters,
        execute: (input: Schema.Schema.Type<S>, ctx: Tool.Context) =>
          Effect.gen(function* () {
            const requestId =
              ctx.callID &&
              (name === "vcs_publish" ||
                name === "image_build" ||
                name === "image_scan" ||
                name === "runtime_policy_update")
                ? RuntimeContracts.requestId(ctx.sessionID, { messageID: ctx.messageID, callID: ctx.callID })
                : undefined
            // The AI SDK can start execution before the legacy stream consumes tool-call.
            // This supported callback durably records args/identity before reading history or dispatching effects.
            if (requestId) yield* ctx.metadata({ title: name, metadata: { runtimeRequestId: requestId } })
            const session = yield* sessions.get(ctx.sessionID)
            const agent = yield* agents.get(ctx.agent)
            const history = yield* sessions.messages({ sessionID: ctx.sessionID })
            const calls = history.flatMap((message) =>
              message.parts.flatMap((part) =>
                part.type !== "tool"
                  ? []
                  : [
                      {
                        messageID: message.info.id,
                        callID: part.callID,
                        name: part.tool,
                        input: part.state.input,
                        completed: part.state.status === "completed",
                        rejected:
                          (part.state.status === "error" &&
                            RuntimeContracts.safeFailure(part.state.error, part.tool)) ||
                          (part.state.status === "completed" &&
                            RuntimeContracts.safeFailure(part.state.output, part.tool)),
                      },
                    ],
              ),
            )
            const result = yield* runtime
              .execute(name, input, {
                sessionID: ctx.sessionID,
                directory: session.directory ?? (yield* InstanceState.directory),
                rules: [...(agent?.permission ?? []), ...(session.permission ?? [])],
                calls,
                messageID: ctx.messageID,
                callID: ctx.callID,
                signal: ctx.abort,
                ask: (permission, patterns, directory) =>
                  Effect.gen(function* () {
                    const project = yield* projects.fromDirectory(directory)
                    yield* permissions
                      .ask({
                        permission,
                        patterns,
                        always: patterns,
                        metadata: {},
                        sessionID: ctx.sessionID,
                        ruleset: [...(agent?.permission ?? []), ...(session.permission ?? [])],
                        ...(ctx.callID ? { tool: { messageID: ctx.messageID, callID: ctx.callID } } : {}),
                      })
                      .pipe(
                        Effect.provideService(
                          Permission.AuthorizationScope,
                          permission.startsWith("runtime_policy_") &&
                            patterns.every((pattern) => /^defaults\/(?:maintenance|vcs)$/.test(pattern))
                            ? "global"
                            : "location",
                        ),
                        Effect.provideService(InstanceRef, {
                          directory,
                          worktree: project.sandbox,
                          project: project.project,
                        }),
                        Effect.mapError(() => new RuntimeAccess.AccessError({ code: "permission-denied" })),
                      )
                  }),
              })
              .pipe(
                Effect.catch((error) =>
                  Effect.succeed({
                    code: error.code,
                    requestId: error.requestId,
                    diagnostic: error.diagnostic,
                    admitted: error.admitted,
                    next: "Inspect runtime_capabilities and prior request; do not blindly resubmit.",
                  }),
                ),
              )
            return {
              title: name,
              output: JSON.stringify(result),
              metadata: requestId ? { runtimeRequestId: requestId } : {},
            }
          }).pipe(Effect.orDie),
      }
    }),
  )
}
export const RuntimeCapabilitiesTool = define("runtime_capabilities", RuntimeContracts.inputs.runtime_capabilities)
export const VcsStatusTool = define("vcs_status", RuntimeContracts.inputs.vcs_status)
export const VcsPublishTool = define("vcs_publish", RuntimeContracts.inputs.vcs_publish)
export const VcsOperationTool = define("vcs_operation", RuntimeContracts.inputs.vcs_operation)
export const ImageBuildTool = define("image_build", RuntimeContracts.inputs.image_build)
export const ImageScanTool = define("image_scan", RuntimeContracts.inputs.image_scan)
export const ImageJobTool = define("image_job", RuntimeContracts.inputs.image_job)
export const ImageAuthorizeTool = define("image_authorize", RuntimeContracts.inputs.image_authorize)
export const ImageRemoveTool = define("image_remove", RuntimeContracts.inputs.image_remove)

export const RuntimePolicyGetTool = define("runtime_policy_get", RuntimeContracts.inputs.runtime_policy_get)

export const RuntimePolicyUpdateTool = define("runtime_policy_update", RuntimeContracts.inputs.runtime_policy_update)

export const RuntimePolicyOperationTool = define(
  "runtime_policy_operation",
  RuntimeContracts.inputs.runtime_policy_operation,
)
