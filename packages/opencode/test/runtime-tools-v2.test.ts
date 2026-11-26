import { expect } from "bun:test"
import { DateTime, Effect, Layer } from "effect"
import { AppNodeBuilder } from "@positronic/opencode-core/effect/app-node-builder"
import { LayerNode } from "@positronic/runtime/layer-node"
import { ToolRegistry } from "@positronic/opencode-core/tool/registry"
import { AgentV2 } from "@positronic/opencode-core/agent"
import { PermissionV2 } from "@positronic/opencode-core/permission"
import { SessionStore } from "@positronic/opencode-core/session/store"
import { SessionSchema } from "@positronic/opencode-core/session/schema"
import { SessionMessage } from "@positronic/opencode-core/session/message"
import { ModelV2 } from "@opencode-ai/core/model"
import { ProviderV2 } from "@opencode-ai/core/provider"
import { ToolOutputStore } from "@opencode-ai/core/tool-output-store"
import { Policy } from "@positronic/policy-hierarchy"
import { Permission } from "@/permission"
import { Project } from "@/project/project"
import { RuntimeAccess } from "../src/positronic/runtime/access"
import { RuntimeToolsV2 } from "../src/positronic/runtime/tools-v2"
import { RuntimeContracts } from "../src/positronic/runtime/contracts"
import { ScheduleAuthorization } from "../src/schedule/authorization-context"
import { SessionExecutionOrigin } from "@positronic/opencode-core/session/execution-origin"
import { testEffect } from "./lib/effect"

const permissionCalls: PermissionV2.AssertInput[] = []
const session = {
  id: SessionSchema.ID.make("ses_runtime_v2"),
  location: { directory: "/actual-project" },
} as SessionSchema.Info
const history: SessionMessage.Message[] = [
  {
    id: SessionMessage.ID.make("msg_before_crash"),
    type: "assistant",
    agent: "build",
    model: {
      id: ModelV2.ID.make("fixture"),
      providerID: ProviderV2.ID.make("fixture"),
      variant: ModelV2.VariantID.make("default"),
    },
    time: { created: DateTime.makeUnsafe(0) },
    content: [
      {
        type: "tool",
        id: "call_before_crash",
        name: "image_build",
        time: { created: DateTime.makeUnsafe(0) },
        state: { status: "running", input: { project: "fixture", recipe: "canonical" }, structured: {}, content: [] },
      },
    ],
  },
]
const policy = Policy.make({
  home: "/tmp/positronic-runtime-v2-policy-test",
  projects: "/tmp/positronic-runtime-v2-policy-test",
  source: { home: "env", projects: "env" },
})
const runtime = RuntimeAccess.make(policy.authorize, () => Effect.succeed("/actual-project"))
const scheduleScopes: boolean[] = []
const access = {
  ...runtime,
  execute: (
    name: Parameters<typeof runtime.execute>[0],
    input: unknown,
    actor: Parameters<typeof runtime.execute>[2],
  ) =>
    Effect.gen(function* () {
      scheduleScopes.push((yield* Effect.serviceOption(ScheduleAuthorization))._tag === "Some")
      return yield* runtime.execute(name, input, actor)
    }),
}
const it = testEffect(
  AppNodeBuilder.build(LayerNode.group([RuntimeToolsV2.node, ToolRegistry.node]), [
    [
      ToolOutputStore.node,
      Layer.mock(ToolOutputStore.Service, {
        bound: (input) => Effect.succeed({ output: input.output, outputPaths: [] }),
      }),
    ],
    [RuntimeAccess.node, Layer.succeed(RuntimeAccess.Service, access)],
    [
      AgentV2.node,
      Layer.mock(AgentV2.Service, {
        get: (id) =>
          Effect.succeed({
            ...AgentV2.Info.empty(id),
            permissions:
              id === AgentV2.ID.make("restricted")
                ? [{ action: "runtime_capabilities", resource: "*", effect: "deny" }]
                : [{ action: "*", resource: "*", effect: "allow" }],
          }),
      }),
    ],
    [
      PermissionV2.node,
      Layer.mock(PermissionV2.Service, {
        assert: (input) =>
          Effect.sync(() => {
            permissionCalls.push(input)
          }),
      }),
    ],
    [Permission.node, Layer.mock(Permission.Service, {})],
    [Project.node, Layer.mock(Project.Service, {})],
    [
      SessionStore.node,
      Layer.mock(SessionStore.Service, { get: () => Effect.succeed(session), context: () => Effect.succeed(history) }),
    ],
  ]),
)

