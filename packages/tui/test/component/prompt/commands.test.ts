import { expect, test } from "bun:test"
import { parseProjectClose, parseProjectOpen, parseSlashCommandInput } from "../../../src/component/prompt/commands"

test("project-open accepts spacing and quoted identifiers without accepting extra arguments", () => {
  for (const input of ['/project-open cevap-unesp', '/project-open "cevap-unesp"', '/project-open  "cevap-unesp', '/project-open   cevap-unesp  ']) {
    expect(parseProjectOpen(input)).toEqual({ identifier: 'cevap-unesp' })
  }
  expect(parseProjectOpen('/project-open "/tmp/my project"')).toEqual({ identifier: '/tmp/my project' })
  expect(parseProjectOpen('/project-open <cevap-unesp>')).toEqual({ identifier: 'cevap-unesp' })
  expect(parseProjectOpen('/project-open <cevap-unesp')).toEqual({ identifier: 'cevap-unesp' })
  expect(parseProjectOpen('/project-open project#1')).toEqual({ identifier: 'project#1' })
  expect(parseProjectOpen("/project-open bill's-project")).toEqual({ identifier: "bill's-project" })
  expect(parseProjectOpen("/project-open '/tmp/bill#1' ")).toEqual({ identifier: '/tmp/bill#1' })
  for (const input of ['/project-open', '/project-open alpha beta', '/project-open "alpha" beta', '/project-open "alpha beta', '/project-open <alpha> beta', '/project-open <>']) {
    expect(parseProjectOpen(input)?.error).toBeDefined()
  }
})

test("parseSlashCommandInput omits involuntary whitespace arguments", () => {
  expect(parseSlashCommandInput("/projects-list   ", "  \n")).toEqual(["/projects-list", ""])
  expect(parseSlashCommandInput("/projects-list", "")).toEqual(["/projects-list", ""])
})

test("project-close accepts no target and rejects an accidental target", () => {
  expect(parseProjectClose("/project-close")).toEqual({})
  expect(parseProjectClose("/project-close   ")).toEqual({})
  expect(parseProjectClose("/project-close alpha")?.error).toBeDefined()
  expect(parseProjectClose("/other-command")).toBeUndefined()
})

test("parseSlashCommandInput preserves explicit arguments and multiline content", () => {
  expect(parseSlashCommandInput("/project-open  alpha", "  extra  \n")).toEqual([
    "/project-open",
    "alpha\nextra",
  ])
})
