import { describe, expect, test } from "bun:test"
import path from "path"
import { eq } from "drizzle-orm"
import { Effect, Layer } from "effect"
import { AppNodeBuilder } from "@opencode-ai/core/effect/app-node-builder"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { Database } from "@opencode-ai/core/database/database"
import { EventV2 } from "@opencode-ai/core/event"
import { EventTable } from "@opencode-ai/core/event/sql"
import { Location } from "@opencode-ai/core/location"
import { ProjectV2 } from "@opencode-ai/core/project"
import { ProjectTable } from "@opencode-ai/core/project/sql"
import { AbsolutePath } from "@opencode-ai/core/schema"
import { Hash } from "@opencode-ai/core/util/hash"
import { SessionV2 } from "@opencode-ai/core/session"
import { SessionDelegation } from "@opencode-ai/core/session/delegation"
import { SessionExecution } from "@opencode-ai/core/session/execution"
import { SessionMessage } from "@opencode-ai/core/session/message"
import { SessionProjector } from "@opencode-ai/core/session/projector"
import { SessionDelegationTable, SessionInputTable, SessionTable } from "@opencode-ai/core/session/sql"
import { SessionStore } from "@opencode-ai/core/session/store"
import { testEffect } from "./lib/effect"
import { tmpdir } from "./fixture/tmpdir"

const projects = Layer.succeed(
  ProjectV2.Service,
  ProjectV2.Service.of({
    resolve: (directory) => Effect.succeed({ id: ProjectV2.ID.global, directory }),
    directories: () => Effect.succeed([]),
    commit: () => Effect.void,
  }),
)
const nodes = [Database.node, EventV2.node, SessionProjector.node, SessionStore.node, SessionV2.node, SessionDelegation.node]
const replacements = [
  [ProjectV2.node, projects],
  [SessionExecution.node, SessionExecution.noopLayer],
] as const
const it = testEffect(AppNodeBuilder.build(LayerNode.group(nodes), replacements))
const location = Location.Ref.make({ directory: AbsolutePath.make("/project") })

const inputFor = (parentID: SessionV2.ID, extra?: Partial<SessionDelegation.OpenInput>): SessionDelegation.OpenInput => ({
  id: "del_one",
  parentID,
  childID: SessionV2.ID.make("ses_child"),
  messageID: SessionMessage.ID.make("msg_child"),
  origin: { type: "tool", assistantMessageID: "msg_assistant", toolCallID: "call_1" },
  location,
  mode: "sync",
  deadline: 1_700_000_000_000,
  payload: "do the task",
  ...extra,
})

