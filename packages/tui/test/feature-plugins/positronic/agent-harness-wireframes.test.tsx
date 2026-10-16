/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createHarnessController, HarnessScreen } from "../../../src/feature-plugins/positronic/agent-harness/layout"
import { api } from "./__fixtures__"

for (const [width, height] of [
  [60, 20],
  [80, 24],
  [120, 40],
]) {
  test(`Agent Harness ${width}x${height}: tabs, full source, Unicode, long path and help`, async () => {
    const requestApi = {
      ...api,
      request: async () =>
        Response.json({
          id: "agents",
          filename: "AGENTS.md",
          path: "/fixture/very-long-server-path/to/the/operator/state/AGENTS.md",
          exists: true,
          revision: "a".repeat(64),
          content: "# Olá 🐱\n<!-- literal comment -->\n\n- instructions\n" + "long line ".repeat(20),
          editable: false,
          writeLimit: 8000,
          runtimeLimit: 8000,
        }),
    } as unknown as TuiPluginApi
    const state = createHarnessController(requestApi)
    await state.load("agents")
    const app = await testRender(() => <HarnessScreen api={requestApi} state={state} select={state.select} />, {
      width,
      height,
    })
    try {
      await app.renderOnce()
      const frame = app.captureCharFrame()
      expect(frame).toContain("Agent Harness")
      for (const filename of ["AGENTS.md", "SOUL.md", "USER.md"]) expect(frame).toContain(filename)
      expect(frame).toContain("Read only")
      expect(frame).toContain("R refresh")
      expect(frame).toMatchSnapshot()
      state.help()
      await app.renderOnce()
      expect(app.captureCharFrame()).toContain(":wq")
      state.cancel()
      await app.renderOnce()
      expect(state.mode()).toBe("browse")
    } finally {
      app.renderer.destroy()
      state.dispose()
    }
  })
}
