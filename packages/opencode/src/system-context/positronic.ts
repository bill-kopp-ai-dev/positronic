import { JournalAccess } from "@/positronic/journal/access"
import { JournalContext } from "@/positronic/journal/context"
import { setActivity } from "@/positronic/memory/activity"
import { MemoryRecall } from "@/positronic/memory/recall"
import { RuntimeAccess } from "@/positronic/runtime/access"
import { PositronicProjectContext } from "@/positronic/project-context"
export * as PositronicSystemContext from "./positronic"

import { Effect, Layer } from "effect"
import { makeGlobalNode } from "@positronic/runtime/app-node"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { ProjectV2 } from "@positronic/opencode-core/project"
import { SystemContext } from "@positronic/opencode-core/system-context"
import { SystemContextExtension } from "@positronic/opencode-core/system-context/extension"
import { GlobalAgent } from "@positronic/global-agent"
import { Projects } from "@positronic/projects"

const layer = Layer.effect(
  SystemContextExtension.Service,
  Effect.gen(function* () {
    const recall = yield* MemoryRecall.Service
    const journal = yield* JournalAccess.Service
    const globalAgent = yield* GlobalAgent.Service
    const fs = yield* FSUtil.Service
    const projects = yield* Projects.Service
    const upstream = yield* ProjectV2.Service
    const runtime = yield* RuntimeAccess.Service
    return SystemContextExtension.Service.of({
      install: (registry) =>
        Effect.gen(function* () {
          yield* registry.registerTurn({
            key: SystemContext.Key.make("positronic/runtime-capabilities"),
            load: (input) =>
              runtime.summary({
                sessionID: input.sessionID,
                directory: input.directory,
                rules: input.permissions.map((rule) => ({
                  permission: rule.action,
                  pattern: rule.resource,
                  action: rule.effect,
                })),
              }),
          })
          yield* registry.registerActivity({
            key: SystemContext.Key.make("positronic/session-activity"),
            set: (input) => setActivity(input.sessionID, input.active).pipe(Effect.orDie),
          })
          yield* registry.registerTurn({
            key: SystemContext.Key.make("positronic/memory-recall"),
            load: (input) =>
              recall.load(
                {
                  invoker: "agent",
                  sessionID: input.sessionID,
                  directory: input.directory,
                  inheritedRules: input.permissions.map((rule) => ({
                    permission: rule.action,
                    pattern: rule.resource,
                    action: rule.effect,
                  })),
                },
                input.text,
              ),
          })
          yield* registry.registerTurn({
            key: SystemContext.Key.make("positronic/global-agent"),
            load: (input) =>
              PositronicProjectContext.withSession(
                projects,
                upstream,
                input.directory,
                globalAgent.context({
                  journal: JournalContext.provider(journal, {
                    invoker: "agent",
                    sessionID: input.sessionID,
                    inheritedRules: input.permissions.map((rule) => ({
                      permission: rule.action,
                      pattern: rule.resource,
                      action: rule.effect,
                    })),
                  }),
                }),
              ).pipe(Effect.provideService(FSUtil.Service, fs), Effect.provideService(Projects.Service, projects)),
          })
        }),
    })
  }),
)

export const node = makeGlobalNode({
  service: SystemContextExtension.Service,
  layer,
  deps: [
    JournalAccess.node,
    MemoryRecall.node,
    GlobalAgent.node,
    FSUtil.node,
    Projects.node,
    ProjectV2.node,
    RuntimeAccess.node,
  ],
})