it.live(
  "V2 materializes native schemas, filters denied definitions and recovers prior persisted calls before a first reply",
  () =>
    Effect.gen(function* () {
      const registry = yield* ToolRegistry.Service
      const materialized = yield* registry.materialize()
      expect(materialized.definitions.map((tool) => tool.name).toSorted()).toEqual(
        Object.keys(RuntimeContracts.inputs)
          .filter((name) => name !== "image_build" && name !== "image_remove")
          .concat(["deployment_submit", "deployment_status"])
          .toSorted(),
      )
      expect(materialized.definitions.map((tool) => tool.name)).toContain("image_scan")
      expect(materialized.definitions.map((tool) => tool.name)).toContain("vcs_preflight")
      expect(materialized.definitions.map((tool) => tool.name)).not.toContain("image_build")
      expect(materialized.definitions.map((tool) => tool.name)).not.toContain("image_remove")
      expect(materialized.definitions.map((tool) => tool.name)).toContain("deployment_submit")
      expect(materialized.definitions.map((tool) => tool.name)).toContain("deployment_status")
      expect(
        (yield* registry.materialize([{ action: "vcs_publish", resource: "*", effect: "deny" }])).definitions.map(
          (tool) => tool.name,
        ),
      ).not.toContain("vcs_publish")
      expect(
        (yield* registry.materialize([{ action: "vcs_preflight", resource: "*", effect: "deny" }])).definitions.map(
          (tool) => tool.name,
        ),
      ).not.toContain("vcs_preflight")
      expect(
        (yield* registry.materialize([{ action: "deployment_submit", resource: "*", effect: "deny" }])).definitions.map(
          (tool) => tool.name,
        ),
      ).not.toContain("deployment_submit")
      const deniedPreflight = yield* materialized
        .settle({
          sessionID: session.id,
          agent: AgentV2.ID.make("build"),
          assistantMessageID: SessionMessage.ID.make("msg_preflight"),
          call: {
            type: "tool-call",
            name: "vcs_preflight",
            id: "call_preflight",
            input: {
              project: "fixture",
              repository: "fixture",
              ref: "refs/heads/main",
              expectedRemoteOid: "a".repeat(40),
              targetOid: "b".repeat(40),
            },
          },
        })
        .pipe(
          Effect.provideService(ScheduleAuthorization, {
            scheduleID: "restricted",
            runID: "run",
            state: { hadAuthorizedTool: false },
            grants: [],
          }),
        )
      expect(deniedPreflight.result.type).toBe("error")
      expect(JSON.stringify(deniedPreflight)).toContain("permission-denied")
      const result = yield* materialized.settle({
        sessionID: session.id,
        agent: AgentV2.ID.make("build"),
        assistantMessageID: SessionMessage.ID.make("msg_discover"),
        call: { type: "tool-call", name: "runtime_capabilities", id: "call_discover", input: {} },
      })
      expect(result.result.type).toBe("text")
      if (result.result.type !== "text") throw new Error("Expected runtime capabilities text result")
      expect(JSON.stringify(result)).toContain(
        RuntimeContracts.requestId(session.id, { messageID: "msg_before_crash", callID: "call_before_crash" }),
      )
      expect(result.result.value).toMatchObject({
        authorityConfigured: false,
        tools: [],
      })
      expect(permissionCalls).toContainEqual(
        expect.objectContaining({
          action: "runtime_capabilities",
          sessionID: session.id,
          source: { type: "tool", messageID: "msg_discover", callID: "call_discover" },
        }),
      )
      const invalid = yield* materialized.settle({
        sessionID: session.id,
        agent: AgentV2.ID.make("build"),
        assistantMessageID: SessionMessage.ID.make("msg_invalid"),
        call: {
          type: "tool-call",
          name: "image_build",
          id: "invalid",
          input: { project: "fixture", recipe: "canonical", sessionID: "forged" },
        },
      })
      expect(invalid.result.type).toBe("error")
    }),
)

