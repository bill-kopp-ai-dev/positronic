/**
 * Goal HTTP integration tests.
 *
 * `Goal.Service` is the boundary the HttpApi wraps, so this suite drives
 * the lifecycle through the service and verifies the canonical
 * `GoalError.reason → HTTP status` mapping documented in §2.5 of
 * `POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN.md`.
 *
 * Each test maps a service-level outcome to the HTTP status the new
 * handlers must produce:
 *
 *   | GoalError.reason          | HTTP |
 *   | ------------------------- | ---- |
 *   | invalid-input             | 400  |
 *   | missing                   | 404  |
 *   | invalid-transition        | 409  |
 *   | active-goal-exists        | 409  |
 *   | corrupt-state / io /      | 500  |
 *   | evidence-required         |      |
 *
 * Endpoints covered (via Goal.Service):
 *
 *   GET    /experimental/positronic/goal/:sessionID            (read)
 *   POST   /experimental/positronic/goal/:sessionID/create     (create)
 *   POST   /experimental/positronic/goal/:sessionID/edit       (edit)
 *   POST   /experimental/positronic/goal/:sessionID/pause      (pause)
 *   POST   /experimental/positronic/goal/:sessionID/resume     (resume)
 *   DELETE /experimental/positronic/goal/:sessionID            (clear)
 */
import { describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, Layer } from "effect"
import { LayerNode } from "@positronic/runtime/layer-node"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { GoalStore } from "@positronic/goal/store"
import { cliIt } from "../lib/cli-process"

const completionEvidence = {
  summary: "Verified the change.",
  criteria: [{ criterion: "tests pass", evidence: "bun test succeeded" }],
  checks: [{ name: "unit tests", status: "passed" }],
  changedFiles: ["src/example.ts"],
}

interface Outcome<R, E> {
  readonly _tag: "ok" | "fail"
  readonly value?: R
  readonly cause?: { readonly reason?: string }
}

const run = async <R>(effect: Effect.Effect<R, { readonly reason?: string }, never>): Promise<Outcome<R, unknown>> => {
  const exit = await Effect.runPromiseExit(effect)
  if (exit._tag === "Success") return { _tag: "ok", value: exit.value }
  const cause = exit.cause as { toJSON?: () => unknown }
  const serialized = (cause.toJSON?.() as { failures?: ReadonlyArray<{ error?: unknown }> } | undefined) ?? {}
  const failures = serialized.failures ?? []
  for (const f of failures) {
    const error = f?.error
    if (error && typeof error === "object" && "reason" in error) {
      return { _tag: "fail", cause: { reason: String((error as { reason?: unknown }).reason ?? "") } }
    }
  }
  return { _tag: "fail", cause: { reason: "defect" } }
}

async function setupGoalStore() {
  const root = await mkdtemp(join(tmpdir(), "positronic-goal-http-"))
  const home = join(root, "home")
  const fsLayer: Layer.Layer<FSUtil.Service, never, never> = LayerNode.compile(FSUtil.node)
  return {
    root,
    home,
    fsLayer,
    cleanup: () => rm(root, { recursive: true, force: true }),
  }
}

const expectReason = (outcome: Outcome<unknown, unknown>, expected: string) => {
  expect(outcome._tag).toBe("fail")
  expect(outcome.cause?.reason).toBe(expected)
}

