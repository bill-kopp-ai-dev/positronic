/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import { TextAttributes } from "@opentui/core"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createHarnessController, HarnessScreen } from "../../../src/feature-plugins/positronic/agent-harness/layout"
import { api } from "./__fixtures__"

for (const [width, height] of [
  [60, 20],
  [80, 24],
  [120, 40],
  [180, 50],
]) {
  test(`Agent Harness ${width}x${height}: semantic tabs, Markdown, Unicode, responsive outline and help`, async () => {
    const requestApi = {
      ...api,
      request: async () =>
        Response.json({
          id: "agents",
          filename: "AGENTS.md",
          path: "/fixture/very-long-server-path/to/the/operator/state/AGENTS.md",
          exists: true,
          revision: "a".repeat(64),
          content: "# Olá 🐱\n<!-- literal comment -->\n\n- **instructions**\n" + "long line ".repeat(20),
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
      for (const label of ["Rules", "Identity", "Operator"]) expect(frame).toContain(label)
      expect(frame).toContain("Read only")
      expect(frame).toContain("R Refresh")
      await app.renderOnce()
      await app.renderOnce()
      expect(app.captureCharFrame()).toContain("instructions")
      expect(app.captureCharFrame()).not.toContain("literal comment")
      const spans = app.captureSpans().lines.flatMap((line) => line.spans)
      expect(spans.some((span) => span.text.includes("Olá") && (span.attributes & TextAttributes.BOLD) !== 0)).toBe(
        true,
      )
      expect(
        spans.some((span) => span.text.includes("instructions") && (span.attributes & TextAttributes.BOLD) !== 0),
      ).toBe(true)
      expect(app.captureCharFrame()).toMatchSnapshot()
      state.help()
      await app.renderOnce()
      expect(app.captureCharFrame()).toContain("Help · Agent Harness")
      state.cancel()
      await app.renderOnce()
      expect(state.mode()).toBe("browse")
    } finally {
      app.renderer.destroy()
      state.dispose()
    }
  })
}

for (const scenario of [
  "missing",
  "empty",
  "error",
  "over-limit",
  "comments",
  "create",
  "retained",
  "reconcile",
  "discard",
] as const) {
  test(`Agent Harness compact state: ${scenario}`, async () => {
    const requestApi = {
      ...api,
      request: async (_path: string, init?: RequestInit) =>
        scenario === "error"
          ? Response.json({ reason: "io" }, { status: 500 })
          : init?.method === "PUT"
            ? Response.json({ reason: "revision" }, { status: 409 })
            : Response.json({
                id: "agents",
                filename: "AGENTS.md",
                path: "/fixture/AGENTS.md",
                exists: scenario !== "missing" && scenario !== "create",
                revision: scenario === "missing" || scenario === "create" ? null : "a".repeat(64),
                content:
                  scenario === "over-limit"
                    ? "x".repeat(8001)
                    : scenario === "comments"
                      ? "<!-- installation only -->"
                      : ["missing", "empty", "create"].includes(scenario)
                        ? ""
                        : "# Regras\n\nBase original.",
                editable: true,
                writeLimit: 8000,
                runtimeLimit: 8000,
              }),
    } as unknown as TuiPluginApi
    const state = createHarnessController(requestApi, async () => ({
      _tag: "ok",
      value: "Rascunho alterado.",
      tmpfile: "/already-removed",
    }))
    await state.load("agents")
    if (["create", "retained", "reconcile", "discard"].includes(scenario)) await state.edit()
    if (scenario === "reconcile") await state.edit()
    if (scenario === "discard") state.navigate(() => {})
    const app = await testRender(() => <HarnessScreen api={requestApi} state={state} select={state.select} />, {
      width: 60,
      height: 20,
    })
    try {
      for (let index = 0; index < 3; index++) await app.renderOnce()
      const frame = app.captureCharFrame()
      expect(frame).toContain("Agent Harness")
      const expected = {
        missing: "Document not created yet",
        empty: "Empty document",
        error: "Storage failed",
        "over-limit": "Over write limit",
        comments: "No visible content",
        create: "Create AGENTS.md?",
        retained: "Draft retained",
        reconcile: "Review conflict",
        discard: "Discard draft and leave?",
      }
      expect(frame).toContain(expected[scenario])
      expect(frame).toContain(["create", "reconcile", "discard"].includes(scenario) ? "y Confirm" : "R Refresh")
    } finally {
      app.renderer.destroy()
      state.dispose()
    }
  })
}
