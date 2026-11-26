import { describe, expect } from "bun:test"
import { Effect, Layer } from "effect"
import { ShellJobDelivery } from "@opencode-ai/core/shell-job-delivery"
import { ShellJobReceipt } from "@opencode-ai/core/shell-job-receipt"
import { tmpdir } from "./fixture/tmpdir"
import { testEffect } from "./lib/effect"

const it = testEffect(Layer.empty)

describe("ShellJobDelivery", () => {
  it.effect("attaches a terminal result once and keeps the uncertain phrase", () =>
    Effect.acquireUseRelease(
      Effect.promise(() => tmpdir()),
      (tmp) =>
        Effect.gen(function* () {
          const owner = { type: "session" as const, sessionID: "ses_delivery" }
          yield* ShellJobReceipt.reserve(tmp.path, {
            id: "job",
            owner,
            location: "/work",
            toolCallID: "call-1",
            command: "printf hidden-command",
            now: 1,
          })
          yield* ShellJobReceipt.transition(tmp.path, "job", "running", 2)
          yield* ShellJobReceipt.appendOutput(tmp.path, "job", new TextEncoder().encode("visible"))
          const uncertain = yield* ShellJobReceipt.transition(tmp.path, "job", "uncertain", 3, { reason: "identity" })
          expect(yield* ShellJobDelivery.attach(tmp.path, uncertain)).toBe("created")
          expect(yield* ShellJobDelivery.attach(tmp.path, uncertain)).toBe("kept")
          const delivery = yield* ShellJobDelivery.read(tmp.path, "job")
          expect(delivery).toMatchObject({
            toolCallID: "call-1",
            sessionID: "ses_delivery",
            state: "uncertain",
            output: "visible",
            phrase: ShellJobDelivery.UNCERTAIN_PHRASE,
          })
          expect(JSON.stringify(delivery)).not.toContain("hidden-command")
        }),
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    ),
  )
})
