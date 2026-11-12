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
import { VcsPreflightTool, VcsPublishTool, RuntimePolicyUpdateTool } from "@/tool/runtime"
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
const selected: { name: string; input: unknown } = { name: "vcs_publish", input }
const it = testEffect(
  Layer.mergeAll(
    Layer.mock(Session.Service, {
      get: () => Effect.succeed({ id: sessionID, directory: "/fixture" } as Session.Info),
      messages: () =>
        Effect.sync(() => {
          expect(admission.recorded || selected.name === "vcs_preflight").toBe(true)
          return [
            {
              info: { id: messageID },
              parts: [
                {
                  type: "tool",
                  tool: selected.name,
                  callID,
                  state: { status: "running", input: admission.recorded ? selected.input : {} },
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
      execute: (name, _input, actor) =>
        Effect.sync(() => {
          if (name === "vcs_preflight")
            return {
              version: 1 as const,
              selection: { version: 1 as const, project: input.project, repository: input.repository, ref: input.ref },
              targetOid: input.targetOid,
              expectedRemoteOid: input.expectedRemoteOid,
              observedAt: "2026-11-12T00:00:00Z",
              mode: "requirements-only" as const,
              executesChecks: false as const,
              remoteHealth: "not-probed" as const,
              reservesRef: false as const,
              effectiveChecks: {
                type: "none" as const,
                profile: "none",
                origin: "fixture",
                fingerprint: "a".repeat(64),
              },
              requirements: [],
              environment: {
                network: "disabled" as const,
                path: "/tools:/usr/bin" as const,
                dependencies: "read-only" as const,
              },
              requirementsState: "ready" as const,
              counts: { ready: 0, blocked: 0, unknown: 0 },
              truncated: false,
              nextSteps: [],
            }
          expect(admission.recorded).toBe(true)
          expect(actor.calls?.[0].input).toEqual(selected.input)
          expect(actor.calls?.[0].name).toBe(selected.name)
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
it.effect("legacy preflight dispatches a read without durable admission", () =>
  Effect.gen(function* () {
    selected.name = "vcs_preflight"
    selected.input = input
    admission.recorded = false
    const definition = yield* Tool.init(yield* VcsPreflightTool)
    const result = yield* definition.execute(input, {
      sessionID,
      messageID,
      callID,
      agent: "build",
      abort: new AbortController().signal,
      messages: [],
      ask: () => Effect.void,
      metadata: () =>
        Effect.sync(() => {
          admission.recorded = true
        }),
    })
    expect(admission.recorded).toBe(false)
    expect(JSON.parse(result.output)).toMatchObject({ mode: "requirements-only", executesChecks: false })
  }),
)
it.effect("legacy execution admits metadata/args before the stream's tool-call event or any bridge dispatch", () =>
  Effect.gen(function* () {
    selected.name = "vcs_publish"
    selected.input = input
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

it.effect("legacy policy update durably records the exact settings before dispatch", () =>
  Effect.gen(function* () {
    selected.name = "runtime_policy_update"
    const settings = {
      version: 1 as const,
      family: "maintenance" as const,
      scope: "project" as const,
      project: "fixture",
      target: "canonical",
      expectedRevision: "a".repeat(64),
      set: { network: "default" as const },
      reset: [],
    }
    selected.input = settings
    admission.recorded = false
    const tool = yield* RuntimePolicyUpdateTool
    const definition = yield* Tool.init(tool)
    const result = yield* definition.execute(settings, {
      sessionID,
      messageID,
      callID,
      agent: "build",
      abort: new AbortController().signal,
      messages: [],
      ask: () => Effect.void,
      metadata: () =>
        Effect.sync(() => {
          admission.recorded = true
        }),
    })
    expect(result.metadata.runtimeRequestId).toBe(RuntimeContracts.requestId(sessionID, { messageID, callID }))
  }),
)
