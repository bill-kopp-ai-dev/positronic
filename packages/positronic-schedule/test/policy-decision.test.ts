import { describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { classifyTrigger, gateTrigger } from "../src/policy-decision"

describe("policy-decision.classifyTrigger", () => {
  test("returns allowed when no decision is provided (permissive default)", () => {
    expect(classifyTrigger("notify_only")).toEqual({ allowed: true, reason: undefined })
    expect(classifyTrigger("wake_session")).toEqual({ allowed: true, reason: undefined })
  })

  test("rejects when the policy decision is deny", () => {
    expect(classifyTrigger("wake_session", { action: "deny", scope: "project", trust: "full" })).toEqual({
      allowed: false,
      status: "skipped",
      reason: "policy denied: project/full",
    })
  })

  test("notify_only is allowed even on ask decisions (no agent cost)", () => {
    expect(classifyTrigger("notify_only", { action: "ask", scope: "inherited", trust: "default" })).toEqual({
      allowed: true,
      reason: undefined,
    })
  })

  test("wake_session requires allow", () => {
    expect(classifyTrigger("wake_session", { action: "ask", scope: "inherited", trust: "default" })).toEqual({
      allowed: false,
      status: "blocked",
      reason: "policy requires operator approval: inherited/default",
    })
    expect(classifyTrigger("wake_session", { action: "allow", scope: "session", trust: "full" })).toEqual({
      allowed: true,
      reason: undefined,
    })
  })

  test("run_skill requires allow", () => {
    expect(classifyTrigger("run_skill", { action: "allow", scope: "project", trust: "minimal" })).toEqual({
      allowed: true,
      reason: undefined,
    })
  })
})

describe("policy-decision.gateTrigger", () => {
  test("invokes the policy authorizer with permission schedule.trigger.<kind>", async () => {
    const recorded: { permission?: string; pattern?: string; sessionID?: string } = {}
    const captured = {
      authorize: (input: { permission: string; pattern: string; sessionID?: string }) => {
        recorded.permission = input.permission
        recorded.pattern = input.pattern
        recorded.sessionID = input.sessionID
        return Effect.succeed({
          action: "allow" as const,
          scope: "session" as const,
          trust: "full" as const,
        })
      },
    }
    const result = await Effect.runPromise(gateTrigger(captured, "demo-poll", "wake_session", "ses_001"))
    expect(result.allowed).toBe(true)
    expect(recorded).toMatchObject({
      permission: "schedule.trigger.wake_session",
      pattern: "demo-poll",
      sessionID: "ses_001",
    })
  })

  test("denies when the policy returns deny", async () => {
    const policy = {
      authorize: () =>
        Effect.succeed({ action: "deny" as const, scope: "global" as const, trust: "default" as const }),
    }
    const result = await Effect.runPromise(gateTrigger(policy, "blocked", "run_skill"))
    expect(result.allowed).toBe(false)
    expect(result.reason).toBe("policy denied: global/default")
  })
})
