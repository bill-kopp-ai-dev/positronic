import { SessionIdleBoundary } from "@opencode-ai/core/session/idle-boundary"
import { Effect, Layer } from "effect"

/** Positronic idle boundary. Goal continuation stays off, so the hook observes and refuses. */
export const layer = Layer.succeed(
  SessionIdleBoundary.Service,
  SessionIdleBoundary.Service.of({
    observe: () => Effect.succeed(false),
  }),
)

export * as GoalIdleBoundary from "./goal-idle-boundary"
