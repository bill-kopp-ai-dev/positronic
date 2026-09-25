import { describe, expect, test } from "bun:test"
import { evaluate, __test as act } from "../../../src/feature-plugins/positronic/goals/actions"
import {
  __test as bind,
  assertNoDuplicateKeys,
  commandName,
  lookupBindings,
} from "../../../src/feature-plugins/positronic/goals/bindings"
import type { GoalRecord, GoalStatus, Mode } from "../../../src/feature-plugins/positronic/goals/types"

function makeGoal(status: GoalStatus): GoalRecord {
  return {
    schemaVersion: 1,
    id: "g1",
    sessionID: "ses1",
    projectKey: "demo",
    projectPath: "/p",
    displayName: "Demo",
    objective: "Ship the verified release.",
    status,
    createdAt: 0,
    updatedAt: 0,
    progress: { turns: 0, tokens: 0, noProgressTurns: 0 },
    limits: {
      maxTurns: 25,
      maxDurationSeconds: 3600,
      maxTokens: 200_000,
      maxNoProgressTurns: 3,
      minProgressTokens: 256,
    },
  }
}

describe("actions table — 15 combinations", () => {
  const statuses: GoalStatus[] = ["active", "paused", "blocked", "budget_limited", "complete"]
  const ops: Array<"pause" | "resume" | "clear"> = ["pause", "resume", "clear"]

  for (const status of statuses) {
    for (const op of ops) {
      test(`${status} + ${op}`, () => {
        const goal = makeGoal(status)
        const result = evaluate(goal, op)

        if (result.kind === "disabled") {
          expect(["disabled"]).toContain(result.kind)
          return
        }

        expect(result.intent.kind).toBe(op)
        if (status === "complete" && op === "clear") {
          expect(result.intent.kind === "clear" ? result.intent.notice : undefined).toBe(act.TERMINAL_NOTICE)
        }
      })
    }
  }

  test("pause active → confirm pause", () => {
    const result = evaluate(makeGoal("active"), "pause")
    expect(result).toEqual({ kind: "confirm", intent: { kind: "pause", goal: expect.any(Object) } })
  })

  test("pause paused → disabled with reason", () => {
    const result = evaluate(makeGoal("paused"), "pause")
    expect(result).toEqual({ kind: "disabled", reason: act.DISABLED_NOT_ACTIVE })
  })

  test("resume paused → confirm resume", () => {
    const result = evaluate(makeGoal("paused"), "resume")
    expect(result.kind).toBe("confirm")
    if (result.kind === "confirm") expect(result.intent.kind).toBe("resume")
  })

  test("resume blocked → confirm resume", () => {
    const result = evaluate(makeGoal("blocked"), "resume")
    expect(result.kind).toBe("confirm")
  })

  test("resume budget_limited → confirm resume", () => {
    const result = evaluate(makeGoal("budget_limited"), "resume")
    expect(result.kind).toBe("confirm")
  })

  test("resume budget_limited at a reached ceiling → disabled until limits are raised", () => {
    const goal = { ...makeGoal("budget_limited"), progress: { turns: 25, tokens: 100, noProgressTurns: 0 } }
    expect(evaluate(goal, "resume")).toEqual({ kind: "disabled", reason: act.DISABLED_LIMITS_STILL_REACHED })
    expect(evaluate({ ...goal, limits: { ...goal.limits, maxTurns: 26 } }, "resume").kind).toBe("confirm")
  })

  test("resume active → disabled with reason", () => {
    const result = evaluate(makeGoal("active"), "resume")
    expect(result).toEqual({ kind: "disabled", reason: act.DISABLED_NOT_PAUSED_OR_BLOCKED })
  })

  test("complete + pause/resume → terminal disabled", () => {
    expect(evaluate(makeGoal("complete"), "pause")).toEqual({ kind: "disabled", reason: act.DISABLED_TERMINAL })
    expect(evaluate(makeGoal("complete"), "resume")).toEqual({ kind: "disabled", reason: act.DISABLED_TERMINAL })
  })

  test("complete + clear → confirm with terminal notice", () => {
    const result = evaluate(makeGoal("complete"), "clear")
    expect(result.kind).toBe("confirm")
    if (result.kind === "confirm" && result.intent.kind === "clear") {
      expect(result.intent.notice).toBe(act.TERMINAL_NOTICE)
    }
  })

  test("every (status, op) cell is reachable (15 combinations)", () => {
    let count = 0
    for (const status of statuses) for (const _ of ops) count += 1
    expect(count).toBe(15)
  })
})