describe("goal HTTP endpoints (GoalStore underlying Goal.Service)", () => {
  test("read missing — returns undefined (200 with { goal: undefined })", async () => {
    const env = await setupGoalStore()
    try {
      const store = new GoalStore({ home: env.home })
      const outcome = await run(Effect.provide(store.read("ses_missing"), env.fsLayer))
      expect(outcome._tag).toBe("ok")
      expect(outcome.value).toBeUndefined()
    } finally {
      await env.cleanup()
    }
  })

  test("read existing — returns the persisted Goal object", async () => {
    const env = await setupGoalStore()
    try {
      const store = new GoalStore({ home: env.home, now: () => 1_700_000_000_000 })
      await run(
        Effect.provide(
          store.create({
            sessionID: "ses_alpha",
            projectKey: "demo",
            projectPath: "/projects/demo",
            displayName: "Demo",
            objective: "Ship the verified release.",
          }),
          env.fsLayer,
        ),
      )
      const outcome = await run(Effect.provide(store.read("ses_alpha"), env.fsLayer))
      expect(outcome._tag).toBe("ok")
      expect(outcome.value?.objective).toBe("Ship the verified release.")
      expect(outcome.value?.status).toBe("active")
    } finally {
      await env.cleanup()
    }
  })

  test("pause active with reason — moves to paused with reason persisted", async () => {
    const env = await setupGoalStore()
    try {
      const store = new GoalStore({ home: env.home, now: () => 1 })
      await run(
        Effect.provide(
          store.create({
            sessionID: "ses_pause_ok",
            projectKey: "demo",
            projectPath: "/p",
            displayName: "Demo",
            objective: "x",
          }),
          env.fsLayer,
        ),
      )
      const outcome = await run(Effect.provide(store.pause("ses_pause_ok", "waiting for review"), env.fsLayer))
      expect(outcome._tag).toBe("ok")
      expect(outcome.value?.status).toBe("paused")
      expect(outcome.value?.reason).toBe("waiting for review")
    } finally {
      await env.cleanup()
    }
  })

  test("pause missing — surfaces GoalError{reason:'missing'} (handler maps to 404)", async () => {
    const env = await setupGoalStore()
    try {
      const store = new GoalStore({ home: env.home })
      const outcome = await run(Effect.provide(store.pause("ses_pause_missing"), env.fsLayer))
      expectReason(outcome, "missing")
    } finally {
      await env.cleanup()
    }
  })

  test("pause on paused — surfaces GoalError{reason:'invalid-transition'} (handler maps to 409)", async () => {
    const env = await setupGoalStore()
    try {
      const store = new GoalStore({ home: env.home, now: () => 1 })
      await run(
        Effect.provide(
          store.create({
            sessionID: "ses_pause_bad",
            projectKey: "demo",
            projectPath: "/p",
            displayName: "Demo",
            objective: "x",
          }),
          env.fsLayer,
        ),
      )
      await run(Effect.provide(store.pause("ses_pause_bad"), env.fsLayer))
      const outcome = await run(Effect.provide(store.pause("ses_pause_bad"), env.fsLayer))
      expectReason(outcome, "invalid-transition")
    } finally {
      await env.cleanup()
    }
  })

  test("resume from paused — returns to active and clears the reason", async () => {
    const env = await setupGoalStore()
    try {
      const store = new GoalStore({ home: env.home, now: () => 1 })
      await run(
        Effect.provide(
          store.create({
            sessionID: "ses_resume_paused",
            projectKey: "demo",
            projectPath: "/p",
            displayName: "Demo",
            objective: "x",
          }),
          env.fsLayer,
        ),
      )
      await run(Effect.provide(store.pause("ses_resume_paused", "review"), env.fsLayer))
      const outcome = await run(Effect.provide(store.resume("ses_resume_paused"), env.fsLayer))
      expect(outcome._tag).toBe("ok")
      expect(outcome.value?.status).toBe("active")
      expect(outcome.value?.reason).toBeUndefined()
    } finally {
      await env.cleanup()
    }
  })

  test("resume from blocked — returns to active", async () => {
    const env = await setupGoalStore()
    try {
      const store = new GoalStore({ home: env.home, now: () => 1 })
      await run(
        Effect.provide(
          store.create({
            sessionID: "ses_resume_blocked",
            projectKey: "demo",
            projectPath: "/p",
            displayName: "Demo",
            objective: "x",
          }),
          env.fsLayer,
        ),
      )
      await run(Effect.provide(store.pause("ses_resume_blocked"), env.fsLayer))
      await run(Effect.provide(store.block("ses_resume_blocked", "external dependency"), env.fsLayer))
      const outcome = await run(Effect.provide(store.resume("ses_resume_blocked"), env.fsLayer))
      expect(outcome._tag).toBe("ok")
      expect(outcome.value?.status).toBe("active")
    } finally {
      await env.cleanup()
    }
  })

  test("resume from active — surfaces GoalError{reason:'invalid-transition'} (handler maps to 409)", async () => {
    const env = await setupGoalStore()
    try {
      const store = new GoalStore({ home: env.home, now: () => 1 })
      await run(
        Effect.provide(
          store.create({
            sessionID: "ses_resume_active",
            projectKey: "demo",
            projectPath: "/p",
            displayName: "Demo",
            objective: "x",
          }),
          env.fsLayer,
        ),
      )
      const outcome = await run(Effect.provide(store.resume("ses_resume_active"), env.fsLayer))
      expectReason(outcome, "invalid-transition")
    } finally {
      await env.cleanup()
    }
  })

  test("resume missing — surfaces GoalError{reason:'missing'} (handler maps to 404)", async () => {
    const env = await setupGoalStore()
    try {
      const store = new GoalStore({ home: env.home })
      const outcome = await run(Effect.provide(store.resume("ses_resume_missing"), env.fsLayer))
      expectReason(outcome, "missing")
    } finally {
      await env.cleanup()
    }
  })

  test("clear existing — returns true", async () => {
    const env = await setupGoalStore()
    try {
      const store = new GoalStore({ home: env.home, now: () => 1 })
      await run(
        Effect.provide(
          store.create({
            sessionID: "ses_clear_existing",
            projectKey: "demo",
            projectPath: "/p",
            displayName: "Demo",
            objective: "x",
          }),
          env.fsLayer,
        ),
      )
      const outcome = await run(Effect.provide(store.clear("ses_clear_existing"), env.fsLayer))
      expect(outcome._tag).toBe("ok")
      expect(outcome.value).toBe(true)
    } finally {
      await env.cleanup()
    }
  })

  test("clear missing — returns false (idempotent; handler emits 200)", async () => {
    const env = await setupGoalStore()
    try {
      const store = new GoalStore({ home: env.home })
      const outcome = await run(Effect.provide(store.clear("ses_clear_missing"), env.fsLayer))
      expect(outcome._tag).toBe("ok")
      expect(outcome.value).toBe(false)
    } finally {
      await env.cleanup()
    }
  })

  test("pause without reason — succeeds and persists no reason field", async () => {
    const env = await setupGoalStore()
    try {
      const store = new GoalStore({ home: env.home, now: () => 1 })
      await run(
        Effect.provide(
          store.create({
            sessionID: "ses_pause_no_reason",
            projectKey: "demo",
            projectPath: "/p",
            displayName: "Demo",
            objective: "x",
          }),
          env.fsLayer,
        ),
      )
      const outcome = await run(Effect.provide(store.pause("ses_pause_no_reason"), env.fsLayer))
      expect(outcome._tag).toBe("ok")
      expect(outcome.value?.status).toBe("paused")
      expect(outcome.value?.reason).toBeUndefined()
    } finally {
      await env.cleanup()
    }
  })

  test("pause with empty reason — surfaces GoalError{reason:'invalid-input'} (handler maps to 400)", async () => {
    const env = await setupGoalStore()
    try {
      const store = new GoalStore({ home: env.home, now: () => 1 })
      await run(
        Effect.provide(
          store.create({
            sessionID: "ses_pause_empty",
            projectKey: "demo",
            projectPath: "/p",
            displayName: "Demo",
            objective: "x",
          }),
          env.fsLayer,
        ),
      )
      const outcome = await run(Effect.provide(store.pause("ses_pause_empty", "   "), env.fsLayer))
      expectReason(outcome, "invalid-input")
    } finally {
      await env.cleanup()
    }
  })

  test("pause with trimmed reason — persists the trimmed value", async () => {
    const env = await setupGoalStore()
    try {
      const store = new GoalStore({ home: env.home, now: () => 1 })
      await run(
        Effect.provide(
          store.create({
            sessionID: "ses_pause_trim",
            projectKey: "demo",
            projectPath: "/p",
            displayName: "Demo",
            objective: "x",
          }),
          env.fsLayer,
        ),
      )
      const outcome = await run(Effect.provide(store.pause("ses_pause_trim", "  operator  "), env.fsLayer))
      expect(outcome._tag).toBe("ok")
      expect(outcome.value?.status).toBe("paused")
      expect(outcome.value?.reason).toBe("operator")
    } finally {
      await env.cleanup()
    }
  })

  test("create succeeds — persists an active goal for the session (handler emits 200)", async () => {
    const env = await setupGoalStore()
    try {
      const store = new GoalStore({ home: env.home, now: () => 1 })
      const outcome = await run(
        Effect.provide(
          store.create({
            sessionID: "ses_create_ok",
            projectKey: "demo",
            projectPath: "/p",
            displayName: "Demo",
            objective: "ship the verified release",
          }),
          env.fsLayer,
        ),
      )
      expect(outcome._tag).toBe("ok")
      expect(outcome.value?.status).toBe("active")
      expect(outcome.value?.objective).toBe("ship the verified release")
    } finally {
      await env.cleanup()
    }
  })

  test("create on existing non-terminal goal — surfaces GoalError{reason:'active-goal-exists'} (handler maps to 409)", async () => {
    const env = await setupGoalStore()
    try {
      const store = new GoalStore({ home: env.home, now: () => 1 })
      await run(
        Effect.provide(
          store.create({
            sessionID: "ses_create_dup",
            projectKey: "demo",
            projectPath: "/p",
            displayName: "Demo",
            objective: "first",
          }),
          env.fsLayer,
        ),
      )
      const outcome = await run(
        Effect.provide(
          store.create({
            sessionID: "ses_create_dup",
            projectKey: "demo",
            projectPath: "/p",
            displayName: "Demo",
            objective: "second",
          }),
          env.fsLayer,
        ),
      )
      expectReason(outcome, "active-goal-exists")
    } finally {
      await env.cleanup()
    }
  })

  test("create with empty objective — surfaces GoalError{reason:'invalid-input'} (handler maps to 400)", async () => {
    const env = await setupGoalStore()
    try {
      const store = new GoalStore({ home: env.home })
      const outcome = await run(
        Effect.provide(
          store.create({
            sessionID: "ses_create_empty",
            projectKey: "demo",
            projectPath: "/p",
            displayName: "Demo",
            objective: "   ",
          }),
          env.fsLayer,
        ),
      )
      expectReason(outcome, "invalid-input")
    } finally {
      await env.cleanup()
    }
  })

  test("edit replaces objective of an active goal (handler emits 200)", async () => {
    const env = await setupGoalStore()
    try {
      const store = new GoalStore({ home: env.home, now: () => 1 })
      await run(
        Effect.provide(
          store.create({
            sessionID: "ses_edit_ok",
            projectKey: "demo",
            projectPath: "/p",
            displayName: "Demo",
            objective: "first",
          }),
          env.fsLayer,
        ),
      )
      const outcome = await run(Effect.provide(store.edit("ses_edit_ok", "second"), env.fsLayer))
      expect(outcome._tag).toBe("ok")
      expect(outcome.value?.objective).toBe("second")
      expect(outcome.value?.status).toBe("active")
    } finally {
      await env.cleanup()
    }
  })

  test("edit on missing — surfaces GoalError{reason:'missing'} (handler maps to 404)", async () => {
    const env = await setupGoalStore()
    try {
      const store = new GoalStore({ home: env.home })
      const outcome = await run(Effect.provide(store.edit("ses_edit_missing", "objective"), env.fsLayer))
      expectReason(outcome, "missing")
    } finally {
      await env.cleanup()
    }
  })

  test("edit on terminal goal — surfaces GoalError{reason:'invalid-transition'} (handler maps to 409)", async () => {
    const env = await setupGoalStore()
    try {
      const store = new GoalStore({ home: env.home, now: () => 1 })
      await run(
        Effect.provide(
          store.create({
            sessionID: "ses_edit_terminal",
            projectKey: "demo",
            projectPath: "/p",
            displayName: "Demo",
            objective: "x",
          }),
          env.fsLayer,
        ),
      )
      await run(
        Effect.provide(
          store.complete("ses_edit_terminal", {
            summary: "done",
            criteria: [{ criterion: "ship", evidence: "done" }],
            checks: [],
            changedFiles: [],
          }),
          env.fsLayer,
        ),
      )
      const outcome = await run(Effect.provide(store.edit("ses_edit_terminal", "y"), env.fsLayer))
      expectReason(outcome, "invalid-transition")
    } finally {
      await env.cleanup()
    }
  })

  test("edit with empty objective — surfaces GoalError{reason:'invalid-input'} (handler maps to 400)", async () => {
    const env = await setupGoalStore()
    try {
      const store = new GoalStore({ home: env.home, now: () => 1 })
      await run(
        Effect.provide(
          store.create({
            sessionID: "ses_edit_empty",
            projectKey: "demo",
            projectPath: "/p",
            displayName: "Demo",
            objective: "x",
          }),
          env.fsLayer,
        ),
      )
      const outcome = await run(Effect.provide(store.edit("ses_edit_empty", "   "), env.fsLayer))
      expectReason(outcome, "invalid-input")
    } finally {
      await env.cleanup()
    }
  })
})