describe("SessionDelegation", () => {
  it.effect("returns the same child for concurrent retries and keeps the payload as a hash", () =>
    Effect.gen(function* () {
      const sessions = yield* SessionV2.Service
      const delegation = yield* SessionDelegation.Service
      const db = (yield* Database.Service).db
      const parent = yield* sessions.create({ location })
      const input = inputFor(parent.id)
      const results = yield* Effect.all([delegation.open(input), delegation.open(input)], { concurrency: "unbounded" })
      expect(results[0]).toEqual(results[1])
      expect(results[0].state).toBe("linked")
      expect(results[0].childID).toBe(input.childID)
      expect(results[0].payloadHash).toBe(Hash.sha256(input.payload))
      expect(yield* sessions.get(input.childID)).toMatchObject({ parentID: parent.id, location })
      expect(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)).toEqual([])
      const row = yield* db.select().from(SessionDelegationTable).get().pipe(Effect.orDie)
      expect(row).toMatchObject({ payload_hash: results[0].payloadHash })
      expect(JSON.stringify(row)).not.toContain(input.payload)
      yield* db.delete(SessionTable).where(eq(SessionTable.id, input.childID)).run().pipe(Effect.orDie)
      expect(yield* delegation.get(input.id)).toMatchObject({ childID: input.childID, state: "linked" })
    }),
  )

  it.effect("rejects a different parent, payload, or divergent child before admission", () =>
    Effect.gen(function* () {
      const sessions = yield* SessionV2.Service
      const delegation = yield* SessionDelegation.Service
      const db = (yield* Database.Service).db
      const parent = yield* sessions.create({ location })
      const other = yield* sessions.create({ location: Location.Ref.make({ directory: AbsolutePath.make("/other") }) })
      const input = inputFor(parent.id)
      expect(yield* delegation.open(input).pipe(Effect.as(true)))
      const changed = yield* delegation.open({ ...input, payload: "other task" }).pipe(Effect.flip)
      const otherParent = yield* delegation.open({ ...input, parentID: other.id }).pipe(Effect.flip)
      expect(changed._tag).toBe("SessionDelegation.ConflictError")
      expect(otherParent._tag).toBe("SessionDelegation.ConflictError")
      const divergentID = SessionV2.ID.make("ses_divergent")
      yield* sessions.create({
        id: divergentID,
        exact: true,
        location: Location.Ref.make({ directory: AbsolutePath.make("/elsewhere") }),
      })
      const divergent = yield* delegation
        .open(inputFor(parent.id, { id: "del_divergent", childID: divergentID, messageID: SessionMessage.ID.make("msg_divergent"), origin: { type: "tool", assistantMessageID: "msg_assistant", toolCallID: "call_2" } }))
        .pipe(Effect.flip)
      expect(divergent._tag).toBe("SessionDelegation.ConflictError")
      expect((yield* delegation.get("del_divergent")).state).toBe("registered")
      expect(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)).toEqual([])
      expect((yield* sessions.get(divergentID)).parentID).toBeUndefined()
    }),
  )

  it.effect("keeps an older parent link readable and does not invent delegation for it", () =>
    Effect.gen(function* () {
      const sessions = yield* SessionV2.Service
      const delegation = yield* SessionDelegation.Service
      const db = (yield* Database.Service).db
      const parent = yield* sessions.create({ location })
      const child = yield* sessions.create({ parentID: parent.id, location })
      expect(child.parentID).toBe(parent.id)
      expect(yield* db.select().from(SessionDelegationTable).all().pipe(Effect.orDie)).toEqual([])
      const missing = yield* delegation.get("del_missing").pipe(Effect.flip)
      expect(missing._tag).toBe("SessionDelegation.NotFoundError")
      expect(yield* sessions.get(child.id)).toMatchObject({ parentID: parent.id })
    }),
  )

  it.effect("fails an archived or moved parent before creating the child", () =>
    Effect.gen(function* () {
      const sessions = yield* SessionV2.Service
      const delegation = yield* SessionDelegation.Service
      const db = (yield* Database.Service).db
      const archived = yield* sessions.create({ location })
      const moved = yield* sessions.create({ location: Location.Ref.make({ directory: AbsolutePath.make("/moved") }) })
      const archivedInput = inputFor(archived.id, { id: "del_archived", childID: SessionV2.ID.make("ses_archived_child"), messageID: SessionMessage.ID.make("msg_archived") })
      const movedInput = inputFor(moved.id, {
        id: "del_moved",
        childID: SessionV2.ID.make("ses_moved_child"),
        messageID: SessionMessage.ID.make("msg_moved"),
        location: moved.location,
        origin: { type: "schedule", scheduleID: "sch_1", runID: "run_1" },
      })
      expect((yield* delegation.reserve(archivedInput)).state).toBe("registered")
      expect((yield* delegation.reserve(movedInput)).state).toBe("registered")
      yield* db.update(SessionTable).set({ time_archived: 1 }).where(eq(SessionTable.id, archived.id)).run().pipe(Effect.orDie)
      yield* db
        .update(SessionTable)
        .set({ placement_kind: "project", placement_key: "app", placement_revision: 1 })
        .where(eq(SessionTable.id, moved.id))
        .run()
        .pipe(Effect.orDie)
      expect((yield* delegation.link(archivedInput.id).pipe(Effect.flip))._tag).toBe("SessionDelegation.ConflictError")
      expect((yield* delegation.link(movedInput.id).pipe(Effect.flip))._tag).toBe("SessionDelegation.ConflictError")
      expect((yield* sessions.list()).map((session) => session.id).sort()).toEqual([archived.id, moved.id].sort())
      expect(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)).toEqual([])
    }),
  )

  it.effect("separates cancel, termination, and delivery", () =>
    Effect.gen(function* () {
      const sessions = yield* SessionV2.Service
      const delegation = yield* SessionDelegation.Service
      const parent = yield* sessions.create({ location })
      const opened = yield* delegation.open(inputFor(parent.id))
      const admitted = yield* delegation.advance({ id: opened.id, from: "linked", to: "admitted" })
      const started = yield* delegation.advance({ id: admitted.id, from: "admitted", to: "started" })
      const finished = yield* delegation.advance({ id: started.id, from: "started", to: "terminal", outcome: "success" })
      expect(finished.finishedAt).toBeNumber()
      expect(finished.deliveredAt).toBeUndefined()
      const requested = yield* delegation.requestCancel(opened.id)
      expect(requested.cancelRequestedAt).toBeUndefined()
      expect(requested.outcome).toBe("success")
      const confirmed = yield* delegation.confirmCancel(opened.id)
      expect(confirmed.outcome).toBe("success")
      const delivered = yield* delegation.deliver({ id: opened.id, resultID: "result_1" })
      expect(delivered.deliveredAt).toBeNumber()
      expect(delivered.finishedAt).toBe(finished.finishedAt)
      expect(yield* delegation.deliver({ id: opened.id, resultID: "result_1" })).toMatchObject({ resultID: "result_1" })
      expect((yield* delegation.deliver({ id: opened.id, resultID: "result_2" }).pipe(Effect.flip))._tag).toBe(
        "SessionDelegation.ConflictError",
      )
    }),
  )

})

