import { describe, expect, test } from "bun:test"
import { McpSchema } from "@positronic/mcp-docker"
import { asMcpReadError } from "../../src/server/routes/instance/httpapi/handlers/positronic"
import { PositronicPaths } from "../../src/server/routes/instance/httpapi/groups/positronic"

describe("MCP read-only HTTP contract", () => {
  test("maps service errors without exposing Docker output or host paths", () => {
    const cases = [
      ["not-found", "NotFound"],
      ["invalid-profile", "BadRequest"],
      ["invalid-activation", "BadRequest"],
      ["invalid-manifest", "BadRequest"],
      ["docker", "InternalServerError"],
      ["io", "InternalServerError"],
    ] as const
    for (const [reason, tag] of cases) {
      const error = asMcpReadError(new McpSchema.McpDockerError({ reason, message: "secret stderr /home/operator" }))
      expect(error._tag).toBe(tag)
      expect(JSON.stringify(error)).not.toContain("secret stderr")
      expect(JSON.stringify(error)).not.toContain("/home/operator")
    }
  })

  test("keeps OCI references in payload-based paths and preserves the legacy overview", () => {
    expect(PositronicPaths.mcp).toBe("/experimental/positronic/mcp")
    expect(PositronicPaths.mcpCatalogShow).not.toContain(":reference")
    expect(PositronicPaths.mcpServerInspect).not.toContain(":reference")
    expect(PositronicPaths.mcpProfilePreview).toBe("/experimental/positronic/mcp/profile/preview")
    expect("mcpProfileReconcile" in PositronicPaths).toBe(false)
  })
})
