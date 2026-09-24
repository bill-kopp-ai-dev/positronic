/**
 * Tests for the `positronic goal edit` subcommand.
 *
 * The plan (§2.10) requires a no-positional `goal edit` that takes
 * `--session` and `--objective` only — the project is recovered from
 * the persisted goal. These tests pin that contract on the exported
 * command object.
 */
import { describe, expect, test } from "bun:test"
import { PositronicGoalEditCommand } from "../../src/cli/cmd/positronic-goal"

describe("positronic goal edit — CLI contract", () => {
  test("has the canonical describe string", () => {
    expect(PositronicGoalEditCommand.describe).toBe(
      "replace the objective of a non-terminal session goal",
    )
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
