import { expect } from "bun:test"
import { Effect, Layer } from "effect"
import { AppNodeBuilder } from "@positronic/opencode-core/effect/app-node-builder"
import { LayerNode } from "@positronic/runtime/layer-node"
import { Policy } from "@positronic/policy-hierarchy"
import { Permission } from "@/permission"
import { EventV2Bridge } from "@/event-v2-bridge"
import { InstanceStore } from "@/project/instance-store"
import { InstanceBootstrap } from "@/project/bootstrap"
import { CrossSpawnSpawner } from "@positronic/opencode-core/cross-spawn-spawner"
import { SessionID } from "@/session/schema"
import { testEffect } from "../lib/effect"

const observed: (string | undefined)[] = []
const it = testEffect(
  AppNodeBuilder.build(
    LayerNode.group([Permission.node, EventV2Bridge.node, CrossSpawnSpawner.node, InstanceStore.node]),
    [
      [InstanceStore.bootstrapNode, Layer.succeed(InstanceBootstrap.Service, { run: Effect.void })],
      [
        Policy.node,
        Layer.mock(Policy.Service, {
          authorize: (input) =>
            Effect.sync(() => {
              observed.push(input.projectPath)
              return {
                action: input.projectPath ? "allow" : "deny",
                scope: input.projectPath ? "project" : "global",
                trust: "full",
              } as const
            }),
        }),
      ],
    ],
  ),
)

it.instance(
  "a global administrative permission cannot inherit the active project's allow during dispatcher recheck",
  () =>
    Effect.gen(function* () {
      const permission = yield* Permission.Service
      const request = {
        sessionID: SessionID.make("ses_global_admin"),
        permission: "runtime_policy_update",
        patterns: ["defaults/maintenance"],
        always: ["defaults/maintenance"],
        metadata: {},
        ruleset: [{ permission: "runtime_policy_update", pattern: "*", action: "allow" as const }],
      }
      const local = yield* permission.ask(request).pipe(Effect.result)
      expect(local._tag).toBe("Success")
      expect(observed.at(-1)).toBeDefined()
      const global = yield* permission
        .ask(request)
        .pipe(Effect.provideService(Permission.AuthorizationScope, "global"), Effect.result)
      expect(global._tag).toBe("Failure")
      expect(observed.at(-1)).toBeUndefined()
    }),
)
