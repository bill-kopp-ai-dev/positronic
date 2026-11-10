import { afterAll, expect, test } from "bun:test"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Deferred, Effect, Fiber, Layer } from "effect"
import { Database } from "@opencode-ai/core/database/database"
import { AppNodeBuilder } from "@opencode-ai/core/effect/app-node-builder"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { Project } from "@opencode-ai/core/project"
import { ProjectTable } from "@opencode-ai/core/project/sql"
import { AbsolutePath } from "@opencode-ai/core/schema"
import { SessionV2 } from "@opencode-ai/core/session"
import { SessionAdmission } from "@opencode-ai/core/session/admission"
import { SessionExecution } from "@opencode-ai/core/session/execution"
import { SessionExecutionLocal } from "@opencode-ai/core/session/execution/local"
import { SessionInput } from "@opencode-ai/core/session/input"
import { SessionMessage } from "@opencode-ai/core/session/message"
import { SessionRunner } from "@opencode-ai/core/session/runner"
import { SessionRunnerLLM } from "@opencode-ai/core/session/runner/llm"
import { Prompt } from "@opencode-ai/core/session/prompt"
import { SessionTable } from "@opencode-ai/core/session/sql"
import { UpdateBarrier } from "@positronic/mcp-docker/update-barrier"
import { UpdateAdmission } from "../src/positronic/runtime/update-admission"
import { testEffect } from "./lib/effect"

const directory = mkdtempSync(join(tmpdir(), "positronic-v2-admission-"))
afterAll(() => rmSync(directory, { recursive: true, force: true }))
const barrier = new UpdateBarrier.Barrier(directory)
const it = testEffect(AppNodeBuilder.build(LayerNode.group([Database.node, SessionV2.node]), [
  [SessionAdmission.node, UpdateAdmission.layer(directory)],
  [SessionExecution.node, SessionExecutionLocal.node],
]))

it.live("real barrier rejects V2 admission and resume without losing prior pending input", () =>
  Effect.gen(function* () {
    const database = yield* Database.Service
    const session = yield* SessionV2.Service
    const sessionID = SessionV2.ID.make("ses_update_barrier")
    yield* database.db.insert(ProjectTable).values({
      id: Project.ID.global, worktree: AbsolutePath.make("/project"), sandboxes: [],
    }).onConflictDoNothing().run().pipe(Effect.orDie)
    yield* database.db.insert(SessionTable).values({
      id: sessionID, project_id: Project.ID.global, slug: "test", directory: "/project", title: "test", version: "test",
    }).onConflictDoNothing().run().pipe(Effect.orDie)
    const pending = yield* session.prompt({ sessionID, prompt: Prompt.make({ text: "pending" }), resume: false })
    yield* Effect.promise(() => barrier.install("update"))
    const id = SessionMessage.ID.create()
    expect(yield* Effect.flip(session.prompt({ sessionID, id, prompt: Prompt.make({ text: "blocked" }) }))).toBeInstanceOf(SessionAdmission.Closed)
    expect(yield* Effect.flip(session.resume(sessionID))).toBeInstanceOf(SessionAdmission.Closed)
    expect(yield* SessionInput.find(database.db, id)).toBeUndefined()
    expect(yield* SessionInput.find(database.db, pending.id)).toBeDefined()
    expect(yield* Effect.promise(() => barrier.drained("update"))).toBe(true)
    yield* Effect.promise(() => barrier.release("update"))
  }),
)

test("V2 execution holds its lease until the runner stops", async () => {
  await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const started = yield* Deferred.make<void>()
    const finish = yield* Deferred.make<void>()
    const runner = Layer.succeed(SessionRunner.Service, SessionRunner.Service.of({
      run: () => Deferred.succeed(started, undefined).pipe(Effect.andThen(Deferred.await(finish))),
    }))
    const app = AppNodeBuilder.build(LayerNode.group([Database.node, SessionV2.node]), [
      [SessionAdmission.node, UpdateAdmission.layer(directory)],
      [SessionExecution.node, SessionExecutionLocal.node],
      [SessionRunnerLLM.node, runner],
    ])
    yield* Effect.gen(function* () {
      const database = yield* Database.Service
      const session = yield* SessionV2.Service
      const sessionID = SessionV2.ID.make("ses_update_running")
      yield* database.db.insert(ProjectTable).values({
        id: Project.ID.global, worktree: AbsolutePath.make(directory), sandboxes: [],
      }).onConflictDoNothing().run().pipe(Effect.orDie)
      yield* database.db.insert(SessionTable).values({
        id: sessionID, project_id: Project.ID.global, slug: "test", directory, title: "test", version: "test",
      }).onConflictDoNothing().run().pipe(Effect.orDie)
      const running = yield* session.resume(sessionID).pipe(Effect.forkChild)
      yield* Deferred.await(started)
      yield* Effect.promise(() => barrier.install("update"))
      expect(yield* Effect.promise(() => barrier.drained("update"))).toBe(false)
      yield* Deferred.succeed(finish, undefined)
      yield* Fiber.join(running)
      expect(yield* Effect.promise(() => barrier.drained("update"))).toBe(true)
      yield* Effect.promise(() => barrier.release("update"))
    }).pipe(Effect.provide(app))
  })))
})
