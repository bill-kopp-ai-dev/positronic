import { describe, expect, test } from "bun:test"
import { skillsBindings } from "../../../src/feature-plugins/positronic/skills/bindings"

describe("Skills Navigator keymap", () => {
  test("browse + list focus + staging: 1/2/3 swap primary tabs, return inspects, a approves, x rejects", () => {
    const bindings = skillsBindings("browse", {
      activeTab: "staging",
      pane: "list",
      selectedScope: "staging",
    })
    const keys = bindings.map((b) => b.key)
    expect(keys).toContain("1")
    expect(keys).toContain("2")
    expect(keys).toContain("3")
    expect(keys).toContain("return")
    expect(keys).toContain("a")
    expect(keys).toContain("x")
    expect(bindings.find((b) => b.key === "return")?.action).toBe("open")
    expect(bindings.find((b) => b.key === "a")?.action).toBe("approve")
    expect(bindings.find((b) => b.key === "x")?.action).toBe("reject")
  })

  test("browse + detail focus + global: 1/2/3 switch the SKILL.md sub-tabs", () => {
    const bindings = skillsBindings("browse", {
      activeTab: "global",
      pane: "detail",
      selectedScope: "global",
    })
    expect(bindings.find((b) => b.key === "1")?.action).toBe("detailSkillMd")
    expect(bindings.find((b) => b.key === "2")?.action).toBe("detailFrontmatter")
    expect(bindings.find((b) => b.key === "3")?.action).toBe("detailMeta")
  })

  test("browse + detail focus + staging: 1/2/3 still switch primary tabs", () => {
    const bindings = skillsBindings("browse", {
      activeTab: "staging",
      pane: "detail",
      selectedScope: "staging",
    })
    expect(bindings.find((b) => b.key === "1")?.action).toBe("tabStaging")
    expect(bindings.find((b) => b.key === "2")?.action).toBe("tabGlobal")
    expect(bindings.find((b) => b.key === "3")?.action).toBe("tabLocal")
  })

  test("browse + list focus + global: 1/2/3 swap primary tabs", () => {
    const bindings = skillsBindings("browse", {
      activeTab: "global",
      pane: "list",
      selectedScope: "global",
    })
    expect(bindings.find((b) => b.key === "1")?.action).toBe("tabStaging")
    expect(bindings.find((b) => b.key === "2")?.action).toBe("tabGlobal")
    expect(bindings.find((b) => b.key === "3")?.action).toBe("tabLocal")
  })

  test("filter mode locks primary keys to esc and return only", () => {
    const bindings = skillsBindings("filter", {
      activeTab: "global",
      pane: "list",
      selectedScope: "global",
    })
    const keys = bindings.map((b) => b.key)
    expect(keys).toEqual(["escape", "return"])
  })

  test("help mode accepts esc/question/q", () => {
    const bindings = skillsBindings("help", {
      activeTab: "global",
      pane: "list",
      selectedScope: "global",
    })
    const actions = bindings.map((b) => b.action)
    expect(actions.every((a) => a === "exitHelp")).toBe(true)
  })

  test("confirm-typed-phrase has return+escape only", () => {
    const bindings = skillsBindings("confirm-typed-phrase", {
      activeTab: "global",
      pane: "list",
      selectedScope: "global",
    })
    expect(bindings.find((b) => b.key === "return")?.action).toBe("confirmTypedPhrase")
    expect(bindings.find((b) => b.key === "escape")?.action).toBe("cancelTypedPhrase")
  })

  test("edit mode has dismiss and conflict-resolution bindings", () => {
    const bindings = skillsBindings("edit", {
      activeTab: "global",
      pane: "list",
      selectedScope: "global",
    })
    expect(bindings.find((b) => b.key === "escape")?.action).toBe("exitEdit")
    expect(bindings.find((b) => b.key === "return")?.action).toBe("exitEdit")
    expect(bindings.find((b) => b.key === "y")?.action).toBe("conflictReload")
    expect(bindings.find((b) => b.key === "n")?.action).toBe("conflictKeepDraft")
  })

  test("browse always offers / and r", () => {
    const bindings = skillsBindings("browse", {
      activeTab: "local",
      pane: "list",
      selectedScope: "local",
    })
    expect(bindings.find((b) => b.key === "/")?.action).toBe("filter")
    expect(bindings.find((b) => b.key === "r")?.action).toBe("refresh")
    expect(bindings.find((b) => b.key === "?")?.action).toBe("help")
    expect(bindings.find((b) => b.key === "q")?.action).toBe("closeRoute")
    expect(bindings.find((b) => b.key === "escape")?.action).toBe("closeRoute")
  })
})
