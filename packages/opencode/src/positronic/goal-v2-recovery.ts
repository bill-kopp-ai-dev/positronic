import { SessionV2 } from "@opencode-ai/core/session"
import { Goal } from "@positronic/goal"
import { Effect, Layer } from "effect"
import { continuationMessageID, recoverStoredReviews, type ReviewAdmission } from "./goal-review"

/** One startup pass. A pending admitted continuation is resumed once. */
export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const goal = yield* Goal.Service
    const sessions = yield* SessionV2.Service
    yield* Effect.gen(function* () {
      const ids = yield* goal.sessions()
      yield* recoverStoredReviews(
        ids,
        {
          read: (sessionID) => goal.read(sessionID),
          saveReview: (sessionID, receipt) => goal.saveReview(sessionID, receipt),
          recordUsage: (sessionID, usage) => goal.recordUsage(sessionID, usage),
          pause: (sessionID, reason) => goal.pause(sessionID, reason),
          complete: (sessionID, evidence) => goal.complete(sessionID, evidence),
          history: () => Effect.succeed(""),
          prepare: () => Effect.succeed(false),
          call: () => Effect.die("startup recovery must not call the reviewer"),
          admission: (row) => admissionFromSession(sessions, row),
        },
        (sessionID) =>
          sessions.resume(SessionV2.ID.make(sessionID)).pipe(
            Effect.asVoid,
            Effect.catch(() => Effect.void),
          ),
      )
    }).pipe(
      Effect.catch((cause) => Effect.logWarning("could not recover goal continuations", { reason: cause.reason })),
      Effect.forkScoped,
    )
  }),
)

function admissionFromSession(sessions: SessionV2.Interface, row: ReviewAdmission) {
  return sessions.input(continuationMessageID(row.origin.decisionID)).pipe(
    Effect.map((existing) => {
      if (!existing || existing.disposition !== undefined) return "missing" as const
      if (existing.promotedSeq !== undefined) return "promoted" as const
      return "pending" as const
    }),
    Effect.catch(() => Effect.succeed("missing" as const)),
  )
}

export * as GoalV2Recovery from "./goal-v2-recovery"
