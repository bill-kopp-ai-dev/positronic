import { expect, test } from "bun:test"
import { mcpLayoutForWidth } from "../../../src/feature-plugins/positronic/mcp/layout"

test("MCP detail becomes a separate page below 80 columns", () => {
  expect(mcpLayoutForWidth(79)).toBe("compact")
  expect(mcpLayoutForWidth(80)).toBe("split")
})
