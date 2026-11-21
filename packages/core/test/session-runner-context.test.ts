import { describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { Message, Model, SystemPart } from "@opencode-ai/llm"
import * as OpenAIChat from "@opencode-ai/llm/protocols/openai-chat"
import { Database } from "@opencode-ai/core/database/database"
import { AppNodeBuilder } from "@opencode-ai/core/effect/app-node-builder"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { Project } from "@opencode-ai/core/project"
import { ProjectTable } from "@opencode-ai/core/project/sql"
import { AbsolutePath } from "@opencode-ai/core/schema"
import { SessionCompaction } from "@opencode-ai/core/session/compaction"
import { SessionHistory } from "@opencode-ai/core/session/history"
import { SessionMessage } from "@opencode-ai/core/session/message"
import { SessionSchema } from "@opencode-ai/core/session/schema"
import { SessionMessageTable, SessionTable } from "@opencode-ai/core/session/sql"
import { SessionRunnerContext } from "@opencode-ai/core/session/runner/context"
import { toLLMMessages } from "@opencode-ai/core/session/runner/to-llm-message"
import { Token } from "@opencode-ai/core/util/token"
import { testEffect } from "./lib/effect"

const it = testEffect(AppNodeBuilder.build(LayerNode.group([Database.node]), []))
const sessionID = SessionSchema.ID.make("ses_context_test")
const model = Model.make({ id: "fake-model", provider: "fake", route: OpenAIChat.route })

type Seeded = { readonly seq: number; readonly type: SessionMessage.Type }

const seed = Effect.fnUntraced(function* (messages: readonly Seeded[]) {
  const { db } = yield* Database.Service
  yield* db
    .insert(ProjectTable)
    .values({ id: Project.ID.global, worktree: AbsolutePath.make("/project"), sandboxes: [] })
    .onConflictDoNothing()
    .run()
    .pipe(Effect.orDie)
  yield* db
    .insert(SessionTable)
    .values({
      id: sessionID,
      project_id: Project.ID.global,
      slug: "context-test",
      directory: "/project",
      title: "Context test",
      version: "test",
    })
    .onConflictDoNothing()
    .run()
    .pipe(Effect.orDie)
  for (const message of messages) {
    const data =
      message.type === "user"
        ? { text: `message ${message.seq}`, time: { created: message.seq * 1000 } }
        : message.type === "compaction"
          ? {
              reason: "auto",
              summary: `summary ${message.seq}`,
              recent: `recent ${message.seq}`,
              time: { created: message.seq * 1000 },
            }
          : message.type === "system"
            ? { text: `system ${message.seq}`, time: { created: message.seq * 1000 } }
            : { sessionID, text: `synthetic ${message.seq}`, time: { created: message.seq * 1000 } }
    yield* db
      .insert(SessionMessageTable)
      .values({
        id: SessionMessage.ID.make(`msg_${String(message.seq).padStart(6, "0")}`),
        session_id: sessionID,
        type: message.type,
        seq: message.seq,
        data: data as never,
      })
      .run()
      .pipe(Effect.orDie)
  }
})

const collect = (db: Database.Interface["db"], reader: SessionHistory.Reader, limit: number) =>
  Effect.gen(function* () {
    const entries: SessionHistory.Entry[] = []
    const pages: number[] = []
    yield* SessionHistory.forEachEntryPage(db, reader, limit, (page) =>
      Effect.sync(() => {
        pages.push(page.length)
        entries.push(...page)
      }),
    )
    return { entries, pages }
  })

const types = (entries: readonly SessionHistory.Entry[]) => entries.map((entry) => entry.message.type)
const texts = (entries: readonly SessionHistory.Entry[]) =>
  entries.map((entry) => (entry.message.type === "user" ? entry.message.text : entry.message.type))

describe("SessionHistory reader", () => {
  it.effect("reads the whole session in pages with the same order and content", () =>
    Effect.gen(function* () {
      yield* seed(
        Array.from({ length: 120 }, (_, index) => ({
          seq: index + 1,
          type: index % 2 === 0 ? "user" : "synthetic",
        })),
      )
      const { db } = yield* Database.Service

      const reader = yield* SessionHistory.openReader(db, sessionID, 0)
      const { entries, pages } = yield* collect(db, reader, 25)

      expect(pages).toEqual([25, 25, 25, 25, 20])
      expect(entries).toHaveLength(120)
      expect(entries.map((entry) => entry.seq)).toEqual(Array.from({ length: 120 }, (_, index) => index + 1))
      expect(types(entries).slice(0, 4)).toEqual(["user", "synthetic", "user", "synthetic"])
      expect(texts(entries)[0]).toBe("message 1")
      expect(texts(entries)[118]).toBe("message 119")
      expect(texts(entries)[119]).toBe("synthetic")
    }),
  )

  it.effect("keeps the epoch updates that sit before the compaction boundary", () =>
    Effect.gen(function* () {
      yield* seed([
        { seq: 1, type: "user" },
        { seq: 2, type: "system" },
        { seq: 3, type: "compaction" },
        { seq: 4, type: "user" },
        { seq: 5, type: "system" },
      ])
      const { db } = yield* Database.Service

      const reader = yield* SessionHistory.openReader(db, sessionID, 1)
      const { entries } = yield* collect(db, reader, 2)

      expect(types(entries)).toEqual(["system", "compaction", "user", "system"])
      expect(reader.compaction?.seq).toBe(3)
      expect(reader.upperSeq).toBe(5)
    }),
  )

  it.effect("excludes the messages written after the reader opened", () =>
    Effect.gen(function* () {
      yield* seed([
        { seq: 1, type: "user" },
        { seq: 2, type: "user" },
      ])
      const { db } = yield* Database.Service

      const reader = yield* SessionHistory.openReader(db, sessionID, 0)
      yield* db
        .insert(SessionMessageTable)
        .values({
          id: SessionMessage.ID.make("msg_000003"),
          session_id: sessionID,
          type: "user",
          seq: 3,
          data: { text: "message 3", time: { created: 3000 } } as never,
        })
        .run()
        .pipe(Effect.orDie)

      const { entries } = yield* collect(db, reader, 25)

      expect(types(entries)).toEqual(["user", "user"])
      expect(texts(entries)).toEqual(["message 1", "message 2"])
    }),
  )

  it.effect("fixes the upper sequence of the window when the reader opens", () =>
    Effect.gen(function* () {
      yield* seed([
        { seq: 1, type: "user" },
        { seq: 2, type: "user" },
      ])
      const { db } = yield* Database.Service

      const reader = yield* SessionHistory.openReader(db, sessionID, 0)

      expect(reader.upperSeq).toBe(2)
    }),
  )
})

describe("SessionRunnerContext", () => {
  it.effect("produces the same provider messages as the whole-history conversion", () =>
    Effect.gen(function* () {
      yield* seed(
        Array.from({ length: 60 }, (_, index) => ({
          seq: index + 1,
          type: index % 3 === 0 ? "user" : "synthetic",
        })),
      )
      const { db } = yield* Database.Service

      const reader = yield* SessionHistory.openReader(db, sessionID, 0)
      const entries = yield* SessionHistory.entriesForRunner(db, sessionID, 0)
      const context = yield* SessionRunnerContext.build(db, reader, model, 7)

      expect(context.messages).toEqual(toLLMMessages(entries.map((entry) => entry.message), model))
      expect(context.lastUserText).toBe("message 58")
    }),
  )
})

describe("SessionCompaction.estimateRequest", () => {
  test("matches the serialized size of the request", () => {
    const system = [SystemPart.make("system prompt"), SystemPart.make("another system prompt")]
    const messages = [
      Message.user("hello"),
      Message.assistant([{ type: "text", text: "answer" }]),
      Message.tool({ id: "call-1", name: "echo", result: { type: "text", value: "done" } }),
    ]
    const tools = [{ name: "echo", description: "Echo text", inputSchema: { type: "object", properties: {} } }]

    expect(SessionCompaction.estimateRequest({ system, messages, tools })).toBe(
      Token.estimate(JSON.stringify({ system, messages, tools })),
    )
    expect(SessionCompaction.estimateRequest({ system: [], messages: [], tools: [] })).toBe(
      Token.estimate(JSON.stringify({ system: [], messages: [], tools: [] })),
    )
  })
})
