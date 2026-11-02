import { describe, expect, test } from "bun:test"
import { McpSchema } from "@positronic/mcp-docker"
import { asMcpReadError } from "../../src/server/routes/instance/httpapi/handlers/positronic"
import { PositronicPaths } from "../../src/server/routes/instance/httpapi/groups/positronic"

describe("MCP read-only HTTP contract", () => {
  test("maps service errors without exposing Docker output or host paths", () => {
    const cases = [
      ["not-found", "NotFound"],
      ["invalid-profile", "BadRequest"],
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

  test("exposes only the read-only PBLabs index surface", () => {
    expect(PositronicPaths.mcpIndexList).toBe("/experimental/positronic/mcp/index")
    expect(PositronicPaths.mcpIndexShow).toBe("/experimental/positronic/mcp/index/show")
    expect(PositronicPaths.mcpIndexVerify).toBe("/experimental/positronic/mcp/index/verify")
    expect(PositronicPaths.mcpIndexSnapshot).toBe("/experimental/positronic/mcp/index/snapshot")
    for (const removed of [
      "mcpCatalogs",
      "mcpCatalogShow",
      "mcpCatalogServers",
      "mcpCatalogVerify",
      "mcpServerInspect",
      "mcpProfiles",
      "mcpProfileShow",
      "mcpProfilePreview",
      "mcpProfileValidate",
    ]) {
      expect(removed in PositronicPaths).toBe(false)
    }
  })

  test("keeps the app id in the request body instead of the path", () => {
    expect(PositronicPaths.mcpIndexShow).not.toContain(":id")
    expect(PositronicPaths.mcpIndexVerify).not.toContain(":id")
  })
})
