/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { Frame, navigateToReturnRoute } from "../../../src/feature-plugins/positronic/projects/frame"

const api = {
  theme: { current: { text: "#ffffff", textMuted: "#888888" } },
} as unknown as TuiPluginApi

test("Frame renders a top-level chrome with title + footer zones", async () => {
  const app = await testRender(
    () => (
      <Frame
        api={api}
        title="Projects"
        hint="hint-zone"
        status="status-zone"
        keymap="keymap-zone"
      >
        <text>Project content</text>
      </Frame>
    ),
    { width: 60, height: 6 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    // Header carries the title (with the ❮ accent) and a close hint on the right.
    expect(frame).toContain("❮ Projects")
    expect(frame).toContain("[esc close]")
    // Body holds the caller content.
    expect(frame).toContain("Project content")
    // Footer is split into three labeled zones — hint / status / keymap.
    expect(frame).toContain("hint-zone")
    expect(frame).toContain("status-zone")
    expect(frame).toContain("keymap-zone")
    // Snapshot asserts the chrome layout with the new three-zone footer.
    expect(frame).toMatchSnapshot()
  } finally {
    app.renderer.destroy()
  }
})

test("navigateToReturnRoute preserves route parameters", () => {
  const navigations: { name: string; params?: Record<string, unknown> }[] = []
  const api = {
    route: {
      current: { name: "projects", params: { returnRoute: { name: "session", params: { sessionID: "ses_123" } } } },
      navigate(name: string, params?: Record<string, unknown>) {
        navigations.push({ name, params })
      },
    },
  } as unknown as TuiPluginApi

  navigateToReturnRoute(api)

  expect(navigations).toEqual([{ name: "session", params: { sessionID: "ses_123" } }])
})
