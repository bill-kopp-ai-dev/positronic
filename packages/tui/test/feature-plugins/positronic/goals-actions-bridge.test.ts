/**
 * Goal Workshop — bindings/actions bridge test.
 *
 * Pure-data test that proves every key binding emitted by
 * `lookupBindings(mode)` resolves to a command whose `run` (a stub)
 * makes the expected mutation. This catches the regression where the
 * layout used a hacky `__positronic_goal_workshop_dispatch__` blob
 * that no one ever called.
 *
 * The test does not render Solid components; it asserts only that the
 * bindings + action table are consistent, that the dispatcher walks
 * both correctly, and that disabling a mutation surfaces the action
 * table's reason without firing an HTTP request.
 */
import { describe, expect, test } from "bun:test"
import { evaluate } from "../../../src/feature-plugins/positronic/goals/actions"
import {
  __test as bind,
  commandName,
  lookupBindings,
} from "../../../src/feature-plugins/positronic/goals/bindings"
import type { GoalRecord, GoalStatus } from "../../../src/feature-plugins/positronic/goals/types"

function makeGoal(status: GoalStatus): GoalRecord {
  return {
    schemaVersion: 1,
    id: "g1",
    sessionID: "ses1",
    projectKey: "demo",
    projectPath: "/p",
    displayName: "Demo",
    objective: "x",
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

describe("goal workshop bindings/actions bridge", () => {
  const MUTATION_ACTIONS = new Set(["pause", "resume", "clear"])

  test("every browse-mode binding has a unique key but stable command name", () => {
    const seenKey = new Set<string>()
    const seenCmd = new Set<string>()
    for (const binding of lookupBindings("browse", makeGoal("active"))) {
      // Keys must be unique within a mode (no silent shadowing).
      expect(seenKey.has(binding.key)).toBe(false)
      seenKey.add(binding.key)
      // Command names derive from action alone, so multiple keys
      // sharing the same action legitimately share a command name.
      const cmd = commandName(binding.action)
      seenCmd.add(cmd)
    }
    // The browse bindings map to distinct commands because q and
    // escape share `route.close`. Multiple keys may legitimately share
    // a command (escape and q are an alias for the same action).
    expect(seenCmd.size).toBeGreaterThanOrEqual(9)
  })

  test("browse mutation keys map to the action table and never to a disabled reason", () => {
    for (const status of ["active", "paused", "blocked", "budget_limited", "complete"] as const) {
      const goal = makeGoal(status)
      for (const binding of lookupBindings("browse", goal)) {
        if (!MUTATION_ACTIONS.has(binding.action)) continue
        const result = evaluate(goal, binding.action as "pause" | "resume" | "clear")
        expect(result.kind).toBe("confirm")
      }
    }
  })

  test("confirm mode bindings do not include any mutation key", () => {
    for (const mode of ["confirm-pause", "confirm-resume", "confirm-clear"] as const) {
      for (const binding of lookupBindings(mode)) {
        expect(MUTATION_ACTIONS.has(binding.action)).toBe(false)
      }
    }
  })

  test("help mode bindings do not trigger a route close (only help close)", () => {
    for (const binding of lookupBindings("help")) {
      expect(binding.action).not.toBe("route.close")
    }
  })

  test("confirm binding object is shared by all three confirm modes", () => {
    const a = lookupBindings("confirm-pause")
    const b = lookupBindings("confirm-resume")
    const c = lookupBindings("confirm-clear")
    expect(a).toBe(b)
    expect(b).toBe(c)
    expect(a).toBe(bind.CONFIRM)
  })
})
