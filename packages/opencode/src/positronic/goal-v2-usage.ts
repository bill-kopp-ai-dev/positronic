import { EventV2 } from "@opencode-ai/core/event"
import { SessionEvent } from "@opencode-ai/core/session/event"
import { Goal } from "@positronic/goal"
import { Effect, Layer, Stream } from "effect"

/** Execution usage for one settled V2 step. Review usage uses the same operation shape with kind `review`. */
export function executionUsage(event: {
  readonly assistantMessageID: string
  readonly tokens: {
    readonly input: number
    readonly output: number
    readonly reasoning: number
    readonly cache: { readonly read: number; readonly write: number }
  }
}): Goal.Schema.GoalUsage {
  const total =
    event.tokens.input +
    event.tokens.output +
    event.tokens.reasoning +
    event.tokens.cache.read +
    event.tokens.cache.write
  return {
    turns: 1,
    tokens: Number.isFinite(total) ? Math.max(0, Math.round(total)) : 0,
    operationID: event.assistantMessageID,
    kind: "execution",
  }
}

export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const events = yield* EventV2.Service
    const goal = yield* Goal.Service
    yield* events.subscribe(SessionEvent.Step.Ended).pipe(
      Stream.runForEach((event) =>
        goal.recordUsage(event.data.sessionID, executionUsage(event.data)).pipe(
          Effect.catch((cause) =>
            cause.reason === "missing"
              ? Effect.void
              : Effect.logWarning("could not record v2 goal usage", {
                  sessionID: event.data.sessionID,
                  reason: cause.reason,
                }),
          ),
        ),
      ),
      Effect.forkScoped,
    )
  }),
)

export * as GoalV2Usage from "./goal-v2-usage"
