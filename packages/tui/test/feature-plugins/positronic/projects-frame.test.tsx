/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { Frame, navigateToReturnRoute } from "../../../src/feature-plugins/positronic/projects/frame"

const api = {
  theme: { current: { text: "#ffffff", textMuted: "#888888" } },
} as unknown as TuiPluginApi

test("Frame preserves the Positronic route chrome", async () => {
  const app = await testRender(
    () => (
      <Frame api={api} title="Projects">
        <text>Project content</text>
      </Frame>
    ),
    { width: 40, height: 4 },
  )

  try {
    await app.renderOnce()
    expect(app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()).toMatchSnapshot()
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