test("delegation reopens from the same file and session replay does not recreate it", async () => {
  await using tmp = await tmpdir()
  const home = AppNodeBuilder.build(LayerNode.group(nodes), [
    [Database.node, Database.layerFromPath(path.join(tmp.path, "home.sqlite"))],
    ...replacements,
  ])
  const input = inputFor(SessionV2.ID.make("ses_parent_reopen"))
  const open = Effect.gen(function* () {
    const sessions = yield* SessionV2.Service
    const delegation = yield* SessionDelegation.Service
    const parent = yield* sessions.create({ id: input.parentID, location })
    return { parent, receipt: yield* delegation.open(input) }
  })
  const opened = await Effect.runPromise(Effect.scoped(Effect.provide(open, home)))
  const again = await Effect.runPromise(
    Effect.scoped(Effect.provide(Effect.gen(function* () {
      return yield* (yield* SessionDelegation.Service).open(input)
    }), home)),
  )
  expect(again).toEqual(opened.receipt)
  const serialized = await Effect.runPromise(
    Effect.scoped(Effect.provide(Effect.gen(function* () {
      return (yield* (yield* Database.Service).db
        .select()
        .from(EventTable)
        .where(eq(EventTable.aggregate_id, opened.receipt.childID))
        .all()
        .pipe(Effect.orDie)).map((event) => ({
        id: event.id,
        aggregateID: event.aggregate_id,
        seq: event.seq,
        type: event.type,
        data: event.data,
      }))
    }), home)),
  )
  const replay = AppNodeBuilder.build(
    LayerNode.group([Database.node, EventV2.node, SessionProjector.node, SessionStore.node, SessionDelegation.node]),
    [
      [Database.node, Database.layerFromPath(path.join(tmp.path, "replay.sqlite"))],
      [ProjectV2.node, projects],
      [SessionExecution.node, SessionExecution.noopLayer],
    ],
  )
  await Effect.runPromise(
    Effect.scoped(Effect.provide(Effect.gen(function* () {
      const db = (yield* Database.Service).db
      const events = yield* EventV2.Service
      const store = yield* SessionStore.Service
      yield* db
        .insert(ProjectTable)
        .values({ id: ProjectV2.ID.global, worktree: location.directory, sandboxes: [] })
        .onConflictDoNothing()
        .run()
        .pipe(Effect.orDie)
      expect(yield* events.replayAll(serialized)).toBe(opened.receipt.childID)
      expect(yield* store.get(opened.receipt.childID)).toMatchObject({ parentID: opened.parent.id })
      expect(yield* db.select().from(SessionDelegationTable).all().pipe(Effect.orDie)).toEqual([])
      const missing = yield* (yield* SessionDelegation.Service).get(opened.receipt.id).pipe(Effect.flip)
      expect(missing._tag).toBe("SessionDelegation.NotFoundError")
    }), replay)),
  )
})
