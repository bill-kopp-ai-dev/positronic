/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { McpDetail } from "../../../src/feature-plugins/positronic/mcp/layout"

const api = {
  theme: {
    current: {
      text: "#ffffff",
      textMuted: "#888888",
      primary: "#00ffff",
      warning: "#ffaa00",
      error: "#ff0000",
      background: "#000000",
      backgroundPanel: "#111111",
      backgroundElement: "#222222",
      borderSubtle: "#333333",
    },
  },
} as unknown as TuiPluginApi

test("catalog detail renders typed identity and contextual servers", async () => {
  const app = await testRender(
    () => (
      <box width={80} height={18}>
        <McpDetail
          api={api}
          section="catalogs"
          selected={{ key: "registry.example.com/team/catalog:v1", title: "Catalog", kind: "catalog" }}
          status={{ pending: false }}
          detail={{
            pending: false,
            value: {
              catalog: { ref: "registry.example.com/team/catalog:v1", digest: "a".repeat(64), title: "Catalog" },
              servers: [{ name: "search", image: "example/search@sha256:aaa" }],
            },
          }}
          server={{ pending: false }}
          projection={{ pending: false }}
          onRetry={() => {}}
        />
      </box>
    ),
    { width: 80, height: 18 },
  )
  try {
    await app.renderOnce()
    const frame = app.captureCharFrame()
    expect(frame).toContain("registry.example.com/team/catalog:v1")
    expect(frame).toContain("search")
  } finally {
    app.renderer.destroy()
  }
})

test("legacy detail stays explicitly read-only when Docker MCP is unavailable", async () => {
  const app = await testRender(
    () => (
      <box width={79} height={15}>
        <McpDetail
          api={api}
          section="legacy"
          selected={{ key: "github", title: "GitHub", kind: "manifest" }}
          status={{
            pending: false,
            value: {
              manifests: [
                { id: "github", displayName: "GitHub", scope: "global", capabilities: ["repository.search"] },
              ],
              containers: [],
              pluginAvailable: false,
            },
          }}
          server={{ pending: false }}
          projection={{ pending: false }}
          onRetry={() => {}}
        />
      </box>
    ),
    { width: 79, height: 15 },
  )
  try {
    await app.renderOnce()
    const frame = app.captureCharFrame()
    expect(frame).toContain("Legacy F2.1 state")
    expect(frame).toContain("read-only")
    expect(frame).toContain("positronic mcp-docker")
    expect(frame).toContain("repository.search")
    // The CLI hint lists operator-only verbs but the TUI must remain read-only:
    // confirm that no F5.5 mutation surface (button/key) is rendered.
    expect(frame).not.toMatch(/\[activate\]|\[up\]|\[down\]|\[reject\]/)
  } finally {
    app.renderer.destroy()
  }
})

test("projection failures do not leak into catalog details", async () => {
  const app = await testRender(
    () => (
      <box width={80} height={15}>
        <McpDetail
          api={api}
          section="catalogs"
          selected={{ key: "catalog", title: "Catalog", kind: "catalog" }}
          status={{ pending: false }}
          server={{ pending: false }}
          projection={{ pending: false, error: new Error("private project failure") }}
          onRetry={() => {}}
        />
      </box>
    ),
    { width: 80, height: 15 },
  )
  try {
    await app.renderOnce()
    expect(app.captureCharFrame()).not.toContain("private project failure")
  } finally {
    app.renderer.destroy()
  }
})

test("registry catalog server detail renders without an image or tool list", async () => {
  const app = await testRender(
    () => (
      <box width={80} height={15}>
        <McpDetail
          api={api}
          section="catalogs"
          selected={{ key: "catalog", title: "Catalog", kind: "catalog" }}
          status={{ pending: false }}
          detail={{ pending: false, value: { catalog: { ref: "catalog", digest: "a".repeat(64) }, servers: [] } }}
          server={{ pending: false, name: "remote", value: {
            type: "registry",
            source: "https://registry.example.com/server",
            snapshot: { server: { name: "remote" } },
          } }}
          projection={{ pending: false }}
          onRetry={() => {}}
        />
      </box>
    ),
    { width: 80, height: 15 },
  )
  try {
    await app.renderOnce()
    const frame = app.captureCharFrame()
    expect(frame).toContain("registry")
    expect(frame).toContain("https://registry.example.com/server")
    expect(frame).toContain("unknown")
  } finally {
    app.renderer.destroy()
  }
})
