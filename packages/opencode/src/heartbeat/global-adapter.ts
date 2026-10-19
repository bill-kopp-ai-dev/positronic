import { mkdirSync } from "node:fs"
import { Effect, Exit, Option } from "effect"
import { Heartbeat } from "@positronic/heartbeat"
import type { Definition } from "@positronic/heartbeat/schema"
import { Paths } from "@positronic/projects"
import { InstanceStore } from "@/project/instance-store"
import { Session } from "@/session/session"
import { SessionID } from "@/session/schema"
import { SessionStatus } from "@/session/status"
import { SessionPrompt } from "@/session/prompt"
import { SessionRunState } from "@/session/run-state"
import { DreamJournal } from "@/positronic/journal/dream-journal"
import { JournalMaintenanceRuntime } from "@/positronic/journal/maintenance-runtime"

const home = Paths.resolvePositronicPaths().home
const marker = "global"

export const dispatch = Effect.fn("Heartbeat.dispatchGlobal")(function* (definition: Definition) {
  const heartbeat = yield* Heartbeat.Service
  const instances = yield* InstanceStore.Service
  const journal = yield* DreamJournal.Service
  const maintenance = yield* JournalMaintenanceRuntime.Service
  const now = Date.now()
  const prepared = yield* Effect.exit(Effect.try({ try: () => mkdirSync(home, { recursive: true, mode: 0o700 }),
    catch: () => new Error("invalid-global-home") }))
  if (Exit.isFailure(prepared)) {
    yield* heartbeat.skipAndPauseDue(now, "invalid-global-home", definition.revision)
    return
  }

  let claimedRunID: string | undefined
  let enteredRun = false
  let taskFailed = false
  const attempt = instances.provide({ directory: home }, Effect.gen(function* () {
    const sessions = yield* Session.Service
    const status = yield* SessionStatus.Service
    const state = yield* SessionRunState.Service
    const prompt = yield* SessionPrompt.Service
    const stored = yield* heartbeat.executionSession()
    const candidate = stored ? yield* sessions.get(SessionID.make(stored)).pipe(Effect.option) : Option.none<Session.Info>()
    const valid = Option.isSome(candidate) && !candidate.value.time.archived &&
      candidate.value.directory === home && candidate.value.metadata?.positronicHeartbeat === marker &&
      candidate.value.metadata?.positronicHeartbeatHome === home
    const marked = (yield* sessions.listGlobal({
      directory: home, archived: true, search: "Positronic global heartbeat (internal)", limit: 100,
    })).filter((item) => !item.time.archived && item.metadata?.positronicHeartbeat === marker &&
      item.metadata?.positronicHeartbeatHome === home)
    const found = valid ? candidate.value : marked.toSorted((a, b) => a.time.created - b.time.created)[0]
    const target = found ?? (yield* sessions.create({
      title: "Positronic global heartbeat (internal)",
      metadata: { positronicHeartbeat: marker, positronicHeartbeatHome: home },
    }))
    for (const duplicate of marked) {
      if (duplicate.id !== target.id && (yield* status.get(duplicate.id)).type === "idle")
        yield* sessions.setArchived({ sessionID: duplicate.id, time: Date.now() })
    }
    if (stored !== target.id) yield* heartbeat.setExecutionSession(target.id)
    const sessionID = target.id
    if ((yield* status.get(sessionID)).type !== "idle") return
    if (Exit.isFailure(yield* Effect.exit(state.assertNotBusy(sessionID)))) return
    const run = yield* heartbeat.claimDue(now)
    if (!run) return
    claimedRunID = run.id

    const result = yield* prompt.promptIfIdle({
      sessionID,
      parts: [{
        type: "text", synthetic: true,
        text: `[Positronic global heartbeat — recurring instruction, every ${definition.everyMs}ms]\n` +
          `This is the internal global agent session. Work on global priorities; do not assume an open project is the target. ` +
          `The optional journaling-dream-worker task is server managed; do not start Dream or append snapshots on its behalf. ` +
          `Do not send a response to another conversation or external channel automatically.\n${definition.prompt}`,
        metadata: { positronicSource: "heartbeat", heartbeatRunID: run.id },
      }],
    }, Effect.gen(function* () {
      enteredRun = yield* heartbeat.markEntered(run.id).pipe(Effect.orDie)
      if (!enteredRun) return yield* Effect.die(new Error("stale heartbeat definition"))
      const result = yield* journal.dispatch(sessionID).pipe(Effect.exit)
      taskFailed = Exit.isFailure(result) || result.value.state === "failed"
      const care = yield* maintenance.dispatch(sessionID).pipe(Effect.exit)
      taskFailed ||= Exit.isFailure(care) || care.value.some((task) => task.state === "failed")
    })).pipe(Effect.timeoutOption("10 minutes"), Effect.exit)

    if (!enteredRun) {
      yield* heartbeat.refundClaim(run.id)
      return
    }
    if (Exit.isSuccess(result) && Option.isSome(result.value)) {
      yield* heartbeat.completeRun(run.id, taskFailed ? "failed" : "succeeded", taskFailed ? "journal-task-suspended" : undefined)
      return
    }
    if (Exit.isSuccess(result) && Option.isNone(result.value)) yield* prompt.cancel(sessionID)
    yield* heartbeat.completeRun(run.id, "failed", Exit.isSuccess(result) ? "timeout" : "turn-failed")
  }))

  const exit = yield* Effect.exit(attempt)
  if (Exit.isFailure(exit)) {
    yield* Effect.logError("global heartbeat dispatch failed", { cause: exit.cause })
    if (claimedRunID) {
      if (enteredRun) yield* heartbeat.completeRun(claimedRunID, "failed", "dispatch-failed").pipe(Effect.ignore)
      else yield* heartbeat.refundClaim(claimedRunID).pipe(Effect.ignore)
    }
    yield* heartbeat.skipAndPauseDue(now, "execution-unavailable", definition.revision).pipe(Effect.ignore)
  }
})
