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
import { Permission } from "@/permission"
import { Project } from "@/project/project"
import { RuntimeAccess } from "../src/positronic/runtime/access"
import { RuntimeToolsV2 } from "../src/positronic/runtime/tools-v2"
import { RuntimeContracts } from "../src/positronic/runtime/contracts"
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
const access = RuntimeAccess.make(
  () => Effect.succeed({ action: "allow", scope: "global", trust: "full" }),
  () => Effect.succeed("/actual-project"),
)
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
        get: () =>
          Effect.succeed({
            ...AgentV2.Info.empty(AgentV2.ID.make("build")),
            permissions: [{ action: "*", resource: "*", effect: "allow" }],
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
        Object.keys(RuntimeContracts.inputs).toSorted(),
      )
      expect(
        (yield* registry.materialize([{ action: "vcs_publish", resource: "*", effect: "deny" }])).definitions.map(
          (tool) => tool.name,
        ),
      ).not.toContain("vcs_publish")
      const result = yield* materialized.settle({
        sessionID: session.id,
        agent: AgentV2.ID.make("build"),
        assistantMessageID: SessionMessage.ID.make("msg_discover"),
        call: { type: "tool-call", name: "runtime_capabilities", id: "call_discover", input: {} },
      })
      expect(result.result.type).toBe("text")
      expect(JSON.stringify(result)).toContain(
        RuntimeContracts.requestId(session.id, { messageID: "msg_before_crash", callID: "call_before_crash" }),
      )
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
