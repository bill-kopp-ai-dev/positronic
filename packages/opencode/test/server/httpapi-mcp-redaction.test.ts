import { afterEach, expect, test } from "bun:test"
import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { ConfigProvider, Effect, Layer } from "effect"
import { HttpRouter } from "effect/unstable/http"
import { Paths } from "@positronic/projects"
import { Tokens } from "@positronic/global-agent"
import { HttpApiApp } from "../../src/server/routes/instance/httpapi/server"
import { ensureMcpOperatorToken } from "../../src/server/routes/instance/httpapi/middleware/authorization"
import { disposeAllInstances, tmpdir } from "../fixture/fixture"
import { resetDatabase } from "../fixture/db"

afterEach(async () => {
  await disposeAllInstances()
  await resetDatabase()
})

test("production MCP inspect redacts values for Basic, bearer and administrative callers", async () => {
  await using project = await tmpdir({ git: true, config: { formatter: false, lsp: false } })
  const home = process.env.POSITRONIC_HOME!
  const canary = "synthetic-http-mcp-secret-canary"
  await mkdir(join(home, "mcp", "servers"), { recursive: true, mode: 0o700 })
  await Bun.write(join(home, "mcp", "registry.json"), JSON.stringify({ schemaVersion: 2, servers: [{
    id: "redaction", displayName: "Redaction", description: "", version: "1", transport: "stdio", activated: false,
    scope: "global", allowedProjects: [], revision: 1, source: { type: "local-image", imageId: `sha256:${"a".repeat(64)}` },
  }] }))
  await Bun.write(join(home, "mcp", "servers", "redaction.json"), JSON.stringify({
    schemaVersion: 2, serverId: "redaction", revision: 1, network: "none", mounts: [], allowedTools: ["read"],
    env: { API_TOKEN: canary, PUBLIC_VALUE: "synthetic-public-value" },
  }))
  const bearer = await Effect.runPromise(Tokens.make(Paths.resolvePositronicPaths()).create({ label: "redaction-test" }))
  const operator = await ensureMcpOperatorToken()
  const server = HttpRouter.toWebHandler(HttpApiApp.routes.pipe(Layer.provide(ConfigProvider.layer(
    ConfigProvider.fromUnknown({ OPENCODE_SERVER_PASSWORD: "synthetic-password", OPENCODE_SERVER_USERNAME: "opencode" }),
  ))), { disableLogger: true })
  const basic = `Basic ${btoa("opencode:synthetic-password")}`
  try {
    const modes: Record<string, string>[] = [
      { authorization: basic },
      { authorization: `Bearer ${bearer.token}` },
      { authorization: basic, "x-positronic-operator": operator },
    ]
    for (const headers of modes) {
      const response = await server.handler(new Request("http://localhost/experimental/positronic/mcp/managed/inspect", {
        method: "POST", headers: { ...headers, "content-type": "application/json", "x-opencode-directory": project.path },
        body: JSON.stringify({ id: "redaction" }),
      }), HttpApiApp.context)
      expect(response.status).toBe(200)
      const body = await response.text()
      expect(body).not.toContain(canary)
      expect(body).not.toContain("synthetic-public-value")
      expect(JSON.parse(body).config.env.API_TOKEN).toBe("${API_TOKEN}")
      expect(JSON.parse(body).config.revision).toBe(1)
      const preview = await server.handler(new Request("http://localhost/experimental/positronic/mcp/preview-scope-transition", {
        method: "POST", headers: { ...headers, "content-type": "application/json", "x-opencode-directory": project.path },
        body: JSON.stringify({ id: "redaction", targetScope: "local", expectedServerRevision: 1,
          projectKeys: [], activateWhenReady: false }),
      }), HttpApiApp.context)
      expect(preview.status).toBe(headers["x-positronic-operator"] ? 200 : 401)
      const previewBody = await preview.text()
      expect(previewBody).not.toContain(canary)
      if (preview.status === 200) {
        expect(JSON.parse(previewBody).sourceProfiles[0].config.env.API_TOKEN).toBe("${API_TOKEN}")
        expect(JSON.parse(previewBody).previewToken).toBeString()
      }

    }
    expect((await Bun.file(join(home, "mcp", "servers", "redaction.json")).json()).env.API_TOKEN).toBe(canary)
  } finally {
    await server.dispose()
  }
})