describe("goal HTTP endpoints (live server)", () => {
  cliIt.live(
    "complete and block persist transitions consumed by Goal Workshop",
    (fixture) =>
      Effect.gen(function* () {
        const store = new GoalStore({ home: join(fixture.home, ".positronic") })
        for (const sessionID of ["ses_http_complete", "ses_http_block", "ses_http_limits"]) {
          yield* store.create({
            sessionID,
            projectKey: "demo",
            projectPath: "/projects/demo",
            displayName: "Demo",
            objective: "Verify the change",
          })
        }
        const server = yield* fixture.opencode.serve()
        const post = (sessionID: string, action: string, payload: unknown) =>
          fetch(`${server.url}/experimental/positronic/goal/${sessionID}/${action}`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(payload),
          })

        const invalidCompletion = yield* Effect.promise(() => post("ses_http_complete", "complete", { evidence: {} }))
        expect(invalidCompletion.status).toBe(400)
        const completed = yield* Effect.promise(() =>
          post("ses_http_complete", "complete", { evidence: completionEvidence }),
        )
        expect(completed.status).toBe(200)
        const completedBody = (yield* Effect.promise(() => completed.json())) as {
          goal: { status: string; evidence: unknown }
        }
        expect(completedBody.goal.status).toBe("complete")
        expect(completedBody.goal.evidence).toEqual(completionEvidence)

        const invalidBlock = yield* Effect.promise(() => post("ses_http_block", "block", { reason: "  " }))
        expect(invalidBlock.status).toBe(400)
        const blocked = yield* Effect.promise(() =>
          post("ses_http_block", "block", { reason: "waiting for credentials" }),
        )
        expect(blocked.status).toBe(200)
        const blockedBody = (yield* Effect.promise(() => blocked.json())) as {
          goal: { status: string; reason: string }
        }
        expect(blockedBody.goal).toMatchObject({ status: "blocked", reason: "waiting for credentials" })

        const invalidLimits = yield* Effect.promise(() =>
          post("ses_http_limits", "limits", { maxTurns: 0, maxTokens: 250_000 }),
        )
        expect(invalidLimits.status).toBe(400)
        const updatedLimits = yield* Effect.promise(() =>
          post("ses_http_limits", "limits", { maxTurns: 40, maxTokens: 250_000 }),
        )
        expect(updatedLimits.status).toBe(200)
        const limitsBody = (yield* Effect.promise(() => updatedLimits.json())) as {
          goal: { status: string; limits: { maxTurns: number; maxTokens: number } }
        }
        expect(limitsBody.goal).toMatchObject({
          status: "active",
          limits: { maxTurns: 40, maxTokens: 250_000 },
        })

        yield* store.create({
          sessionID: "ses_http_opt_in",
          projectKey: "demo",
          projectPath: "/projects/demo",
          displayName: "Demo",
          objective: "Keep going",
          continuation: "on",
        })
        const opted = yield* Effect.promise(() => fetch(`${server.url}/experimental/positronic/goal/ses_http_opt_in`))
        expect(opted.status).toBe(200)
        const optedBody = (yield* Effect.promise(() => opted.json())) as {
          goal: { continuation: string; progress: { turns: number; tokens: number; noProgressTurns: number }; review?: unknown }
        }
        expect(optedBody.goal.continuation).toBe("on")
        expect(optedBody.goal.progress).toEqual({ turns: 0, tokens: 0, noProgressTurns: 0 })
        expect(optedBody.goal.review).toBeUndefined()
        const edited = yield* Effect.promise(() =>
          post("ses_http_opt_in", "edit", { objective: "Keep going", continuation: "off" }),
        )
        expect(edited.status).toBe(200)
        const editedBody = (yield* Effect.promise(() => edited.json())) as { goal: { continuation: string; objective: string } }
        expect(editedBody.goal).toMatchObject({ continuation: "off", objective: "Keep going" })

        const workshopRead = yield* Effect.promise(() =>
          fetch(`${server.url}/experimental/positronic/goal/ses_http_complete`),
        )
        expect(workshopRead.status).toBe(200)
        const workshopBody = (yield* Effect.promise(() => workshopRead.json())) as { goal: { evidence: unknown } }
        expect(workshopBody.goal.evidence).toEqual(completionEvidence)
      }),
    60_000,
  )
})
