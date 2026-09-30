import { describe, expect, test } from "bun:test"
import { mcpBindings } from "../../../src/feature-plugins/positronic/mcp/bindings"
import { mcpActions } from "../../../src/feature-plugins/positronic/mcp/actions"

describe("MCP route keymap and actions", () => {
  test("browse exposes four sections and actions only outside Legacy", () => {
    const catalog = mcpBindings("browse", "list", "catalogs")
    expect(catalog.filter((item) => /^[1-4]$/.test(item.key)).map((item) => item.action)).toEqual([
      "overview",
      "catalogs",
      "profiles",
      "legacy",
    ])
    expect(catalog.find((item) => item.key === "a")?.action).toBe("actions")
    expect(mcpBindings("browse", "list", "legacy").some((item) => item.key === "a")).toBe(false)
    expect(mcpBindings("browse", "detail", "catalogs").find((item) => item.key === "escape")?.action).toBe("back")
  })

  test("filter and help keep only their own keys", () => {
    expect(mcpBindings("filter", "list", "catalogs").map((item) => item.key)).toEqual(["escape", "return"])
    expect(mcpBindings("help", "detail", "profiles").map((item) => item.key)).toEqual(["?", "q", "escape"])
    expect(mcpBindings("prompt", "list", "profiles")).toEqual([])
  })

  test("action menu only permits valid read-only operations", () => {
    expect(mcpActions("catalog", 0).find((item) => item.value === "inspect")?.disabled).toBe(true)
    expect(mcpActions("catalog", 2).find((item) => item.value === "inspect")?.disabled).toBeUndefined()
    expect(mcpActions("profile").map((item) => item.value)).toEqual(["show"])
    expect(mcpActions("project").find((item) => item.value === "reconcile")?.disabled).toBe(true)
    expect(mcpActions("manifest")).toEqual([])
    expect(mcpActions("container")).toEqual([])
  })
})