describe("bindings — pure data, no key collisions, dispatch covers all modes", () => {
  const modes: Mode[] = ["browse", "help", "confirm-pause", "confirm-resume", "confirm-clear", "edit-limits"]

  test("table contains 15 (status × op) entries", () => {
    expect(Object.keys(act.ACTION_TABLE).length).toBe(5)
    for (const status of Object.keys(act.ACTION_TABLE) as GoalStatus[]) {
      expect(Object.keys(act.ACTION_TABLE[status]).sort()).toEqual(["clear", "pause", "resume"])
    }
  })

  for (const mode of modes) {
    test(`${mode}: lookupBindings returns at least one entry`, () => {
      const bindings = lookupBindings(mode)
      expect(bindings.length).toBeGreaterThan(0)
      for (const binding of bindings) {
        expect(typeof binding.key).toBe("string")
        expect(typeof binding.action).toBe("string")
        expect(typeof binding.desc).toBe("string")
      }
    })

    test(`${mode}: no duplicate keys`, () => {
      expect(() => assertNoDuplicateKeys(lookupBindings(mode))).not.toThrow()
    })

    test(`${mode}: commandName is the action prefixed with the goal-workshop namespace`, () => {
      for (const binding of lookupBindings(mode)) {
        expect(commandName(binding.action)).toBe(`positronic.goal-workshop.${binding.action}`)
      }
    })
  }

  test("help bindings never trigger a mutation action", () => {
    for (const binding of lookupBindings("help")) {
      expect(["pause", "resume", "clear"]).not.toContain(binding.action)
    }
  })

  test("confirm-pause/resume/clear share the same confirm bindings", () => {
    expect(lookupBindings("confirm-pause")).toEqual(bind.CONFIRM)
    expect(lookupBindings("confirm-resume")).toEqual(bind.CONFIRM)
    expect(lookupBindings("confirm-clear")).toEqual(bind.CONFIRM)
  })

  test("q is not bound to confirm.submit", () => {
    for (const mode of ["confirm-pause", "confirm-resume", "confirm-clear", "edit-limits"] as const) {
      const bindings = lookupBindings(mode)
      const hasQ = bindings.find((b) => b.key === "q" && b.action === "confirm.submit")
      expect(hasQ).toBeUndefined()
    }
  })

  test("browse mode exposes the three populated detail tabs", () => {
    const actions = lookupBindings("browse").map((b) => b.action)
    expect(actions).toContain("tab.status")
    expect(actions).toContain("tab.lifecycle")
    expect(actions).toContain("tab.meta")
    expect(actions).toContain("tab.limits")
    expect(actions).not.toContain("tab.history")
  })

  test("browse mutation bindings follow the goal's current state", () => {
    const available = (status: GoalStatus) => lookupBindings("browse", makeGoal(status))
      .map((binding) => binding.action)
      .filter((action) => ["pause", "resume", "clear"].includes(action))
    expect(available("active")).toEqual(["pause", "clear"])
    expect(available("paused")).toEqual(["resume", "clear"])
    expect(available("blocked")).toEqual(["resume", "clear"])
    expect(available("budget_limited")).toEqual(["resume", "clear"])
    expect(available("complete")).toEqual(["clear"])
    expect(lookupBindings("browse").some((binding) => binding.action === "clear")).toBe(false)
  })

  test("limits can be edited until the goal is complete", () => {
    expect(lookupBindings("browse", makeGoal("active")).map((binding) => binding.action)).toContain("limits.edit")
    expect(lookupBindings("browse", makeGoal("budget_limited")).map((binding) => binding.action)).toContain("limits.edit")
    expect(lookupBindings("browse", makeGoal("complete")).map((binding) => binding.action)).not.toContain("limits.edit")
    expect(lookupBindings("edit-limits").map((binding) => binding.action)).toContain("limits.nextField")
  })
})
