import { Context, Effect, Schema } from "effect"
import { Origin } from "@opencode-ai/schema/session-input"
import type { SessionMessage } from "./message"
import { SessionSchema } from "./schema"

export { Origin }

export const ToolEvent = Schema.Struct({
  phase: Schema.Literals(["started", "settled"]),
  sessionID: SessionSchema.ID,
  assistantMessageID: Schema.String,
  callID: Schema.String,
  toolName: Schema.String,
})
export type ToolEvent = typeof ToolEvent.Type

export interface ContextValue {
  readonly origin?: Origin
  readonly ambiguous: boolean
  readonly inputIDs: readonly SessionMessage.ID[]
  readonly tool: (event: ToolEvent) => Effect.Effect<void>
}

/** Core boundary for attributing provider and tool work to a promoted input. */
export const Current = Context.Reference<ContextValue | undefined>("@opencode/v2/SessionExecutionOrigin", {
  defaultValue: () => undefined,
})

export function fromInputs(
  inputs: ReadonlyArray<{ readonly id: SessionMessage.ID; readonly origin?: Origin }>,
): ContextValue | undefined {
  if (inputs.length === 0) return undefined
  const origins = inputs.map((input) => input.origin ?? { type: "human" as const })
  const first = origins[0]
  if (!first) return undefined
  if (origins.some((origin) => JSON.stringify(origin) !== JSON.stringify(first))) {
    return { ambiguous: true, inputIDs: inputs.map((input) => input.id), tool: () => Effect.void }
  }
  return {
    origin: first,
    ambiguous: false,
    inputIDs: inputs.map((input) => input.id),
    tool: () => Effect.void,
  }
}

export * as SessionExecutionOrigin from "./execution-origin"
