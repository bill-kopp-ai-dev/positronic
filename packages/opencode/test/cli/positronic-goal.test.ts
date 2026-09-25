/**
 * Tests for the `positronic goal edit` subcommand.
 *
 * Goal edit has no project positional — the project is recovered from
 * the persisted goal. The slash workflow supplies a fresh human budget
 * with each create or edit.
 */
import { describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { GoalStore } from "@positronic/goal/store"
import { cliIt } from "../lib/cli-process"
import {
  PositronicGoalBlockCommand,
  PositronicGoalCompleteCommand,
  PositronicGoalEditCommand,
} from "../../src/cli/cmd/positronic-goal"

const evidence = {
  summary: "Verified the requested change.",
  criteria: [{ criterion: "test passes", evidence: "bun test succeeded" }],
  checks: [{ name: "unit tests", status: "passed" as const }],
  changedFiles: ["src/example.ts"],
}

const seed = (home: string, sessionID: string) =>
  Effect.runPromise(
    new GoalStore({ home: join(home, ".positronic") }).create({
      sessionID,
      projectKey: "demo",
      projectPath: "/projects/demo",
      displayName: "Demo",
      objective: "Verify the change",
    }),
  )

describe("positronic goal edit — CLI contract", () => {
  test("has the canonical describe string", () => {
    expect(PositronicGoalEditCommand.describe).toBe("replace the objective of a non-terminal session goal")
  })

  test("uses `edit` as its subcommand without a positional <project>", () => {
    expect(PositronicGoalEditCommand.command).toBe("edit")
  })

  test("handler is a function (delegates to Goal.Service.edit)", () => {
    expect(typeof PositronicGoalEditCommand.handler).toBe("function")
  })

  test("builder function exists", () => {
    expect(typeof PositronicGoalEditCommand.builder).toBe("function")
  })
})

describe("positronic goal create — restored project", () => {
  cliIt.live("uses the project opened by an earlier CLI invocation", (fixture) =>
    Effect.gen(function* () {
      const env = { POSITRONIC_PROJECTS: fixture.home }
      const created = yield* fixture.opencode.spawn(
        ["projects", "create", "goal-cli", "--skip-git", "--format", "json"],
        { env },
      )
      fixture.opencode.expectExit(created, 0, "projects create")
      const project = JSON.parse(created.stdout.trim()) as { projectKey: string }
      const opened = yield* fixture.opencode.spawn(["projects", "open", "goal-cli"], { env })
      fixture.opencode.expectExit(opened, 0, "projects open")

      const missingBudget = yield* fixture.opencode.spawn(
        ["goal", "create", "--session", "ses_restored_project", "--objective", "Verify project restoration"],
        { env },
      )
      expect(missingBudget.exitCode).not.toBe(0)
      expect(yield* new GoalStore({ home: join(fixture.home, ".positronic") }).read("ses_restored_project")).toBeUndefined()

      const result = yield* fixture.opencode.spawn(
        [
          "goal", "create", "--session", "ses_restored_project", "--objective", "Verify project restoration",
          "--max-tokens-m", "0.375", "--max-turns", "12",
        ],
        { env },
      )
      fixture.opencode.expectExit(result, 0, "goal create without positional project")
      expect(result.stdout).toContain("0M/0.375M tokens")
      const goal = yield* new GoalStore({ home: join(fixture.home, ".positronic") }).read("ses_restored_project")
      expect(goal?.projectKey).toBe(project.projectKey)
      expect(goal?.status).toBe("active")
      expect(goal?.limits.maxTokens).toBe(375_000)
      expect(goal?.limits.maxTurns).toBe(12)
    }),
    30000,
  )
})

describe("positronic goal CLI budgets", () => {
  cliIt.live("requires both budgets and edits objective plus budget together", (fixture) =>
    Effect.gen(function* () {
      yield* Effect.promise(() => seed(fixture.home, "ses_budget"))
      const original = yield* new GoalStore({ home: join(fixture.home, ".positronic") }).read("ses_budget")
      const missing = yield* fixture.opencode.spawn([
        "goal", "edit", "--session", "ses_budget", "--objective", "New objective",
      ])
      expect(missing.exitCode).not.toBe(0)
      const invalid = yield* fixture.opencode.spawn([
        "goal", "edit", "--session", "ses_budget", "--objective", "New objective",
        "--max-tokens-m", "0.0000001", "--max-turns", "40",
      ])
      expect(invalid.exitCode).not.toBe(0)
      expect((yield* new GoalStore({ home: join(fixture.home, ".positronic") }).read("ses_budget"))).toEqual(original)

      const updated = yield* fixture.opencode.spawn([
        "goal", "edit", "--session", "ses_budget", "--objective", "New objective",
        "--max-tokens-m", "1.000001", "--max-turns", "40",
      ])
      fixture.opencode.expectExit(updated, 0, "goal edit with human budget")
      const goal = yield* new GoalStore({ home: join(fixture.home, ".positronic") }).read("ses_budget")
      expect(goal?.objective).toBe("New objective")
      expect(goal?.limits.maxTokens).toBe(1_000_001)
      expect(goal?.limits.maxTurns).toBe(40)
    }),
    30000,
  )
})

describe("positronic goal terminal CLI commands", () => {
  test("registers complete and block subcommands", () => {
    expect(PositronicGoalCompleteCommand.command).toBe("complete")
    expect(PositronicGoalBlockCommand.command).toBe("block")
  })

  cliIt.live("complete persists evidence from a private JSON file", (fixture) =>
    Effect.gen(function* () {
      yield* Effect.promise(() => seed(fixture.home, "ses_complete"))
      const file = join(fixture.home, "evidence.json")
      yield* Effect.promise(() => writeFile(file, JSON.stringify(evidence), { mode: 0o600 }))
      const result = yield* fixture.opencode.spawn([
        "goal",
        "complete",
        "--session",
        "ses_complete",
        "--evidence-file",
        file,
      ])
      fixture.opencode.expectExit(result, 0, "goal complete")
      const goal = yield* new GoalStore({ home: join(fixture.home, ".positronic") }).read("ses_complete")
      expect(goal?.status).toBe("complete")
      expect(goal?.evidence).toEqual(evidence)
    }),
  )

  cliIt.live("complete rejects an evidence file readable by other users", (fixture) =>
    Effect.gen(function* () {
      yield* Effect.promise(() => seed(fixture.home, "ses_insecure"))
      const file = join(fixture.home, "public-evidence.json")
      yield* Effect.promise(() => writeFile(file, JSON.stringify(evidence), { mode: 0o644 }))
      const result = yield* fixture.opencode.spawn([
        "goal",
        "complete",
        "--session",
        "ses_insecure",
        "--evidence-file",
        file,
      ])
      expect(result.exitCode).not.toBe(0)
      expect(result.stderr).toContain("mode 0600")
      const goal = yield* new GoalStore({ home: join(fixture.home, ".positronic") }).read("ses_insecure")
      expect(goal?.status).toBe("active")
    }),
  )

  cliIt.live("block persists a concrete reason and rejects whitespace", (fixture) =>
    Effect.gen(function* () {
      yield* Effect.promise(() => seed(fixture.home, "ses_block"))
      const invalid = yield* fixture.opencode.spawn(["goal", "block", "--session", "ses_block", "--reason", "   "])
      expect(invalid.exitCode).not.toBe(0)
      const before = yield* new GoalStore({ home: join(fixture.home, ".positronic") }).read("ses_block")
      expect(before?.status).toBe("active")
      const result = yield* fixture.opencode.spawn([
        "goal",
        "block",
        "--session",
        "ses_block",
        "--reason",
        "waiting for credentials",
      ])
      fixture.opencode.expectExit(result, 0, "goal block")
      const goal = yield* new GoalStore({ home: join(fixture.home, ".positronic") }).read("ses_block")
      expect(goal?.status).toBe("blocked")
      expect(goal?.reason).toBe("waiting for credentials")
    }),
  )
})
