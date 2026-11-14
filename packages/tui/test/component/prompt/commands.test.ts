import { expect, test } from "bun:test"
import { parseSlashCommandInput } from "../../../src/component/prompt/commands"

test("parseSlashCommandInput omits involuntary whitespace arguments", () => {
  expect(parseSlashCommandInput("/projects-list   ", "  \n")).toEqual(["/projects-list", ""])
  expect(parseSlashCommandInput("/projects-list", "")).toEqual(["/projects-list", ""])
})

test("parseSlashCommandInput preserves explicit arguments and multiline content", () => {
  expect(parseSlashCommandInput("/project-open  alpha", "  extra  \n")).toEqual([
    "/project-open",
    "alpha\nextra",
  ])
})
