import { afterEach, expect } from "bun:test"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { Effect, Layer } from "effect"
import { ProviderV2 } from "@opencode-ai/core/provider"
import { ModelV2 } from "@opencode-ai/core/model"
import { Session } from "@/session/session"
import { SessionSummary } from "@/session/summary"
import { MessageV2 } from "@/session/message-v2"
import { SessionProjector } from "@opencode-ai/core/session/projector"
import { Database } from "@opencode-ai/core/database/database"
import { Snapshot } from "@/snapshot"
import { MessageID, PartID } from "@/session/schema"
import { disposeAllInstances, testInstanceStoreLayer, TestInstance } from "../fixture/fixture"
import { testEffect } from "../lib/effect"

const it = testEffect(
  Layer.mergeAll(
    LayerNode.compile(LayerNode.group([Session.node, SessionProjector.node, SessionSummary.node, Snapshot.node, FSUtil.node, Database.node])),
    testInstanceStoreLayer,
  ),
)

afterEach(async () => {
  await disposeAllInstances()
})

const write = (file: string, content: string) => FSUtil.Service.use((fs) => fs.writeWithDirs(file, content))

const model = { providerID: ProviderV2.ID.make("test"), modelID: ModelV2.ID.make("test") }

it.instance(
  "summary of a turn reads the messages of the turn and keeps the snapshot pair",
  Effect.gen(function* () {
    const dir = (yield* TestInstance).directory
    const sessions = yield* Session.Service
    const summary = yield* SessionSummary.Service
    const snapshot = yield* Snapshot.Service

    yield* write(`${dir}/a.txt`, "first\n")
    const before = yield* snapshot.track()
    expect(before).toBeTruthy()
    yield* write(`${dir}/a.txt`, "second\n")
    const after = yield* snapshot.track()
    expect(after).toBeTruthy()

    const session = yield* sessions.create({})
    const user = yield* sessions.updateMessage({
      id: MessageID.ascending(),
      role: "user",
      sessionID: session.id,
      agent: "build",
      model,
      time: { created: Date.now() },
    })
    yield* sessions.updatePart({
      id: PartID.ascending(),
      sessionID: session.id,
      messageID: user.id,
      type: "step-start",
      snapshot: before,
    })
    const assistant = yield* sessions.updateMessage({
      id: MessageID.ascending(),
      role: "assistant",
      parentID: user.id,
      sessionID: session.id,
      agent: "build",
      modelID: model.modelID,
      providerID: model.providerID,
      mode: "build",
      path: { cwd: dir, root: dir },
      cost: 0,
      tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
      time: { created: Date.now() },
    })
    yield* sessions.updatePart({
      id: PartID.ascending(),
      sessionID: session.id,
      messageID: assistant.id,
      type: "step-finish",
      reason: "stop",
      cost: 0,
      tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
      snapshot: after,
    })

    // A message of another turn is not part of the turn and is not hydrated.
    const other = yield* sessions.updateMessage({
      id: MessageID.ascending(),
      role: "user",
      sessionID: session.id,
      agent: "build",
      model,
      time: { created: Date.now() },
    })
    yield* sessions.updatePart({
      id: PartID.ascending(),
      sessionID: session.id,
      messageID: other.id,
      type: "text",
      text: "another turn",
    })

    yield* summary.summarize({ sessionID: session.id, messageID: user.id })

    const diffs = yield* summary.diff({ sessionID: session.id, messageID: user.id })
    expect(diffs.length).toBe(1)
    expect(diffs[0]!.file).toBe("a.txt")
    expect(diffs[0]!.status).toBe("modified")
    expect(diffs[0]!.patch).toContain("+second")

    const database = yield* Database.Service
    const children = yield* MessageV2.children({ sessionID: session.id, parentID: user.id }).pipe(
      Effect.provideService(Database.Service, database),
    )
    expect(children.map((item) => item.info.id)).toEqual([assistant.id])
  }),
  { git: true },
)

it.instance(
  "summary serves the detailed diff of one file on demand",
  Effect.gen(function* () {
    const dir = (yield* TestInstance).directory
    const sessions = yield* Session.Service
    const summary = yield* SessionSummary.Service
    const snapshot = yield* Snapshot.Service

    const rows = Array.from({ length: 200 }, (_, index) => `row-${String(index).padStart(3, "0")}`)
    yield* write(`${dir}/wide.txt`, rows.join("\n") + "\n")
    const before = yield* snapshot.track()
    expect(before).toBeTruthy()
    yield* write(`${dir}/wide.txt`, rows.map((row, index) => (index === 100 ? "row-100-changed" : row)).join("\n") + "\n")
    const after = yield* snapshot.track()
    expect(after).toBeTruthy()

    const session = yield* sessions.create({})
    const user = yield* sessions.updateMessage({
      id: MessageID.ascending(),
      role: "user",
      sessionID: session.id,
      agent: "build",
      model,
      time: { created: Date.now() },
    })
    yield* sessions.updatePart({
      id: PartID.ascending(),
      sessionID: session.id,
      messageID: user.id,
      type: "step-start",
      snapshot: before,
    })
    const assistant = yield* sessions.updateMessage({
      id: MessageID.ascending(),
      role: "assistant",
      parentID: user.id,
      sessionID: session.id,
      agent: "build",
      modelID: model.modelID,
      providerID: model.providerID,
      mode: "build",
      path: { cwd: dir, root: dir },
      cost: 0,
      tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
      time: { created: Date.now() },
    })
    yield* sessions.updatePart({
      id: PartID.ascending(),
      sessionID: session.id,
      messageID: assistant.id,
      type: "step-finish",
      reason: "stop",
      cost: 0,
      tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
      snapshot: after,
    })

    yield* summary.summarize({ sessionID: session.id, messageID: user.id })

    const preview = yield* summary.diff({ sessionID: session.id, messageID: user.id })
    expect(preview[0]!.patch).not.toContain("row-000")

    const detail = yield* summary.diff({ sessionID: session.id, messageID: user.id, file: "wide.txt" })
    expect(detail.length).toBe(1)
    expect(detail[0]!.file).toBe("wide.txt")
    expect(detail[0]!.patch).toContain("+row-100-changed")
    expect(detail[0]!.patch).toContain("row-000")
  }),
  { git: true },
)