it.live("V2 runtime discovery honors session denies and explicit schedule grants", () =>
  Effect.gen(function* () {
    const registry = yield* ToolRegistry.Service
    const materialized = yield* registry.materialize()
    const ungranted = {
      hadAuthorizedTool: false,
    } as { hadAuthorizedTool: boolean; blocked?: { action: "ask" | "deny"; permission: string } }
    const denied = yield* materialized
      .settle({
        sessionID: session.id,
        agent: AgentV2.ID.make("build"),
        assistantMessageID: SessionMessage.ID.make("msg_schedule_denied"),
        call: { type: "tool-call", name: "runtime_capabilities", id: "call_schedule_denied", input: {} },
      })
      .pipe(
        Effect.provideService(ScheduleAuthorization, {
          scheduleID: "schedule_v2",
          runID: "run_v2_denied",
          state: ungranted,
          grants: [],
        }),
      )
    expect(scheduleScopes.at(-1)).toBe(true)
    expect(denied.result.type).toBe("error")
    expect(ungranted.blocked).toMatchObject({ action: "deny", permission: "runtime_capabilities" })
    expect(ungranted.hadAuthorizedTool).toBe(false)

    const missingScheduleContext = yield* materialized
      .settle({
        sessionID: session.id,
        agent: AgentV2.ID.make("build"),
        assistantMessageID: SessionMessage.ID.make("msg_schedule_missing_context"),
        call: { type: "tool-call", name: "runtime_capabilities", id: "call_schedule_missing_context", input: {} },
      })
      .pipe(
        Effect.provideService(SessionExecutionOrigin.Current, {
          origin: { type: "schedule", scheduleID: "schedule_v2", runID: "run_v2_missing_context" },
          ambiguous: false,
          inputIDs: [],
          tool: () => Effect.void,
        }),
      )
    expect(missingScheduleContext.result.type).toBe("error")

    const granted = { hadAuthorizedTool: false }
    const discovered = yield* materialized
      .settle({
        sessionID: session.id,
        agent: AgentV2.ID.make("build"),
        assistantMessageID: SessionMessage.ID.make("msg_schedule_granted"),
        call: { type: "tool-call", name: "runtime_capabilities", id: "call_schedule_granted", input: {} },
      })
      .pipe(
        Effect.provideService(ScheduleAuthorization, {
          scheduleID: "schedule_v2",
          runID: "run_v2_granted",
          state: granted,
          grants: [{ permission: "runtime_capabilities", pattern: "*" }],
        }),
      )
    expect(discovered.result.type).toBe("text")

    const sessionDenied = yield* materialized
      .settle({
        sessionID: session.id,
        agent: AgentV2.ID.make("restricted"),
        assistantMessageID: SessionMessage.ID.make("msg_session_denied"),
        call: { type: "tool-call", name: "runtime_capabilities", id: "call_session_denied", input: {} },
      })
      .pipe(
        Effect.provideService(ScheduleAuthorization, {
          scheduleID: "schedule_v2",
          runID: "run_v2_session_denied",
          state: { hadAuthorizedTool: false },
          grants: [{ permission: "runtime_capabilities", pattern: "*" }],
        }),
      )
    expect(sessionDenied.result.type).toBe("error")

    const goalOrigin = yield* materialized
      .settle({
        sessionID: session.id,
        agent: AgentV2.ID.make("build"),
        assistantMessageID: SessionMessage.ID.make("msg_goal_origin"),
        call: { type: "tool-call", name: "runtime_capabilities", id: "call_goal_origin", input: {} },
      })
      .pipe(
        Effect.provideService(ScheduleAuthorization, {
          scheduleID: "schedule_v2",
          runID: "run_goal",
          state: { hadAuthorizedTool: false },
          grants: [],
        }),
        Effect.provideService(SessionExecutionOrigin.Current, {
          origin: { type: "goal", goalID: "goal_v2", decisionID: "decision_v2", revision: 1 },
          ambiguous: false,
          inputIDs: [],
          tool: () => Effect.void,
        }),
      )
    expect(goalOrigin.result.type).toBe("text")

    const humanAfterGoal = yield* materialized
      .settle({
        sessionID: session.id,
        agent: AgentV2.ID.make("build"),
        assistantMessageID: SessionMessage.ID.make("msg_human_after_goal"),
        call: { type: "tool-call", name: "runtime_capabilities", id: "call_human_after_goal", input: {} },
      })
      .pipe(
        Effect.provideService(ScheduleAuthorization, {
          scheduleID: "schedule_v2",
          runID: "run_human_after_goal",
          state: { hadAuthorizedTool: false },
          grants: [{ permission: "runtime_capabilities", pattern: "*" }],
        }),
        Effect.provideService(SessionExecutionOrigin.Current, {
          origin: { type: "human" },
          ambiguous: false,
          inputIDs: [],
          tool: () => Effect.void,
        }),
      )
    expect(humanAfterGoal.result.type).toBe("text")
  }),
)

