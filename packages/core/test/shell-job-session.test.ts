import { describe, expect } from "bun:test"
import { Effect, Layer } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { eq } from "drizzle-orm"
import { Database } from "@opencode-ai/core/database/database"
import { AppNodeBuilder } from "@opencode-ai/core/effect/app-node-builder"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { EventV2 } from "@opencode-ai/core/event"
import { AppProcess } from "@opencode-ai/core/process"
import { BackgroundJob } from "@opencode-ai/core/background-job"
import { Project } from "@opencode-ai/core/project"
import { ProjectTable } from "@opencode-ai/core/project/sql"
import { AbsolutePath } from "@opencode-ai/core/schema"
import { SessionV2 } from "@opencode-ai/core/session"
import { Prompt } from "@opencode-ai/core/session/prompt"
import { SessionMessage } from "@opencode-ai/core/session/message"
import { SessionProjector } from "@opencode-ai/core/session/projector"
import { SessionExecution } from "@opencode-ai/core/session/execution"
import { SessionStore } from "@opencode-ai/core/session/store"
import { SessionTable } from "@opencode-ai/core/session/sql"
import { ShellJobReceipt } from "@opencode-ai/core/shell-job-receipt"
import { ShellSupervisor } from "@opencode-ai/core/shell-supervisor"
import { tmpdir } from "./fixture/tmpdir"
import { testEffect } from "./lib/effect"

const wakeCalls: SessionV2.ID[] = []
const execution = Layer.succeed(
  SessionExecution.Service,
  SessionExecution.Service.of({
    active: Effect.sync(() => new Set<SessionV2.ID>()),
    resume: () => Effect.void,
    interrupt: () => Effect.void,
    wake: (sessionID) =>
      Effect.sync(() => {
        wakeCalls.push(sessionID)
      }),
  }),
)

const it = testEffect(
  Layer.mergeAll(
    AppNodeBuilder.build(
      LayerNode.group([Database.node, EventV2.node, SessionProjector.node, SessionStore.node, SessionV2.node]),
      [[SessionExecution.node, execution]],
    ),
    LayerNode.compile(AppProcess.node),
    LayerNode.compile(BackgroundJob.node),
  ),
)

describe("background shell and session input", () => {
  if (process.platform === "win32") return
  it.live("admits a new session input while a shell job is running and does not wake when it ends", () =>
    Effect.acquireUseRelease(
      Effect.promise(() => tmpdir()),
      (tmp) =>
        Effect.gen(function* () {
          const sessionID = SessionV2.ID.make(`ses_shell_input_${Date.now()}`)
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
              slug: "test",
              directory: "/project",
              title: "test",
              version: "test",
            })
            .run()
            .pipe(Effect.orDie)
          const supervisor = yield* ShellSupervisor.make({ killGrace: "200 millis", shutdownWait: "1 second" })
          const launched = yield* supervisor.launch({
            directory: tmp.path,
            id: "shell-while-input",
            owner: { type: "session", sessionID },
            location: tmp.path,
            toolCallID: "call-shell-while-input",
            commandText: "sleep 30",
            command: ChildProcess.make("sleep", ["30"], { detached: true }),
            wait: "50 millis",
            deadline: "30 seconds",
          })
          expect(launched.outcome).toBe("running")
          wakeCalls.length = 0
          const session = yield* SessionV2.Service
          const messageID = SessionMessage.ID.create()
          yield* session.prompt({ sessionID, id: messageID, prompt: Prompt.make({ text: "continue while the shell runs" }) })
          expect(wakeCalls).toEqual([sessionID])
          expect((yield* ShellJobReceipt.get(tmp.path, "shell-while-input", Date.now()))?.state).toBe("running")
          const cancelled = yield* supervisor.cancel(tmp.path, "shell-while-input")
          expect(cancelled?.state).toBe("cancelled")
          expect(wakeCalls).toEqual([sessionID])
          expect(
            yield* db.select().from(SessionTable).where(eq(SessionTable.id, sessionID)).get().pipe(Effect.orDie),
          ).toBeDefined()
        }),
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    ),
    15_000,
  )
})
