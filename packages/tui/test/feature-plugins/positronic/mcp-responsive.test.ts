import { expect, test } from "bun:test"
import { mcpDetailKey, mcpLayoutForWidth } from "../../../src/feature-plugins/positronic/mcp/layout"

test("MCP detail becomes a separate page below 80 columns", () => {
  expect(mcpLayoutForWidth(79)).toBe("compact")
  expect(mcpLayoutForWidth(80)).toBe("split")
})

test("catalog and profile details cannot share a cache entry", () => {
  expect(mcpDetailKey({ kind: "catalog", key: "shared" })).not.toBe(
    mcpDetailKey({ kind: "profile", key: "shared" }),
  )
})
