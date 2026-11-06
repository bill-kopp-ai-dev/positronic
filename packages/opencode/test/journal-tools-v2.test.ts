import { expect } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, Layer, Schema } from "effect"
import { BundleStore, Note } from "@positronic/journal"
import { Tool } from "@positronic/opencode-core/tool/tool"
import { Tools } from "@positronic/opencode-core/tool/tools"
import { AgentV2 } from "@positronic/opencode-core/agent"
import { PermissionV2 } from "@positronic/opencode-core/permission"
import { SessionSchema } from "@positronic/opencode-core/session/schema"
import { SessionMessage } from "@positronic/opencode-core/session/message"
import { ToolCall, ToolOutput } from "@positronic/opencode-core/llm"
import { JournalAccess } from "../src/positronic/journal/access"
import { JournalToolsV2 } from "../src/positronic/journal/tools-v2"
import { testEffect } from "./lib/effect"

const it = testEffect(Layer.empty)
it.live("V2 journal tools persist through the authority using session credentials and current grants", () =>
  Effect.gen(function* () {
    yield* Effect.acquireRelease(
      Effect.sync(() => {
        const before = process.env.POSITRONIC_JOURNAL_OKF
        process.env.POSITRONIC_JOURNAL_OKF = "1"
        return before
      }),
      (before) =>
        Effect.sync(() => {
          if (before === undefined) delete process.env.POSITRONIC_JOURNAL_OKF
          else process.env.POSITRONIC_JOURNAL_OKF = before
        }),
    )
    const home = yield* Effect.acquireRelease(
      Effect.promise(() => mkdtemp(join(tmpdir(), "journal-tools-"))),
      (path) => Effect.promise(() => rm(path, { recursive: true, force: true })),
    )
    const store = new BundleStore.BundleJournalStore({ home, enabled: () => true })
    const access = JournalAccess.make({
      journal: store,
      project: () => Effect.fail(Note.fail("not-found")),
      sessionProject: (id) => (id === "ses_test" ? Effect.succeed(undefined) : Effect.fail(Note.fail("forbidden"))),
      authorize: () => Effect.succeed({ action: "allow", scope: "global", trust: "full" }),
    })
    ;(access as unknown as { reconcile: unknown }).reconcile = () =>
      Effect.fail(Note.fail("disabled", "reconcile-not-available-in-fixture"))
    let registered: Readonly<Record<string, Tool.AnyTool>> = {}
    let blocked = false
    const permissions: unknown[] = []
    const deps = Layer.mergeAll(
      Layer.succeed(JournalAccess.Service, access),
      Layer.mock(AgentV2.Service, { get: () => Effect.succeed(undefined) }),
      Layer.mock(Tools.Service, {
        register: (tools) =>
          Effect.sync(() => {
            registered = tools
          }),
      }),
      Layer.mock(PermissionV2.Service, {
        assert: (input) =>
          blocked
            ? Effect.fail(new PermissionV2.BlockedError({ rules: [] }))
            : Effect.sync(() => {
                permissions.push(input)
              }),
      }),
    )
    yield* Layer.build(JournalToolsV2.layer.pipe(Layer.provide(deps)))
    expect(Object.keys(registered)).toEqual([
      "journal_read",
      "journal_request",
      "journal_append",
      "journal_update",
      "journal_reinforce",
      "journal_compact",
      "journal_flag_review",
      "journal_set_lifecycle",
      "journal_operation",
      "journal_campaign_append",
    ])
    const ctx: Tool.Context = {
      sessionID: SessionSchema.ID.make("ses_test"),
      agent: AgentV2.ID.make("build"),
      assistantMessageID: SessionMessage.ID.make("msg_test"),
      toolCallID: "call_test",
    }
    const call = (name: string, input: unknown) =>
      Tool.settle(registered[name], ToolCall.make({ name, id: "call_test", input }), ctx)
    const handle = yield* call("journal_request", { target: "global", operation: "append" })
    const extract = (value: ToolOutput): unknown =>
      JSON.parse(Schema.decodeUnknownSync(Schema.String)(value.structured))
    const request = Schema.decodeUnknownSync(Note.Handle)(extract(handle))
    const input = {
      target: "global",
      requestId: request.requestId,
      ifAbsent: true,
      input: { type: "JournalEntry:Agent", body: "tool evidence" },
    }
    const invalid = yield* Effect.flip(call("journal_append", { ...input, requestId: "private-token.invalid" }))
    expect(invalid.message).toContain("invalid-input (request-id)")
    expect(invalid.message).not.toContain("private-token")
    const envelope = yield* Effect.flip(call("journal_append", { target: "global", requestId: request.requestId, ifAbsent: true, type: "JournalEntry:Agent", body: "private-envelope-body" }))
    expect(envelope.message).not.toContain("private-envelope-body")
    expect(envelope.message).not.toContain(request.requestId)
    const saved = Schema.decodeUnknownSync(Note.Mutation)(extract(yield* call("journal_append", input)))
    expect(saved.committed).toBe(true)
    expect(Schema.decodeUnknownSync(Note.Mutation)(extract(yield* call("journal_append", input)))).toEqual(saved)
    const conflict = yield* Effect.flip(
      call("journal_append", { ...input, input: { ...input.input, body: "changed private body" } }),
    )
    expect(conflict.message).toContain("conflict (idempotency-conflict)")
    expect(conflict.message).not.toContain("changed private body")
    expect(saved.syncStatus).toBe("pending")
    const detail = Schema.decodeUnknownSync(Note.Detail)(
      extract(yield* call("journal_read", { target: "global", action: "read", noteId: saved.noteId })),
    )
    expect(detail.body).toBe("tool evidence")
    expect(detail.document).toContain("session:ses_test")
    expect(
      Schema.decodeUnknownSync(Note.Mutation)(
        extract(yield* call("journal_operation", { target: "global", requestId: request.requestId })),
      ),
    ).toEqual(saved)
    expect(permissions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: "journal_append",
          source: { type: "tool", messageID: "msg_test", callID: "call_test" },
        }),
        expect.objectContaining({ action: "journal_provenance" }),
      ]),
    )
    expect((yield* Effect.result(call("journal_append", { ...input, invoker: "operator" })))._tag).toBe("Failure")
    blocked = true
    expect(
      (yield* Effect.result(call("journal_read", { target: "global", action: "read", noteId: saved.noteId })))._tag,
    ).toBe("Failure")
  }),
)
