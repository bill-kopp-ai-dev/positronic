import { Effect, Layer, Schema } from "effect"
import { makeLocationNode } from "@positronic/runtime/app-node"
import { Tool } from "@positronic/opencode-core/tool/tool"
import { Tools } from "@positronic/opencode-core/tool/tools"
import { ToolRegistry } from "@positronic/opencode-core/tool/registry"
import { AgentV2 } from "@positronic/opencode-core/agent"
import { PermissionV2 } from "@positronic/opencode-core/permission"
import { SessionStore } from "@positronic/opencode-core/session/store"
import { Permission } from "@/permission"
import { SessionID } from "@/session/schema"
import { InstanceRef } from "@/effect/instance-ref"
import { Project } from "@/project/project"
import { DeploymentSchema } from "@positronic/mcp-docker/deployment-schema"
import { RuntimeAccess } from "./access"
import { RuntimeContracts } from "./contracts"

export * as RuntimeToolsV2 from "./tools-v2"

export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const tools = yield* Tools.Service
    const agents = yield* AgentV2.Service
    const permissions = yield* PermissionV2.Service
    const legacyPermissions = yield* Permission.Service
    const sessions = yield* SessionStore.Service
    const runtime = yield* RuntimeAccess.Service
    const projects = yield* Project.Service
    const deploymentActor = (ctx: Tool.Context) =>
      Effect.gen(function* () {
        const session = yield* sessions.get(ctx.sessionID)
        if (!session) return yield* new Tool.Failure({ message: "runtime: session-not-found" })
        const agent = yield* agents.get(ctx.agent)
        const rules = (agent?.permissions ?? [{ action: "*", resource: "*", effect: "deny" as const }]).map(
          (rule) => ({ permission: rule.action, pattern: rule.resource, action: rule.effect }),
        )
        const history = yield* sessions.context(ctx.sessionID)
        return {
          sessionID: ctx.sessionID,
          directory: session.location.directory,
          rules,
          calls: history.flatMap((message) =>
            message.type !== "assistant"
              ? []
              : message.content.flatMap((part) =>
                  part.type !== "tool" || part.state.status === "pending"
                    ? []
                    : [{
                        messageID: message.id,
                        callID: part.id,
                        name: part.name,
                        input: part.state.input,
                        completed: part.state.status === "completed",
                        rejected:
                          part.state.status === "error" &&
                          RuntimeContracts.safeFailure(part.state.error.message, part.name),
                      }],
                ),
          ),
          messageID: ctx.assistantMessageID,
          callID: ctx.toolCallID,
          ask: (permission: string, patterns: string[], directory: string, decision: "allow" | "ask") =>
            Effect.gen(function* () {
              if (decision === "allow")
                return yield* permissions
                  .assert({
                    action: permission,
                    resources: patterns,
                    save: patterns,
                    sessionID: ctx.sessionID,
                    agent: ctx.agent,
                    source: { type: "tool", messageID: ctx.assistantMessageID, callID: ctx.toolCallID },
                  })
                  .pipe(Effect.mapError(() => new RuntimeAccess.AccessError({ code: "permission-denied" })))
              const project = yield* projects.fromDirectory(directory)
              yield* legacyPermissions
                .ask({
                  permission,
                  patterns,
                  always: patterns,
                  metadata: {},
                  sessionID: SessionID.make(ctx.sessionID),
                  tool: { messageID: ctx.assistantMessageID, callID: ctx.toolCallID },
                  ruleset: rules,
                })
                .pipe(
                  Effect.provideService(Permission.AuthorizationScope, "location"),
                  Effect.provideService(InstanceRef, {
                    directory,
                    worktree: project.sandbox,
                    project: project.project,
                  }),
                  Effect.mapError(() => new RuntimeAccess.AccessError({ code: "permission-denied" })),
                )
            }),
        }
      })
    const define = <S extends Schema.Codec<object>>(name: RuntimeContracts.Name, input: S) =>
      Tool.make({
        description: RuntimeContracts.descriptions[name],
        input,
        output: Schema.String,
        execute: (input, ctx) =>
          Effect.gen(function* () {
            const session = yield* sessions.get(ctx.sessionID)
            if (!session) return yield* new Tool.Failure({ message: "runtime: session-not-found" })
            const agent = yield* agents.get(ctx.agent)
            const rules = (agent?.permissions ?? [{ action: "*", resource: "*", effect: "deny" as const }]).map(
              (rule) => ({
                permission: rule.action,
                pattern: rule.resource,
                action: rule.effect,
              }),
            )
            const history = yield* sessions.context(ctx.sessionID)
            const calls = history.flatMap((message) =>
              message.type !== "assistant"
                ? []
                : message.content.flatMap((part) =>
                    part.type !== "tool" || part.state.status === "pending"
                      ? []
                      : [
                          {
                            messageID: message.id,
                            callID: part.id,
                            name: part.name,
                            input: part.state.input,
                            completed: part.state.status === "completed",
                            rejected:
                              part.state.status === "error" &&
                              RuntimeContracts.safeFailure(part.state.error.message, part.name),
                          },
                        ],
                  ),
            )
            const result = yield* runtime.execute(name, input, {
              sessionID: ctx.sessionID,
              directory: session.location.directory,
              rules,
              calls,
              messageID: ctx.assistantMessageID,
              callID: ctx.toolCallID,
              ask: (permission, patterns, directory, decision) =>
                Effect.gen(function* () {
                  if (decision === "allow")
                    return yield* permissions
                      .assert({
                        action: permission,
                        resources: patterns,
                        save: patterns,
                        sessionID: ctx.sessionID,
                        agent: ctx.agent,
                        source: { type: "tool", messageID: ctx.assistantMessageID, callID: ctx.toolCallID },
                      })
                      .pipe(Effect.mapError(() => new RuntimeAccess.AccessError({ code: "permission-denied" })))
                  const project = yield* projects.fromDirectory(directory)
                  // A hierarchy ask uses the existing dispatcher once, at the actual target's scope.
                  yield* legacyPermissions
                    .ask({
                      permission,
                      patterns,
                      always: patterns,
                      metadata: {},
                      sessionID: SessionID.make(ctx.sessionID),
                      tool: { messageID: ctx.assistantMessageID, callID: ctx.toolCallID },
                      ruleset: rules,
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
            return JSON.stringify(result)
          }).pipe(
            Effect.mapError(
              (error) =>
                new Tool.Failure({
                  message:
                    error instanceof RuntimeAccess.AccessError
                      ? JSON.stringify({
                          code: error.code,
                          requestId: error.requestId,
                          diagnostic: error.diagnostic,
                          admitted: error.admitted,
                          next: "Inspect runtime_capabilities and prior request; do not blindly resubmit.",
                        })
                      : "runtime: session-history-unavailable",
                }),
            ),
          ),
      })
    const deploymentSubmit = Tool.make({
      description: "Submit one authorized deployment update. Returns a durable request ID; after an uncertain response inspect the original request rather than resubmitting.",
      input: Schema.Struct({ target: DeploymentSchema.Target, candidate: DeploymentSchema.Candidate, previous: DeploymentSchema.Previous }),
      output: Schema.String,
      execute: (input, ctx) =>
        Effect.gen(function* () {
          return JSON.stringify(yield* runtime.deploymentSubmit(yield* deploymentActor(ctx), input))
        }).pipe(Effect.mapError((error) => new Tool.Failure({
          message: error instanceof RuntimeAccess.AccessError
            ? JSON.stringify({ code: error.code, requestId: error.requestId, next: "Inspect runtime_capabilities and prior request; do not blindly resubmit." })
            : "runtime: deployment-unavailable",
        }))),
    })
    const deploymentStatus = Tool.make({
      description: "Inspect or reconcile this session's prior deployment request by its durable ID. Reconciliation signals the controller without resubmitting a switch.",
      input: Schema.Struct({ requestId: DeploymentSchema.ID, action: Schema.Literals(["status", "reconcile"]) }),
      output: Schema.String,
      execute: (input, ctx) =>
        Effect.gen(function* () {
          return JSON.stringify(yield* runtime.deploymentStatus(yield* deploymentActor(ctx), input.requestId, input.action))
        }).pipe(Effect.mapError((error) => new Tool.Failure({
          message: error instanceof RuntimeAccess.AccessError
            ? JSON.stringify({ code: error.code, requestId: error.requestId, next: "Inspect runtime_capabilities and prior request; do not blindly resubmit." })
            : "runtime: deployment-unavailable",
        }))),
    })
    yield* tools
      .register({
        runtime_policy_get: define("runtime_policy_get", RuntimeContracts.inputs.runtime_policy_get),
        runtime_policy_update: define("runtime_policy_update", RuntimeContracts.inputs.runtime_policy_update),
        runtime_policy_operation: define("runtime_policy_operation", RuntimeContracts.inputs.runtime_policy_operation),
        runtime_capabilities: define("runtime_capabilities", RuntimeContracts.inputs.runtime_capabilities),
        vcs_status: define("vcs_status", RuntimeContracts.inputs.vcs_status),
        vcs_preflight: define("vcs_preflight", RuntimeContracts.inputs.vcs_preflight),
        vcs_publish: define("vcs_publish", RuntimeContracts.inputs.vcs_publish),
        vcs_operation: define("vcs_operation", RuntimeContracts.inputs.vcs_operation),
        image_scan: define("image_scan", RuntimeContracts.inputs.image_scan),
        image_job: define("image_job", RuntimeContracts.inputs.image_job),
        image_authorize: define("image_authorize", RuntimeContracts.inputs.image_authorize),
        deployment_submit: deploymentSubmit,
        deployment_status: deploymentStatus,
      })
      .pipe(Effect.orDie)
  }),
)
export const node = makeLocationNode({
  name: "positronic-runtime-tools",
  layer,
  deps: [
    ToolRegistry.node,
    ToolRegistry.toolsNode,
    AgentV2.node,
    PermissionV2.node,
    SessionStore.node,
    RuntimeAccess.node,
    Permission.node,
    Project.node,
  ],
})
