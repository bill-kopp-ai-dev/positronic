import { describe, expect, test } from "bun:test"
import { mcpActions } from "../../../src/feature-plugins/positronic/mcp/actions"

/**
 * T1.1 — the reconcile action surface must point operators at the
 * concrete operator-only CLI command instead of an opaque "use the
 * operator CLI" hint. Phase E will reintroduce reconcile via the TUI
 * once the administrative gate exists.
 */
describe("mcpActions reconcile hint", () => {
  test("project/overview actions include the operator-only CLI hint", () => {
    const actions = mcpActions("project", 0)
    const reconcile = actions.find((item) => item.value === "reconcile")
    expect(reconcile).toBeDefined()
    expect(reconcile?.disabled).toBe(true)
    expect(reconcile?.description).toContain("positronic mcp-docker profile reconcile")
    expect(reconcile?.description).not.toMatch(/administrative|operator CLI/i)
  })

  test("overview actions share the same reconcile hint", () => {
    const actions = mcpActions("overview", 0)
    const reconcile = actions.find((item) => item.value === "reconcile")
    expect(reconcile?.description).toContain("positronic mcp-docker profile reconcile")
  })

  test("catalog actions remain read-only and do not advertise reconcile", () => {
    const actions = mcpActions("catalog", 4)
    const reconcile = actions.find((item) => item.value === "reconcile")
    expect(reconcile).toBeUndefined()
  })

  test("profile actions remain read-only and do not advertise reconcile", () => {
    const actions = mcpActions("profile", 0)
    const reconcile = actions.find((item) => item.value === "reconcile")
    expect(reconcile).toBeUndefined()
  })

  test("legacy actions are empty (no TUI mutations)", () => {
    expect(mcpActions("manifest", 0)).toEqual([])
    expect(mcpActions("container", 0)).toEqual([])
  })
})