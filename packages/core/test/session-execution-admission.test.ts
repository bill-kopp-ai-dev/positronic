import { expect } from "bun:test"
import { Effect, Layer } from "effect"
import { AppNodeBuilder } from "@opencode-ai/core/effect/app-node-builder"
import { SessionAdmission } from "@opencode-ai/core/session/admission"
import { SessionExecution } from "@opencode-ai/core/session/execution"
import { SessionExecutionLocal } from "@opencode-ai/core/session/execution/local"
import { SessionV2 } from "@opencode-ai/core/session"
import { testEffect } from "./lib/effect"

const blocked = Layer.succeed(SessionAdmission.Service, SessionAdmission.Service.of({
  acquire: () => Effect.fail(new SessionAdmission.Closed({ reason: "update in progress" })),
  closed: Effect.succeed(true),
}))
const it = testEffect(AppNodeBuilder.build(SessionExecutionLocal.node, [[SessionAdmission.node, blocked]]))

it.effect("refuses to start a resumed drain before looking up or running the session", () =>
  Effect.gen(function* () {
    const execution = yield* SessionExecution.Service
    const error = yield* Effect.flip(execution.resume(SessionV2.ID.make("ses_missing")))
    expect(error).toBeInstanceOf(SessionAdmission.Closed)
    expect(yield* execution.active).toEqual(new Set())
  }),
)
