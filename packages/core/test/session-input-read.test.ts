import { describe, expect } from "bun:test"
import { Effect, Layer } from "effect"
import { Database } from "@opencode-ai/core/database/database"
import { AppNodeBuilder } from "@opencode-ai/core/effect/app-node-builder"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { EventV2 } from "@opencode-ai/core/event"
import { Project } from "@opencode-ai/core/project"
import { ProjectTable } from "@opencode-ai/core/project/sql"
import { AbsolutePath } from "@opencode-ai/core/schema"
import { SessionV2 } from "@opencode-ai/core/session"
import { SessionExecution } from "@opencode-ai/core/session/execution"
import { SessionInput } from "@opencode-ai/core/session/input"
import { Prompt } from "@opencode-ai/core/session/prompt"
import { SessionMessage } from "@opencode-ai/core/session/message"
import { SessionProjector } from "@opencode-ai/core/session/projector"
import { SessionStore } from "@opencode-ai/core/session/store"
import { SessionTable } from "@opencode-ai/core/session/sql"
import { testEffect } from "./lib/effect"

const execution = Layer.succeed(
  SessionExecution.Service,
  SessionExecution.Service.of({
    active: Effect.sync(() => new Set<SessionV2.ID>()),
    resume: () => Effect.void,
    interrupt: () => Effect.void,
    wake: () => Effect.void,
  }),
)
const it = testEffect(
  AppNodeBuilder.build(
    LayerNode.group([Database.node, EventV2.node, SessionProjector.node, SessionStore.node, SessionV2.node]),
    [[SessionExecution.node, execution]],
  ),
)

const sessionID = SessionV2.ID.make("ses_input_read")

const setup = Effect.gen(function* () {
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
      slug: "input-read",
      directory: "/project",
      title: "input read",
      version: "test",
    })
    .onConflictDoNothing()
    .run()
    .pipe(Effect.orDie)
})

describe("SessionInput reads", () => {
  it.effect("separates the inputs a session owes from the ones it settled", () =>
    Effect.gen(function* () {
      yield* setup
      const session = yield* SessionV2.Service
      const events = yield* EventV2.Service
      const { db } = yield* Database.Service

      const pending = yield* session.prompt({
        sessionID,
        prompt: Prompt.make({ text: "waiting" }),
        delivery: "queue",
        resume: false,
      })
      const scheduled = yield* session.prompt({
        sessionID,
        prompt: Prompt.make({ text: "scheduled" }),
        origin: { type: "schedule", scheduleID: "sch_1", runID: "run_1" },
        resume: false,
      })
      const promoted = yield* session.prompt({
        sessionID,
        prompt: Prompt.make({ text: "promoted" }),
        resume: false,
      })
      const disposed = yield* session.prompt({
        sessionID,
        prompt: Prompt.make({ text: "disposed" }),
        resume: false,
      })

      yield* SessionInput.promoteSelected(db, events, sessionID, [promoted.id])
      yield* SessionInput.dispose(db, events, {
        sessionID,
        id: disposed.id,
        disposition: "skipped",
        reason: "delegation-cancel",
      })

      const pendingList = yield* SessionInput.listPending(db, sessionID, 10)
      const settledList = yield* SessionInput.listSettled(db, sessionID, 10)
      expect(pendingList.map((input) => input.id)).toEqual([pending.id, scheduled.id])
      expect(pendingList.find((input) => input.id === scheduled.id)?.origin).toEqual({
        type: "schedule",
        scheduleID: "sch_1",
        runID: "run_1",
      })
      expect(settledList.map((input) => input.id).sort()).toEqual([disposed.id, promoted.id].sort())
      expect(settledList.find((input) => input.id === disposed.id)?.disposition).toBe("skipped")
      expect(yield* SessionInput.countPending(db, sessionID)).toBe(2)
      expect(yield* SessionInput.countSettled(db, sessionID)).toBe(2)
    }),
  )

  it.effect("keeps the count of a capped read honest", () =>
    Effect.gen(function* () {
      yield* setup
      const session = yield* SessionV2.Service
      const { db } = yield* Database.Service
      const first = yield* session.prompt({ sessionID, prompt: Prompt.make({ text: "one" }), resume: false })
      const second = yield* session.prompt({ sessionID, prompt: Prompt.make({ text: "two" }), resume: false })
      expect(first.id).not.toBe(second.id)

      const capped = yield* SessionInput.listPending(db, sessionID, 1)
      expect(capped).toHaveLength(1)
      expect(yield* SessionInput.countPending(db, sessionID)).toBeGreaterThan(capped.length)
    }),
  )
})
