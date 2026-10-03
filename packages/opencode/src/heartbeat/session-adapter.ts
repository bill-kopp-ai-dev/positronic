import { Effect, Exit, Option, Schema } from "effect"
import { Heartbeat } from "@positronic/heartbeat"
import type { Definition } from "@positronic/heartbeat/schema"
import { InstanceStore } from "@/project/instance-store"
import { Session } from "@/session/session"
import { SessionID } from "@/session/schema"
import { SessionStatus } from "@/session/status"
import { SessionPrompt } from "@/session/prompt"
import { SessionRunState } from "@/session/run-state"
import { resolve } from "node:path"
import { statSync } from "node:fs"

export const dispatch = Effect.fn("Heartbeat.dispatch")(function* (definition: Definition) {
  const heartbeat = yield* Heartbeat.Service
  const instances = yield* InstanceStore.Service
  const sessionID = Schema.decodeUnknownSync(SessionID)(definition.sessionID)
  const now = Date.now()
  const directoryStat = yield* Effect.try({
    try: () => statSync(definition.directory),
    catch: () => new Error("invalid-directory"),
  }).pipe(Effect.option)
  if (Option.isNone(directoryStat) || !directoryStat.value.isDirectory()) {
    yield* heartbeat.skipAndPauseDue(definition.sessionID, now, "invalid-directory", definition.revision)
    return
  }

  const attempt = instances.provide({ directory: definition.directory }, Effect.gen(function* () {
    const sessions = yield* Session.Service
    const status = yield* SessionStatus.Service
    const state = yield* SessionRunState.Service
    const prompt = yield* SessionPrompt.Service

    const target = yield* sessions.get(sessionID).pipe(Effect.option)
    if (Option.isNone(target) || target.value.time.archived ||
        resolve(target.value.directory) !== definition.directory) {
      yield* heartbeat.skipAndPauseDue(definition.sessionID, now, "invalid-session", definition.revision)
      return
    }
    if ((yield* status.get(sessionID)).type !== "idle") return
    const admission = yield* Effect.exit(state.assertNotBusy(sessionID))
    if (Exit.isFailure(admission)) return
    const run = yield* heartbeat.claimDue(definition.sessionID, now)
    if (!run) return

    let entered = false
    const result = yield* prompt.promptIfIdle({
      sessionID,
      parts: [{
        type: "text", synthetic: true,
        text: `[Heartbeat — recurring instruction, every ${definition.everyMs}ms]\n${definition.prompt}`,
        metadata: { positronicSource: "heartbeat", heartbeatRunID: run.id },
      }],
    }, Effect.gen(function* () {
      entered = yield* heartbeat.markEntered(run.id).pipe(Effect.orDie)
      if (!entered) return yield* Effect.die(new Error("stale heartbeat definition"))
    })).pipe(Effect.timeoutOption("10 minutes"), Effect.exit)

    if (!entered) {
      // markEntered has already finalized a stale run; a busy race needs a refund.
      yield* heartbeat.refundClaim(run.id)
      return
    }
    if (Exit.isSuccess(result) && Option.isSome(result.value)) {
      yield* heartbeat.completeRun(run.id, "succeeded")
      return
    }
    // Only cancel if our heartbeat actually owns the running turn. If we got
    // here via entered=true then `markEntered` flipped the session to
    // "running" for this run; if a user turn slipped in between the
    // promptIfIdle admit and `markEntered`, it would have raced and we would
    // already have returned above with `entered=false`. So once entered is
    // true, the turn in progress is the one we triggered.
    if (Exit.isSuccess(result) && Option.isNone(result.value)) yield* prompt.cancel(sessionID)
    yield* heartbeat.completeRun(run.id, "failed", Exit.isSuccess(result) ? "timeout" : "turn-failed")
  }))

  const exit = yield* Effect.exit(attempt)
  if (Exit.isFailure(exit)) {
    yield* Effect.logError("heartbeat dispatch failed", { sessionID: definition.sessionID, cause: exit.cause })
    // A directory that cannot be loaded cannot be dispatched; pause it to prevent a hot loop.
    // Pass `definition.revision` as `expectedRevision` so a concurrent `set`
    // that already moved past this revision is not silently paused.
    yield* heartbeat
      .skipAndPauseDue(definition.sessionID, now, "invalid-directory", definition.revision)
      .pipe(Effect.ignore)
  }
})