it.live("V2 deployment tools preserve the durable submit/status contract", () =>
  Effect.gen(function* () {
    const registry = yield* ToolRegistry.Service
    const materialized = yield* registry.materialize()
    const input = {
      target: "agent",
      candidate: { imageId: `sha256:${"a".repeat(64)}`, buildRecord: `sha256:${"b".repeat(64)}`, version: "fixture" },
      previous: { release: `sha256:${"c".repeat(64)}`, config: `sha256:${"d".repeat(64)}` },
    }
    history.push({
      id: SessionMessage.ID.make("msg_deployment_v2"),
      type: "assistant",
      agent: "build",
      model: {
        id: ModelV2.ID.make("fixture"),
        providerID: ProviderV2.ID.make("fixture"),
        variant: ModelV2.VariantID.make("default"),
      },
      time: { created: DateTime.makeUnsafe(1) },
      content: [{
        type: "tool",
        id: "call_deployment_v2",
        name: "deployment_submit",
        time: { created: DateTime.makeUnsafe(1) },
        state: { status: "completed", input, structured: {}, content: [] },
      }],
    })
    const submitted = yield* materialized.settle({
      sessionID: session.id,
      agent: AgentV2.ID.make("build"),
      assistantMessageID: SessionMessage.ID.make("msg_deployment_v2"),
      call: { type: "tool-call", name: "deployment_submit", id: "call_deployment_v2", input },
    })
    expect(submitted.result.type).toBe("error")
    expect(JSON.stringify(submitted)).toContain("deployment-unavailable")
    const requestId = RuntimeContracts.requestId(session.id, {
      messageID: "msg_deployment_v2",
      callID: "call_deployment_v2",
    })
    const status = yield* materialized.settle({
      sessionID: session.id,
      agent: AgentV2.ID.make("build"),
      assistantMessageID: SessionMessage.ID.make("msg_deployment_status_read"),
      call: {
        type: "tool-call",
        name: "deployment_status",
        id: "call_deployment_status_v2",
        input: { requestId, action: "status" },
      },
    })
    expect(status.result.type).toBe("error")
    expect(JSON.stringify(status)).toContain("deployment-unavailable")
    history.pop()
  }),
)

it.live("V2 policy reads use scoped permission assertions and report a missing authority explicitly", () =>
  Effect.gen(function* () {
    const registry = yield* ToolRegistry.Service
    const materialized = yield* registry.materialize()
    const result = yield* materialized.settle({
      sessionID: session.id,
      agent: AgentV2.ID.make("build"),
      assistantMessageID: SessionMessage.ID.make("msg_policy"),
      call: {
        type: "tool-call",
        name: "runtime_policy_get",
        id: "call_policy",
        input: { version: 1, family: "maintenance", scope: "project", project: "fixture", target: "canonical" },
      },
    })
    expect(JSON.stringify(result)).toContain("policy-unavailable")
    expect(
      permissionCalls.some(
        (call) => call.action === "runtime_policy_get" && call.resources.includes("fixture/maintenance/canonical"),
      ),
    ).toBe(true)
  }),
)
