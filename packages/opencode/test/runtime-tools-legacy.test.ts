import { expect } from "bun:test"
import { Effect, Layer } from "effect"
import { SessionV1 } from "@opencode-ai/core/v1/session"
import { Agent } from "@/agent/agent"
import { Session } from "@/session/session"
import { MessageID, SessionID } from "@/session/schema"
import { Project } from "@/project/project"
import { Permission } from "@/permission"
import { Tool } from "@/tool/tool"
import { Truncate } from "@/tool/truncate"
import { VcsPublishTool } from "@/tool/runtime"
import { RuntimeAccess } from "@/positronic/runtime/access"
import { RuntimeContracts } from "@/positronic/runtime/contracts"
import { testEffect } from "./lib/effect"

const input = {
  project: "fixture",
  repository: "fixture",
  ref: "refs/heads/qualification",
  expectedRemoteOid: "a".repeat(40),
  targetOid: "b".repeat(40),
}
const sessionID = SessionID.make("ses_legacy"),
  messageID = MessageID.make("msg_legacy"),
  callID = "call_publish"
const admission = { recorded: false }
const it = testEffect(
  Layer.mergeAll(
    Layer.mock(Session.Service, {
      get: () => Effect.succeed({ id: sessionID, directory: "/fixture" } as Session.Info),
      messages: () =>
        Effect.sync(() => {
          expect(admission.recorded).toBe(true)
          return [
            {
              info: { id: messageID },
              parts: [
                {
                  type: "tool",
                  tool: "vcs_publish",
                  callID,
                  state: { status: "running", input: admission.recorded ? input : {} },
                },
              ],
            },
          ] as SessionV1.WithParts[]
        }),
    }),
    Layer.mock(Agent.Service, {
      get: () => Effect.succeed({ name: "build", mode: "primary" as const, permission: [], options: {} }),
    }),
    Layer.mock(Project.Service, {}),
    Layer.mock(Permission.Service, {}),
    Layer.mock(Truncate.Service, { output: (content) => Effect.succeed({ content, truncated: false }) }),
    Layer.mock(RuntimeAccess.Service, {
      execute: (_name, _input, actor) =>
        Effect.sync(() => {
          expect(admission.recorded).toBe(true)
          expect(actor.calls?.[0].input).toEqual(input)
          return {
            requestId: RuntimeContracts.requestId(sessionID, { messageID, callID }),
            result: {
              id: "c".repeat(64),
              input: { version: 1 as const, ...input, sessionID, requestId: "d".repeat(64) },
              state: "admitted" as const,
              createdAt: "2026-11-06T00:00:00Z",
            },
          }
        }),
    }),
  ),
)
it.effect("legacy execution admits metadata/args before the stream's tool-call event or any bridge dispatch", () =>
  Effect.gen(function* () {
    admission.recorded = false
    const definition = yield* Tool.init(yield* VcsPublishTool)
    const result = yield* definition.execute(input, {
      sessionID,
      messageID,
      callID,
      agent: "build",
      abort: new AbortController().signal,
      messages: [],
      ask: () => Effect.void,
      metadata: (value) =>
        Effect.sync(() => {
          expect(value.metadata?.runtimeRequestId).toBe(RuntimeContracts.requestId(sessionID, { messageID, callID }))
          admission.recorded = true
        }),
    })
    expect(result.metadata.runtimeRequestId).toBe(RuntimeContracts.requestId(sessionID, { messageID, callID }))
  }),
)
