import { expect, test } from "bun:test"
import { Effect, Layer } from "effect"
import { Tool } from "@opencode-ai/core/tool/tool"
import { Tools } from "@opencode-ai/core/tool/tools"
import { AgentV2 } from "@opencode-ai/core/agent"
import { SessionSchema } from "@opencode-ai/core/session/schema"
import { SessionMessage } from "@opencode-ai/core/session/message"
import { SessionStore } from "@opencode-ai/core/session/store"
import { PermissionV2 } from "@opencode-ai/core/permission"
import { SystemContextRegistry } from "@opencode-ai/core/system-context/registry"
import { SystemContextExtension } from "@opencode-ai/core/system-context/extension"
import { MemoryToolsV2 } from "../src/positronic/memory/tools-v2"
import { MemoryAccess } from "../src/positronic/memory/access"
import { ToolCall } from "@opencode-ai/llm"
import { MemoryGraph } from "@positronic/memory-graphify"

test("V2 registers canonical tools and uses stored session directory, permission and invocation IDs", async () => {
  let tools: Readonly<Record<string, Tool.AnyTool>> = {}
  const calls: unknown[] = []
  let denied = false
  const node: MemoryGraph.MemoryNode = {
    scope: "project",
    projectKey: "actual-project",
    id: "destination",
    kind: "fact",
    content: "exact destination",
    revision: "generation-bound-revision",
    createdAt: "2026-10-12T00:00:00Z",
    updatedAt: "2026-10-12T00:00:00Z",
    metadata: { source: "dream", sessionID: "source-session", runID: "source-run", evidence: "source:v2" },
  }
  const session = { location: { directory: "/actual-project" } } as unknown as SessionSchema.Info
  const deps = Layer.mergeAll(
    Layer.mock(Tools.Service)({
      register: (input) =>
        Effect.sync(() => {
          tools = input
        }),
    }),
    Layer.mock(SessionStore.Service)({ get: () => Effect.succeed(session), context: () => Effect.succeed([]) }),
    Layer.mock(PermissionV2.Service)({
      assert: (input) =>
        denied
          ? Effect.fail(new PermissionV2.BlockedError({ rules: [] }))
          : Effect.sync(() => {
              calls.push(input)
            }),
    }),
    Layer.mock(SystemContextRegistry.Service)({}),
    Layer.mock(SystemContextExtension.Service)({ install: () => Effect.void }),
    Layer.mock(MemoryAccess.Service)({
      context: (actor) =>
        Effect.sync(() => {
          calls.push(actor)
          return { scope: "project" as const, projectKey: "actual-project" }
        }),
      query: () => Effect.succeed({ items: [], truncated: false, revision: "page" }),
      get: (ref) =>
        Effect.sync(() => {
          expect(ref).toEqual({ context: { scope: "project", projectKey: "actual-project" }, id: "destination" })
          return { node, revision: node.revision! }
        }),
      traverseWithNodes: () =>
        Effect.succeed({
          edges: [{ sourceID: "hub", targetID: "destination", relation: "mentions" }],
          nodes: [{ node, revision: node.revision! }],
          missingIDs: ["missing"],
          truncated: true,
        }),
    }),
  )
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        yield* Layer.build(MemoryToolsV2.layer.pipe(Layer.provide(deps)))
        expect(Object.keys(tools)).toEqual(["memory_retrieve", "memory_upsert", "memory_traverse"])
        const ctx: Tool.Context = {
          sessionID: SessionSchema.ID.make("ses_test"),
          agent: AgentV2.ID.make("build"),
          assistantMessageID: SessionMessage.ID.make("msg_test"),
          toolCallID: "call-test",
        }
        const call = ToolCall.make({
          id: "call-test",
          name: "memory_retrieve",
          input: { scope: "project", projectKey: "spoofed" },
        })
        yield* Tool.settle(tools.memory_retrieve, call, ctx)
        expect(calls).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ directory: "/actual-project", sessionID: "ses_test" }),
            expect.objectContaining({ source: { type: "tool", messageID: "msg_test", callID: "call-test" } }),
          ]),
        )
        const exact = yield* Tool.settle(
          tools.memory_retrieve,
          ToolCall.make({ id: "exact", name: "memory_retrieve", input: { scope: "project", id: "destination" } }),
          ctx,
        )
        expect(JSON.stringify(exact)).toContain("generation-bound-revision")
        expect(JSON.stringify(exact)).toContain("source:v2")
        const destinations = yield* Tool.settle(
          tools.memory_traverse,
          ToolCall.make({ id: "traversal", name: "memory_traverse", input: { scope: "project", id: "hub" } }),
          ctx,
        )
        expect(JSON.stringify(destinations)).toContain("exact destination")
        expect(JSON.stringify(destinations)).toContain("source-session")
        expect(JSON.stringify(destinations)).toContain("missing")
        expect(calls).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ action: "memory_retrieve" }),
            expect.objectContaining({ action: "memory_traverse" }),
          ]),
        )
        denied = true
        expect((yield* Tool.settle(tools.memory_retrieve, call, ctx).pipe(Effect.result))._tag).toBe("Failure")
        const global = ToolCall.make({
          id: "global",
          name: "memory_upsert",
          input: {
            scope: "global",
            id: "fact",
            kind: "fact",
            content: "unsafe",
            ifAbsent: true,
            acknowledgeGlobal: true,
          },
        })
        expect((yield* Tool.settle(tools.memory_upsert, global, ctx).pipe(Effect.result))._tag).toBe("Failure")
      }),
    ),
  )
})
