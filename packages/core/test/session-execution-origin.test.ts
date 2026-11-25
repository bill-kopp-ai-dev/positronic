import { describe, expect, it } from "bun:test"
import { Effect } from "effect"
import { SessionExecutionOrigin } from "../src/session/execution-origin"
import { SessionMessage } from "../src/session/message"
import { SessionSchema } from "../src/session/schema"

describe("SessionExecutionOrigin", () => {
  it("keeps a single schedule origin and all promoted input identities", () => {
    const first = SessionMessage.ID.make("msg_schedule_a")
    const second = SessionMessage.ID.make("msg_schedule_b")
    const origin = SessionExecutionOrigin.fromInputs([
      { id: first, origin: { type: "schedule", scheduleID: "schedule", runID: "run" } },
      { id: second, origin: { type: "schedule", scheduleID: "schedule", runID: "run" } },
    ])

    expect(origin?.origin).toEqual({ type: "schedule", scheduleID: "schedule", runID: "run" })
    expect(origin?.inputIDs).toEqual([first, second])
  })

  it("does not manufacture authority for mixed origins", () => {
    const origin = SessionExecutionOrigin.fromInputs([
      { id: SessionMessage.ID.make("msg_human"), origin: { type: "human" } },
      { id: SessionMessage.ID.make("msg_schedule"), origin: { type: "schedule", scheduleID: "schedule", runID: "run" } },
    ])

    expect(origin?.ambiguous).toBe(true)
    expect(origin?.origin).toBeUndefined()
  })

  it("allows an adapter to observe tool boundaries without changing execution", async () => {
    const events: SessionExecutionOrigin.ToolEvent[] = []
    const origin: SessionExecutionOrigin.ContextValue = {
      origin: { type: "schedule", scheduleID: "schedule", runID: "run" },
      ambiguous: false,
      inputIDs: [SessionMessage.ID.make("msg_schedule")],
      tool: (event) => Effect.sync(() => void events.push(event)),
    }

    await Effect.runPromise(origin.tool({
      phase: "started",
      sessionID: SessionSchema.ID.make("ses_origin"),
      assistantMessageID: "msg_assistant",
      callID: "call_1",
      toolName: "runtime_capabilities",
    }))
    await Effect.runPromise(origin.tool({
      phase: "settled",
      sessionID: SessionSchema.ID.make("ses_origin"),
      assistantMessageID: "msg_assistant",
      callID: "call_1",
      toolName: "runtime_capabilities",
    }))

    expect(events.map((event) => event.phase)).toEqual(["started", "settled"])
    expect(events.every((event) => event.callID === "call_1")).toBe(true)
  })
})
