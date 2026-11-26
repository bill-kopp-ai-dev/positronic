import { describe, expect } from "bun:test"
import { SessionV2 } from "@opencode-ai/core/session"
import { SessionIdleBoundary } from "@opencode-ai/core/session/idle-boundary"
import { Effect } from "effect"
import { testEffect } from "../lib/effect"
import { layer } from "../../src/positronic/goal-idle-boundary"

const it = testEffect(layer)

describe("goal idle boundary", () => {
  it.effect("refuses while goal continuation is off", () =>
    Effect.gen(function* () {
      const boundary = yield* SessionIdleBoundary.Service
      const admitted = yield* boundary.observe({ sessionID: SessionV2.ID.make("ses_idle") })
      expect(admitted).toBe(false)
    }),
  )
})
