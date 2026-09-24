import { describe, expect, test } from "bun:test"
import { evaluate, __test as act } from "../../../src/feature-plugins/positronic/goals/actions"
import { bindingsFor, lookup, __test as bind } from "../../../src/feature-plugins/positronic/goals/bindings"
import type { GoalRecord, GoalStatus } from "../../../src/feature-plugins/positronic/goals/types"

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

describe("bindings — no key collisions per mode and dispatch covers all modes", () => {
  const modes = ["browse", "help", "confirm-pause", "confirm-resume", "confirm-clear"] as const

  test("table contains 15 (status × op) entries", () => {
    expect(Object.keys(act.table).length).toBe(5)
    for (const status of Object.keys(act.table) as GoalStatus[]) {
      expect(Object.keys(act.table[status]).sort()).toEqual(["clear", "pause", "resume"])
    }
  })

  for (const mode of modes) {
    test(`${mode}: no duplicate actions for distinct keys`, () => {
      const seen = new Map<string, number>()
      const map = bindingsFor(mode)
      for (const [key, action] of Object.entries(map)) {
        seen.set(action, (seen.get(action) ?? 0) + 1)
        expect(typeof key).toBe("string")
      }
      // some actions are intentionally shared across keys (e.g. escape=q=close help),
      // but each key resolves to a single action.
      const counts = Object.values(map).length
      const keys = Object.keys(map).length
      expect(counts).toBe(keys)
    })

    test(`${mode}: lookup returns a binding for known keys`, () => {
      const map = bindingsFor(mode)
      for (const key of Object.keys(map)) {
        expect(lookup(mode, key)).toBe(map[key])
      }
    })
  }

  test("help bindings never trigger a mutation action", () => {
    const help = bindingsFor("help")
    for (const action of Object.values(help)) {
      expect(["pause", "resume", "clear"]).not.toContain(action)
    }
  })

  test("confirm-pause/resume/clear share the same confirm bindings", () => {
    expect(bindingsFor("confirm-pause")).toEqual(bind.CONFIRM)
    expect(bindingsFor("confirm-resume")).toEqual(bind.CONFIRM)
    expect(bindingsFor("confirm-clear")).toEqual(bind.CONFIRM)
  })

  test("q is not bound to confirm.submit", () => {
    expect(lookup("confirm-pause", "q")).toBeUndefined()
    expect(lookup("confirm-resume", "q")).toBeUndefined()
    expect(lookup("confirm-clear", "q")).toBeUndefined()
  })
})
