/** @jsxImportSource @opentui/solid */
import { describe, expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { ErrorView, errorMessage, Loading } from "../../../src/feature-plugins/positronic/projects/loading"

const api = {
  theme: {
    current: {
      text: "#ffffff",
      textMuted: "#888888",
      primary: "#00ffff",
      error: "#ff0000",
      backgroundElement: "#222222",
    },
  },
} as unknown as TuiPluginApi

describe("Loading", () => {
  test("renders 'loading <label>...' in muted text", async () => {
    const app = await testRender(
      () => (
        <box width={80} height={10}>
          <Loading api={api} label="projects" />
        </box>
      ),
      { width: 80, height: 10 },
    )

    try {
      await app.renderOnce()
      const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
      expect(frame).toContain("loading projects...")
    } finally {
      app.renderer.destroy()
    }
  })

  test("renders the action-specific label", async () => {
    const app = await testRender(
      () => (
        <box width={80} height={10}>
          <Loading api={api} label="journal" />
        </box>
      ),
      { width: 80, height: 10 },
    )

    try {
      await app.renderOnce()
      const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
      expect(frame).toContain("loading journal...")
    } finally {
      app.renderer.destroy()
    }
  })
})

describe("ErrorView", () => {
  test("renders 'unable to load <label>: <message>' in error text", async () => {
    const app = await testRender(
      () => (
        <box width={80} height={10}>
          <ErrorView api={api} label="projects" error={new Error("backend unreachable")} />
        </box>
      ),
      { width: 80, height: 10 },
    )

    try {
      await app.renderOnce()
      const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
      expect(frame).toContain("unable to load projects: backend unreachable")
    } finally {
      app.renderer.destroy()
    }
  })

  test("renders [r retry] only when retry is provided", async () => {
    const app = await testRender(
      () => (
        <box width={80} height={10}>
          <ErrorView api={api} label="tree" error="io error" retry={() => {}} />
        </box>
      ),
      { width: 80, height: 10 },
    )

    try {
      await app.renderOnce()
      const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
      expect(frame).toContain("unable to load tree: io error")
      expect(frame).toContain("[r retry]")
    } finally {
      app.renderer.destroy()
    }
  })

  test("omits [r retry] when no retry fn is provided", async () => {
    const app = await testRender(
      () => (
        <box width={80} height={10}>
          <ErrorView api={api} label="journal" error={new Error("forbidden")} />
        </box>
      ),
      { width: 80, height: 10 },
    )

    try {
      await app.renderOnce()
      const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
      expect(frame).toContain("unable to load journal: forbidden")
      expect(frame).not.toContain("[r retry]")
    } finally {
      app.renderer.destroy()
    }
  })

  test("falls back to a string error", async () => {
    expect(errorMessage("raw text")).toBe("raw text")
  })

  test("falls back to a non-Error object via JSON.stringify", () => {
    expect(errorMessage({ code: 42, reason: "boom" })).toContain("42")
  })

  test("falls back to 'unknown error' for nullish values", () => {
    expect(errorMessage(null)).toBe("unknown error")
    expect(errorMessage(undefined)).toBe("unknown error")
  })
})

describe("Loading/ErrorView reuse", () => {
  test("snapshot of Loading", async () => {
    const app = await testRender(
      () => (
        <box width={80} height={10}>
          <Loading api={api} label="tree" />
        </box>
      ),
      { width: 80, height: 10 },
    )

    try {
      await app.renderOnce()
      expect(app.captureCharFrame()).toMatchSnapshot()
    } finally {
      app.renderer.destroy()
    }
  })

  test("snapshot of ErrorView with retry", async () => {
    const app = await testRender(
      () => (
        <box width={80} height={10}>
          <ErrorView api={api} label="tree" error={new Error("io error")} retry={() => {}} />
        </box>
      ),
      { width: 80, height: 10 },
    )

    try {
      await app.renderOnce()
      expect(app.captureCharFrame()).toMatchSnapshot()
    } finally {
      app.renderer.destroy()
    }
  })
})
