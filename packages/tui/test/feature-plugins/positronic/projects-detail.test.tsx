/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { ProjectDetail } from "../../../src/feature-plugins/positronic/projects/detail"
import type { JournalResponse, ProjectSummary } from "../../../src/feature-plugins/positronic/projects/types"

const api = {
  theme: {
    current: {
      text: "#ffffff",
      textMuted: "#888888",
      primary: "#00ffff",
      backgroundElement: "#222222",
    },
  },
} as unknown as TuiPluginApi

const summary: ProjectSummary = {
  name: "alternative-positronic",
  displayName: "Alternative Positronic",
  projectKey: "alt-pos",
  projectRoot: "/home/bill/Projects/alternative-positronic",
  createdAt: Date.now() - 5 * 60_000,
  trust: "full",
  open: true,
  git: true,
  description: "Fork of opencode focused on Positronic agent workflows.",
}

const journal: JournalResponse = {
  header: { displayName: "Alternative Positronic" },
  entries: [
    { timestamp: Date.now() - 60_000, author: "agent", preview: "started planning" },
    { timestamp: Date.now() - 30_000, author: "operator", preview: "approved plan" },
  ],
}

test("ProjectDetail renders the header + metadata lines", async () => {
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ProjectDetail api={api} summary={summary} ageMs={5 * 60_000} />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("Alternative Positronic")
    expect(frame).toContain(summary.projectRoot)
    // Trust badge now lives on the meta card; trust value is still printed.
    expect(frame).toContain("trust")
    expect(frame).toContain("[full]")
    expect(frame).toContain("Fork of opencode focused on Positronic agent workflows.")
    // Opened marker now uses bullets instead of "yes/no" prose.
    expect(frame).toContain("opened")
    expect(frame).toContain("since 5m ago")
    // Journal fallback text moved to the dedicated journal card.
    expect(frame).toContain("journal: unavailable")
  } finally {
    app.renderer.destroy()
  }
})

test("ProjectDetail renders the journal summary when the journal is loaded", async () => {
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ProjectDetail api={api} summary={summary} journal={journal} ageMs={5 * 60_000} />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    expect(frame).toContain("journal: 2 entries, last 1m ago")
  } finally {
    app.renderer.destroy()
  }
})

test("ProjectDetail renders the journal error message when loading failed", async () => {
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ProjectDetail api={api} summary={summary} journalError="404 Not Found" ageMs={5 * 60_000} />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    expect(frame).toContain("journal error: 404 Not Found")
  } finally {
    app.renderer.destroy()
  }
})